/**
 * Datos del dashboard ("qué hay que hacer hoy y cómo va cada marca").
 *
 * Todo se calcula con lo que ya hay en la base de datos (calendario,
 * Planificador, sincronización de Instagram, analítica): no llama a la IA
 * ni a Instagram, así que abrir el dashboard no cuesta nada.
 */

import {
  getMonthlyAiSpend,
  getWorkspace,
  listClients,
  listContentItems,
  listFollowerSnapshots,
  listIgMedia,
  type Client,
  type ContentItemWithClient,
} from "@/lib/db-turso";
import { buildAnalytics, classifyPosts, madridDate } from "@/lib/analytics";
import { FORMAT_LABELS, getFormatKey } from "@/lib/formats";
import { parseMedia } from "@/lib/planner";
import { computeBestTimes, type BestTimes } from "@/lib/best-times";
export type { BestTimes };

const DAY = 86400000;
const TIME_ZONE = "Europe/Madrid";

// ---------- tipos ----------

export type TaskKind = "approval" | "overdue" | "failed" | "produce" | "connection" | "plan" | "ai";
export type Task = {
  kind: TaskKind;
  level: "high" | "medium" | "low";
  title: string;
  detail: string;
  href: string;
  action: string;
  clientName?: string;
};

export type WeekItem = {
  id: string;
  clientId: string;
  clientName: string;
  title: string;
  time: string;
  format: string;
  formatLabel: string;
  status: string;
  approval: string | null;
  thumb: string | null;
  href: string;
};
export type WeekDay = { date: string; label: string; isToday: boolean; items: WeekItem[] };

export type Health = "good" | "warn" | "bad" | "unknown";
export type ClientHealth = {
  id: string;
  name: string;
  igHandle: string | null;
  pictureUrl: string | null;
  connected: boolean;
  health: Health;
  healthReasons: string[];
  followers: number | null;
  followers7d: number | null;
  followers30d: number | null;
  avgReach: number | null;
  avgReachPrev: number | null;
  engagementRate: number | null;
  engagementRatePrev: number | null;
  posts30d: number;
  lastPostDaysAgo: number | null;
  reachWeekly: (number | null)[]; // últimas 8 semanas, alcance medio por publicación
  // Últimas 12 semanas (la última acaba hoy), para el gráfico de tendencias.
  weeks: { label: string; reach: number | null; interactions: number | null; followers: number | null }[];
  interactions30d: { likes: number; comments: number; saves: number; shares: number };
  topPosts: { id: string; title: string; thumb: string | null; permalink: string | null; reach: number | null; formatLabel: string }[];
  stories30d: number;
  bestPost: { title: string; reach: number | null; permalink: string | null; thumb: string | null; formatLabel: string } | null;
  recommendation: string | null;
  bestTimes: BestTimes | null;
};

export type Dashboard = {
  layout: "brand" | "agency";
  tasks: Task[];
  week: WeekDay[];
  clients: ClientHealth[];
  counts: { scheduled: number; published30d: number; pendingApproval: number };
  ai: { spent: number; budget: number | null };
};

// ---------- utilidades ----------

function madridHour(iso: string): number {
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: TIME_ZONE }).format(new Date(iso)));
}
function madridWeekday(iso: string | Date): number {
  const name = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: TIME_ZONE }).format(new Date(iso));
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(name);
}
function timeLabel(iso: string) {
  return new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE }).format(new Date(iso));
}
function dayLabel(date: string) {
  const d = new Date(`${date}T12:00:00Z`);
  const w = new Intl.DateTimeFormat("es-ES", { weekday: "short", timeZone: "UTC" }).format(d).replace(".", "");
  return `${w.charAt(0).toUpperCase()}${w.slice(1)} ${d.getUTCDate()}`;
}
function band(iso: string): number {
  const h = madridHour(iso);
  return h < 12 ? 0 : h < 16 ? 1 : h < 20 ? 2 : 3;
}
function itemThumb(item: ContentItemWithClient): string | null {
  const m = parseMedia((item as unknown as { media?: string | null }).media)[0];
  if (!m) return null;
  if (m.thumbKey) return `/api/media/${m.thumbKey}`;
  return m.kind === "image" ? `/api/media/${m.key}` : null;
}
function itemHref(item: ContentItemWithClient) {
  return `/clients/${item.clientId}?item=${item.id}`;
}
const approvalOf = (i: ContentItemWithClient) => (i as unknown as { approval?: string | null }).approval ?? null;
const hasMedia = (i: ContentItemWithClient) => parseMedia((i as unknown as { media?: string | null }).media).length > 0;

// ---------- salud de cada marca ----------

async function clientHealth(client: Client, items: ContentItemWithClient[], now: number): Promise<ClientHealth> {
  const connected = !!client.accessToken && !!client.igUserId;
  const [media, snaps] = connected ? await Promise.all([listIgMedia(client.id), listFollowerSnapshots(client.id)]) : [[], await listFollowerSnapshots(client.id)];
  const a = buildAnalytics(media, snaps, 30, now);
  const sortedSnaps = [...snaps].sort((x, y) => x.date.localeCompare(y.date));
  const last = sortedSnaps.at(-1);
  const at = (days: number) => {
    const target = madridDate(new Date(now - days * DAY));
    return [...sortedSnaps].reverse().find((s) => s.date <= target);
  };
  const s7 = at(7);
  const s30 = at(30);

  const feed = media.filter((m) => m.productType !== "STORY");
  const lastPost = feed.map((m) => m.timestamp).sort().at(-1);
  const lastPostDaysAgo = lastPost ? Math.floor((now - new Date(lastPost).getTime()) / DAY) : null;

  const reachWeekly: (number | null)[] = [];
  for (let w = 7; w >= 0; w--) {
    const from = now - (w + 1) * 7 * DAY;
    const to = now - w * 7 * DAY;
    const ofWeek = feed.filter((m) => {
      const t = new Date(m.timestamp).getTime();
      return t >= from && t < to && m.reach !== null;
    });
    reachWeekly.push(ofWeek.length ? ofWeek.reduce((s, m) => s + (m.reach ?? 0), 0) / ofWeek.length : null);
  }

  // Semáforo: lo que pide atención primero.
  const reasons: string[] = [];
  let health: Health = connected ? "good" : "unknown";
  const worse = (h: Health) => {
    const rank = { unknown: 0, good: 1, warn: 2, bad: 3 };
    if (rank[h] > rank[health]) health = h;
  };
  if (!connected) reasons.push("Instagram sin conectar");
  if (connected && client.lastSyncError) {
    worse("bad");
    reasons.push("Error al sincronizar con Instagram");
  }
  if (connected && lastPostDaysAgo !== null && lastPostDaysAgo >= 14) {
    worse("bad");
    reasons.push(`Sin publicar desde hace ${lastPostDaysAgo} días`);
  } else if (connected && lastPostDaysAgo !== null && lastPostDaysAgo >= 7) {
    worse("warn");
    reasons.push(`Sin publicar desde hace ${lastPostDaysAgo} días`);
  }
  if (a.summary.avgReach && a.previous.avgReach) {
    const change = a.summary.avgReach / a.previous.avgReach - 1;
    if (change <= -0.3) {
      worse("bad");
      reasons.push(`El alcance medio cae un ${Math.round(-change * 100)} %`);
    } else if (change <= -0.1) {
      worse("warn");
      reasons.push(`El alcance medio baja un ${Math.round(-change * 100)} %`);
    }
  }
  const overdue = items.filter(
    (i) =>
      i.clientId === client.id &&
      i.status === "SCHEDULED" &&
      new Date(i.scheduledAt).getTime() < now - 3600000 &&
      now - new Date(i.scheduledAt).getTime() <= 14 * DAY
  );
  if (overdue.length) {
    worse("warn");
    reasons.push(`${overdue.length} ${overdue.length === 1 ? "publicación" : "publicaciones"} atrasada${overdue.length === 1 ? "" : "s"}`);
  }
  if (health === "good") reasons.push("Todo en orden");

  // Tendencias por semana (12 semanas).
  const weeks: ClientHealth["weeks"] = [];
  for (let w = 11; w >= 0; w--) {
    const from = now - (w + 1) * 7 * DAY;
    const to = now - w * 7 * DAY;
    const ofWeek = feed.filter((m) => {
      const t = new Date(m.timestamp).getTime();
      return t >= from && t < to;
    });
    const withReach = ofWeek.filter((m) => m.reach !== null);
    const endDate = madridDate(new Date(to - 1));
    const snap = [...sortedSnaps].reverse().find((x) => x.date <= endDate);
    weeks.push({
      label: new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", timeZone: TIME_ZONE }).format(new Date(to - 1)).replace(".", ""),
      reach: withReach.length ? withReach.reduce((acc, m) => acc + (m.reach ?? 0), 0) / withReach.length : null,
      interactions: ofWeek.length
        ? ofWeek.reduce((acc, m) => acc + (m.likes ?? 0) + (m.comments ?? 0) + (m.saves ?? 0) + (m.shares ?? 0), 0)
        : null,
      followers: snap && snap.date >= madridDate(new Date(from)) ? snap.followers : null,
    });
  }
  const topPosts = [...a.posts]
    .filter((p) => p.reach !== null)
    .sort((x, y) => (y.reach ?? 0) - (x.reach ?? 0))
    .slice(0, 4)
    .map((p) => ({ id: p.id, title: p.title, thumb: p.thumbnailUrl, permalink: p.permalink, reach: p.reach, formatLabel: p.formatLabel }));

  const best = a.works[0] ?? [...a.posts].filter((p) => p.reach).sort((x, y) => (y.score ?? 0) - (x.score ?? 0))[0] ?? null;

  // Recomendación: el patrón más claro de los últimos 90 días, en forma de acción.
  const pattern = a.patterns.find((p) => p.tone === "good" && !p.label.startsWith("Hashtags"));
  const recommendation = pattern ? `${pattern.label} — ${pattern.detail}.` : null;

  return {
    id: client.id,
    name: client.name,
    igHandle: client.igHandle,
    pictureUrl: client.igProfilePictureUrl,
    connected,
    health,
    healthReasons: reasons,
    followers: last?.followers ?? null,
    followers7d: last && s7 && s7 !== last ? last.followers - s7.followers : null,
    followers30d: last && s30 && s30 !== last ? last.followers - s30.followers : null,
    avgReach: a.summary.avgReach,
    avgReachPrev: a.previous.avgReach,
    engagementRate: a.summary.engagementRate,
    engagementRatePrev: a.previous.engagementRate,
    posts30d: a.summary.posts,
    lastPostDaysAgo,
    reachWeekly,
    bestPost: best
      ? { title: best.title, reach: best.reach, permalink: best.permalink, thumb: best.thumbnailUrl, formatLabel: best.formatLabel }
      : null,
    recommendation,
    weeks,
    interactions30d: { likes: a.summary.likes, comments: a.summary.comments, saves: a.summary.saves, shares: a.summary.shares },
    topPosts,
    stories30d: a.stories.count,
    bestTimes: computeBestTimes(classifyPosts(media, now).filter((p) => now - new Date(p.timestamp).getTime() <= 90 * DAY)),
  };
}

// ---------- todo junto ----------

export async function buildDashboard(user: { id: string; workspaceId: string | null }): Promise<Dashboard> {
  const now = Date.now();
  const [clients, items, workspace] = await Promise.all([
    listClients(user.id),
    listContentItems({ userId: user.id }),
    getWorkspace(user.workspaceId),
  ]);

  // ---- Tareas ----
  const tasks: Task[] = [];
  const pending = items.filter((i) => approvalOf(i) === "PENDING" && i.status !== "PUBLISHED");
  if (pending.length) {
    tasks.push({
      kind: "approval",
      level: "high",
      title: `${pending.length} ${pending.length === 1 ? "publicación" : "publicaciones"} esperando tu aprobación`,
      detail: pending.slice(0, 3).map((i) => `${i.client.name}: ${i.title}`).join(" · "),
      href: `/clients/${pending[0].clientId}/planner`,
      action: "Revisar",
    });
  }
  // Atrasadas: programadas con fecha pasada que no constan como publicadas.
  // Las recientes, una a una; las de hace más de 14 días suelen ser piezas
  // que se publicaron a mano y nadie marcó, así que van en un solo aviso.
  const overdue = items.filter((i) => i.status === "SCHEDULED" && new Date(i.scheduledAt).getTime() < now - 3600000);
  const recentOverdue = overdue.filter((i) => now - new Date(i.scheduledAt).getTime() <= 14 * DAY);
  const oldOverdue = overdue.filter((i) => now - new Date(i.scheduledAt).getTime() > 14 * DAY);
  for (const i of recentOverdue.slice(0, 5)) {
    tasks.push({
      kind: "overdue",
      level: "high",
      title: `Atrasada: «${i.title}»`,
      detail: `Estaba programada el ${dayLabel(madridDate(i.scheduledAt))} a las ${timeLabel(i.scheduledAt)} y no consta como publicada.`,
      href: itemHref(i),
      action: "Ver",
      clientName: i.client.name,
    });
  }
  if (oldOverdue.length) {
    const brands = [...new Set(oldOverdue.map((i) => i.client.name))];
    tasks.push({
      kind: "overdue",
      level: "low",
      title: `${oldOverdue.length} ${oldOverdue.length === 1 ? "publicación antigua sigue" : "publicaciones antiguas siguen"} como «programadas»`,
      detail: `De hace más de 14 días (${brands.join(", ")}). Si ya se publicaron, márcalas como publicadas; si no, bórralas o cámbialas de fecha.`,
      href: itemHref(oldOverdue[0]),
      action: "Revisar",
    });
  }
  const failed = items.filter((i) => i.status === "FAILED" && now - new Date(i.updatedAt).getTime() < 14 * DAY);
  for (const i of failed.slice(0, 5)) {
    tasks.push({
      kind: "failed",
      level: "high",
      title: `No se pudo publicar «${i.title}»`,
      detail: i.errorMessage || "Instagram rechazó la publicación.",
      href: `/clients/${i.clientId}/planner`,
      action: "Revisar",
      clientName: i.client.name,
    });
  }
  const produce = items.filter((i) => {
    const t = new Date(i.scheduledAt).getTime();
    return (i.status === "DRAFT" || i.status === "READY") && t >= now && t <= now + 7 * DAY && !hasMedia(i);
  });
  if (produce.length) {
    tasks.push({
      kind: "produce",
      level: "medium",
      title: `${produce.length} pieza${produce.length === 1 ? "" : "s"} por producir esta semana`,
      detail: produce
        .slice(0, 3)
        .map((i) => `${dayLabel(madridDate(i.scheduledAt))} · ${i.client.name}: ${i.title}`)
        .join(" · "),
      href: `/clients/${produce[0].clientId}/production`,
      action: "Ver guiones",
    });
  }
  for (const c of clients) {
    const connected = !!c.accessToken && !!c.igUserId;
    if (connected && c.lastSyncError) {
      tasks.push({
        kind: "connection",
        level: "high",
        title: `Problema con el Instagram de ${c.name}`,
        detail: c.lastSyncError,
        href: `/clients/${c.id}`,
        action: "Revisar conexión",
      });
    } else if (connected && c.tokenRefreshedAt && now - new Date(c.tokenRefreshedAt).getTime() > 45 * DAY) {
      tasks.push({
        kind: "connection",
        level: "high",
        title: `La conexión con Instagram de ${c.name} caduca pronto`,
        detail: "No se ha podido renovar sola. Vuelve a conectar la cuenta para no perder las métricas.",
        href: `/clients/${c.id}`,
        action: "Reconectar",
      });
    } else if (!connected) {
      tasks.push({
        kind: "connection",
        level: "low",
        title: `Conecta el Instagram de ${c.name}`,
        detail: "Sin conexión no hay métricas automáticas ni análisis de qué funciona.",
        href: `/clients/${c.id}`,
        action: "Conectar",
      });
    }
    const period = c.planPeriodDays || 30;
    const daysSince = c.lastPlanGeneratedAt ? Math.floor((now - new Date(c.lastPlanGeneratedAt).getTime()) / DAY) : null;
    if (daysSince === null || daysSince >= period) {
      tasks.push({
        kind: "plan",
        level: "medium",
        title: `El plan de contenido de ${c.name} está ${daysSince === null ? "sin crear" : "vencido"}`,
        detail: daysSince === null ? "Genera el primer plan con IA." : `Se generó hace ${daysSince} días.`,
        href: `/clients/${c.id}/plan`,
        action: daysSince === null ? "Crear plan" : "Actualizar plan",
      });
    }
  }
  let spent = 0;
  if (workspace) {
    spent = await getMonthlyAiSpend(workspace.id);
    if (workspace.aiMonthlyBudgetUsd !== null && spent >= workspace.aiMonthlyBudgetUsd * 0.8) {
      tasks.push({
        kind: "ai",
        level: spent >= workspace.aiMonthlyBudgetUsd ? "high" : "medium",
        title: spent >= workspace.aiMonthlyBudgetUsd ? "Has llegado al límite de IA de este mes" : "Te queda poco uso de IA este mes",
        detail: `Llevas el ${Math.round((spent / workspace.aiMonthlyBudgetUsd) * 100)} % del uso mensual. Se renueva el día 1.`,
        href: "/dashboard",
        action: "Entendido",
      });
    }
  }
  const order = { high: 0, medium: 1, low: 2 };
  tasks.sort((x, y) => order[x.level] - order[y.level]);

  // ---- Semana ----
  const todayKey = madridDate(new Date(now));
  const week: WeekDay[] = [];
  for (let d = 0; d < 7; d++) {
    const date = madridDate(new Date(now + d * DAY));
    week.push({
      date,
      label: d === 0 ? "Hoy" : d === 1 ? "Mañana" : dayLabel(date),
      isToday: date === todayKey,
      items: items
        .filter((i) => madridDate(i.scheduledAt) === date)
        .sort((x, y) => x.scheduledAt.localeCompare(y.scheduledAt))
        .map((i) => {
          const format = getFormatKey(i);
          return {
            id: i.id,
            clientId: i.clientId,
            clientName: i.client.name,
            title: i.title,
            time: timeLabel(i.scheduledAt),
            format,
            formatLabel: format === "REEL" ? "Reel" : FORMAT_LABELS[format] ?? format,
            status: i.status,
            approval: approvalOf(i),
            thumb: itemThumb(i),
            href: itemHref(i),
          };
        }),
    });
  }

  // ---- Marcas ----
  const health = await Promise.all(clients.map((c) => clientHealth(c, items, now)));
  const rank = { bad: 0, warn: 1, unknown: 2, good: 3 };
  health.sort((x, y) => rank[x.health] - rank[y.health] || x.name.localeCompare(y.name));

  return {
    layout: clients.length <= 1 ? "brand" : "agency",
    tasks,
    week,
    clients: health,
    counts: {
      scheduled: items.filter((i) => i.status === "SCHEDULED" && new Date(i.scheduledAt).getTime() >= now).length,
      published30d: items.filter((i) => i.status === "PUBLISHED" && i.publishedAt && now - new Date(i.publishedAt).getTime() <= 30 * DAY).length,
      pendingApproval: pending.length,
    },
    ai: { spent, budget: workspace?.aiMonthlyBudgetUsd ?? null },
  };
}
