import Link from "next/link";
import type { ClientHealth, Task, WeekDay } from "@/lib/dashboard";
import { pct } from "@/lib/analytics";
import BestTimesPanel from "@/components/dashboard/BestTimesPanel";
import ReportLinkButton from "@/components/dashboard/ReportLinkButton";
import {
  IconAlert,
  IconArrowDown,
  IconArrowUp,
  IconCheck,
  IconClock,
  IconFilm,
  IconGauge,
  IconLink,
  IconSpark,
} from "@/components/ui/icons";

// Bloques del dashboard (componentes de servidor). Datos: lib/dashboard.ts.

const n = (v: number | null, d = 0) => (v === null ? "—" : v.toLocaleString("es-ES", { maximumFractionDigits: d }));

function Delta({ current, previous }: { current: number | null; previous: number | null }) {
  if (current === null || previous === null || previous === 0) return null;
  const change = current / previous - 1;
  if (Math.abs(change) < 0.01) return <span className="text-xs text-ink-3">igual</span>;
  const up = change > 0;
  return (
    <span className={`inline-flex items-center text-xs font-medium ${up ? "text-emerald-700" : "text-red-700"}`}>
      {up ? <IconArrowUp size={13} /> : <IconArrowDown size={13} />}
      {Math.round(Math.abs(change) * 100)} %
    </span>
  );
}

function Signed({ v }: { v: number | null }) {
  if (v === null) return <span className="text-ink-3">—</span>;
  return <span className={v > 0 ? "text-emerald-700" : v < 0 ? "text-red-700" : "text-ink-3"}>{v > 0 ? `+${n(v)}` : n(v)}</span>;
}

// ---------- Franja de cifras ----------

export function KpiStrip({
  clients,
  published30d,
  pendingApproval,
}: {
  clients: ClientHealth[];
  published30d: number;
  pendingApproval: number;
}) {
  const live = clients.filter((c) => c.connected);
  const sum = (f: (c: ClientHealth) => number | null) => {
    const vs = live.map(f).filter((v): v is number => v !== null);
    return vs.length ? vs.reduce((a, b) => a + b, 0) : null;
  };
  const avg = (f: (c: ClientHealth) => number | null) => {
    const vs = live.map(f).filter((v): v is number => v !== null);
    return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
  };
  const items: { label: string; value: string; extra: React.ReactNode }[] = [
    {
      label: live.length > 1 ? "Seguidores (todas)" : "Seguidores",
      value: n(sum((c) => c.followers)),
      extra: (
        <span className="text-xs">
          <Signed v={sum((c) => c.followers30d)} /> <span className="text-ink-3">en 30 días</span>
        </span>
      ),
    },
    {
      label: "Alcance medio",
      value: n(avg((c) => c.avgReach)),
      extra: <Delta current={avg((c) => c.avgReach)} previous={avg((c) => c.avgReachPrev)} />,
    },
    {
      label: "Engagement",
      value: pct(avg((c) => c.engagementRate), 2),
      extra: <Delta current={avg((c) => c.engagementRate)} previous={avg((c) => c.engagementRatePrev)} />,
    },
    {
      label: "Publicadas",
      value: n(published30d),
      extra: <span className="text-xs text-ink-3">últimos 30 días</span>,
    },
    {
      label: "Por aprobar",
      value: n(pendingApproval),
      extra: <span className="text-xs text-ink-3">{pendingApproval ? "esperan tu OK" : "nada pendiente"}</span>,
    },
  ];
  return (
    <section
      className="grid grid-cols-2 gap-px overflow-hidden rounded-sheet bg-canvas-line/70 shadow-sheet sm:grid-cols-3 lg:grid-cols-5"
      aria-label="Resumen"
    >
      {items.map((it, i) => (
        <div key={it.label} className={`bg-white px-5 py-4 ${i === items.length - 1 ? "col-span-2 lg:col-span-1" : ""}`}>
          <div className="text-xs text-ink-3">{it.label}</div>
          <div className="mt-1 text-[26px] font-semibold leading-tight tracking-tight text-ink tabular-nums">{it.value}</div>
          <div className="mt-0.5 min-h-[18px]">{it.extra}</div>
        </div>
      ))}
    </section>
  );
}

// ---------- Hoy ----------

const TASK_TONE: Record<Task["level"], { dot: string; icon: string }> = {
  high: { dot: "bg-red-500", icon: "bg-red-50 text-red-700" },
  medium: { dot: "bg-amber-500", icon: "bg-amber-50 text-amber-700" },
  low: { dot: "bg-ink-3/50", icon: "bg-canvas text-ink-2" },
};
const TASK_ICON: Record<Task["kind"], React.ReactNode> = {
  approval: <IconCheck size={17} />,
  overdue: <IconClock size={17} />,
  failed: <IconAlert size={17} />,
  produce: <IconFilm size={17} />,
  connection: <IconLink size={17} />,
  plan: <IconSpark size={17} />,
  ai: <IconGauge size={17} />,
};

export function TodayTasks({ tasks }: { tasks: Task[] }) {
  const urgent = tasks.filter((t) => t.level === "high").length;
  return (
    <section className="card p-5" aria-label="Hoy">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-ink">Hoy</h2>
        <span className="text-xs text-ink-3">
          {tasks.length === 0 ? "Todo al día" : `${tasks.length} pendiente${tasks.length === 1 ? "" : "s"}${urgent ? ` · ${urgent} urgente${urgent === 1 ? "" : "s"}` : ""}`}
        </span>
      </div>
      {tasks.length === 0 ? (
        <div className="flex items-center gap-3 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <IconCheck size={18} /> No hay nada pendiente.
        </div>
      ) : (
        <ul className="space-y-1">
          {tasks.map((t, i) => (
            <li key={i}>
              {/* Toda la fila es el enlace: en el móvil se toca la tarea entera. */}
              <Link href={t.href} className="group flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl px-2 py-2.5 transition-colors hover:bg-canvas/60 sm:flex-nowrap">
                <span className={`relative flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl ${TASK_TONE[t.level].icon}`}>
                  {TASK_ICON[t.kind]}
                  {t.level === "high" && (
                    <span className={`absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full ring-2 ring-white ${TASK_TONE[t.level].dot}`} aria-label="urgente" />
                  )}
                </span>
                <span className="min-w-0 flex-1 basis-[calc(100%-3rem)] sm:basis-auto">
                  <span className="block text-sm font-medium text-ink sm:truncate">
                    {t.clientName && <span className="font-normal text-ink-3">{t.clientName} · </span>}
                    {t.title}
                  </span>
                  <span className="hidden truncate text-xs text-ink-3 sm:block">{t.detail}</span>
                </span>
                <span className="ml-12 flex-shrink-0 rounded-full bg-canvas px-3.5 py-1.5 text-xs font-medium text-ink transition-[background-color,box-shadow] group-hover:bg-white group-hover:shadow-pill sm:ml-0">
                  {t.action}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------- Semana ----------

const STATUS: Record<string, { cls: string; label: string }> = {
  PUBLISHED: { cls: "bg-emerald-500", label: "Publicada" },
  SCHEDULED: { cls: "bg-amber-500", label: "Programada" },
  READY: { cls: "bg-brand-500", label: "Lista" },
  DRAFT: { cls: "bg-ink-3/40", label: "Borrador" },
  FAILED: { cls: "bg-red-500", label: "Fallida" },
};

export function WeekStrip({ week, showClient }: { week: WeekDay[]; showClient: boolean }) {
  const total = week.reduce((s, d) => s + d.items.length, 0);
  return (
    <section className="card p-5" aria-label="Esta semana">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-ink">Esta semana</h2>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-3">
          {Object.values(STATUS).map((s) => (
            <span key={s.label} className="flex items-center gap-1">
              <span className={`h-1.5 w-1.5 rounded-full ${s.cls}`} /> {s.label}
            </span>
          ))}
          {total > 0 && <span className="text-ink-2">· {total} en 7 días</span>}
        </div>
      </div>
      {total === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-canvas/60 px-4 py-3.5">
          <p className="text-sm text-ink-2">Nada programado para los próximos 7 días.</p>
          <Link href="/plan" className="btn-secondary bg-white px-3.5 py-1.5 text-xs shadow-pill">
            Planificar contenido
          </Link>
        </div>
      ) : (
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {week.map((d) => (
          <div key={d.date} className={`min-h-[132px] rounded-2xl p-2.5 ${d.isToday ? "bg-brand-600/[0.06] ring-1 ring-brand-600/20" : "bg-canvas/60"}`}>
            <div className={`mb-2 text-xs font-semibold ${d.isToday ? "text-brand-700" : "text-ink-2"}`}>{d.label}</div>
            <div className="space-y-1.5">
              {d.items.length === 0 && <p className="text-[11px] text-ink-3/60">Sin piezas</p>}
              {d.items.map((it) => {
                const st = STATUS[it.status] ?? STATUS.DRAFT;
                return (
                  <Link
                    key={it.id}
                    href={it.href}
                    title={`${it.title} · ${st.label}`}
                    className="flex gap-2 rounded-xl bg-white p-1.5 shadow-[0_1px_2px_rgba(10,28,27,0.05)] transition-shadow hover:shadow-pill"
                  >
                    {it.thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={it.thumb} alt="" className="h-9 w-9 flex-shrink-0 rounded-lg bg-canvas object-cover" />
                    ) : (
                      <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-canvas text-[9px] font-medium text-ink-3">
                        {it.formatLabel}
                      </span>
                    )}
                    <span className="min-w-0">
                      <span className="flex items-center gap-1 text-[10px] text-ink-3">
                        <span className={`h-1.5 w-1.5 flex-shrink-0 rounded-full ${st.cls}`} aria-label={st.label} />
                        {it.time}
                        {it.approval === "PENDING" && <span className="text-amber-700">· por aprobar</span>}
                      </span>
                      {showClient && <span className="block truncate text-[10px] font-medium text-ink-2">{it.clientName}</span>}
                      <span className="line-clamp-2 block text-[11px] leading-tight text-ink">{it.title}</span>
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      )}
    </section>
  );
}

// ---------- Semáforo ----------

const HEALTH: Record<ClientHealth["health"], { cls: string; label: string }> = {
  good: { cls: "bg-emerald-50 text-emerald-800", label: "Bien" },
  warn: { cls: "bg-amber-50 text-amber-800", label: "Atención" },
  bad: { cls: "bg-red-50 text-red-800", label: "Revisar" },
  unknown: { cls: "bg-canvas text-ink-2", label: "Sin datos" },
};
const HEALTH_DOT: Record<ClientHealth["health"], string> = {
  good: "bg-emerald-500",
  warn: "bg-amber-500",
  bad: "bg-red-500",
  unknown: "bg-ink-3/50",
};

export function HealthBadge({ health }: { health: ClientHealth["health"] }) {
  const h = HEALTH[health];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium ${h.cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${HEALTH_DOT[health]}`} aria-hidden />
      {h.label}
    </span>
  );
}

export function Sparkline({ values, label }: { values: (number | null)[]; label: string }) {
  const W = 112;
  const H = 30;
  const present = values.filter((v): v is number => v !== null);
  if (present.length < 2) return <span className="text-[11px] text-ink-3">sin datos</span>;
  const max = Math.max(...present);
  const min = Math.min(...present);
  const x = (i: number) => (i / (values.length - 1)) * (W - 4) + 2;
  const y = (v: number) => H - 3 - ((v - min) / (max - min || 1)) * (H - 6);
  let d = "";
  let pen = false;
  values.forEach((v, i) => {
    if (v === null) return;
    d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    pen = true;
  });
  const lastIdx = values.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0).at(-1)!;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      <path d={d} fill="none" stroke="#004042" strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(lastIdx)} cy={y(values[lastIdx]!)} r={2.75} fill="#004042" />
    </svg>
  );
}

// ---------- Marcas (varias) ----------

export function ClientsTable({ clients, reportsEnabled }: { clients: ClientHealth[]; reportsEnabled: boolean }) {
  return (
    <section className="card overflow-hidden" aria-label="Cómo va cada marca">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-5 pb-3">
        <h2 className="text-[15px] font-semibold text-ink">Cómo va cada marca</h2>
        <span className="text-xs text-ink-3">Primero las que piden atención · frente a los 30 días anteriores</span>
      </div>
      {/* En móvil, cada marca en una ficha (la tabla escondería las cifras fuera de la pantalla). */}
      <ul className="space-y-2 px-3 pb-3 sm:hidden">
        {clients.map((c) => (
          <li key={c.id} className="rounded-2xl bg-canvas/60 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <Link href={`/clients/${c.id}/metrics`} className="tap flex min-w-0 items-center gap-2.5">
                {c.pictureUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.pictureUrl} alt="" className="h-8 w-8 rounded-full object-cover" />
                ) : (
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-xs font-medium text-ink-2">{c.name.charAt(0)}</span>
                )}
                <span className="truncate font-medium text-ink">{c.name}</span>
              </Link>
              <HealthBadge health={c.health} />
            </div>
            <p className="mt-1.5 text-xs text-ink-3">{c.healthReasons.join(" · ")}</p>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <div className="rounded-xl bg-white px-3 py-2">
                <dt className="text-[11px] text-ink-3">Seguidores</dt>
                <dd className="font-semibold text-ink tabular-nums">{n(c.followers)} <span className="text-xs font-normal"><Signed v={c.followers30d} /></span></dd>
              </div>
              <div className="rounded-xl bg-white px-3 py-2">
                <dt className="text-[11px] text-ink-3">Alcance medio</dt>
                <dd className="font-semibold text-ink tabular-nums">{n(c.avgReach)} <Delta current={c.avgReach} previous={c.avgReachPrev} /></dd>
              </div>
              <div className="rounded-xl bg-white px-3 py-2">
                <dt className="text-[11px] text-ink-3">Engagement</dt>
                <dd className="font-semibold text-ink tabular-nums">{pct(c.engagementRate, 2)} <Delta current={c.engagementRate} previous={c.engagementRatePrev} /></dd>
              </div>
              <div className="flex items-center justify-center rounded-xl bg-white px-3 py-2">
                {reportsEnabled && c.connected ? <ReportLinkButton clientId={c.id} compact /> : <span className="text-[11px] text-ink-3">Sin informe</span>}
              </div>
            </dl>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-[0.06em] text-ink-3">
              <th className="px-5 py-2 font-medium">Marca</th>
              <th className="px-3 py-2 font-medium">Estado</th>
              <th className="px-3 py-2 text-right font-medium">Seguidores</th>
              <th className="px-3 py-2 text-right font-medium">30 días</th>
              <th className="px-3 py-2 text-right font-medium">Alcance medio</th>
              <th className="px-3 py-2 text-right font-medium">Engagement</th>
              <th className="px-3 py-2 font-medium">8 semanas</th>
              <th className="px-5 py-2" />
            </tr>
          </thead>
          <tbody>
            {clients.map((c) => (
              <tr key={c.id} className="border-t border-canvas-line/60 transition-colors hover:bg-canvas/40">
                <td className="px-5 py-3">
                  <Link href={`/clients/${c.id}/metrics`} className="tap flex min-w-[170px] items-center gap-2.5 hover:text-brand-700">
                    {c.pictureUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.pictureUrl} alt="" className="h-8 w-8 rounded-full object-cover" />
                    ) : (
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-canvas text-xs font-medium text-ink-2">
                        {c.name.charAt(0)}
                      </span>
                    )}
                    <span className="font-medium text-ink">{c.name}</span>
                  </Link>
                </td>
                <td className="px-3 py-3">
                  <div className="flex min-w-[170px] flex-col gap-1">
                    <HealthBadge health={c.health} />
                    <span className="line-clamp-1 text-[11px] text-ink-3">{c.healthReasons.join(" · ")}</span>
                  </div>
                </td>
                <td className="px-3 py-3 text-right text-ink">{n(c.followers)}</td>
                <td className="px-3 py-3 text-right">
                  <Signed v={c.followers30d} />
                </td>
                <td className="px-3 py-3 text-right">
                  <div className="text-ink">{n(c.avgReach)}</div>
                  <Delta current={c.avgReach} previous={c.avgReachPrev} />
                </td>
                <td className="px-3 py-3 text-right">
                  <div className="text-ink">{pct(c.engagementRate, 2)}</div>
                  <Delta current={c.engagementRate} previous={c.engagementRatePrev} />
                </td>
                <td className="px-3 py-3">
                  <Sparkline values={c.reachWeekly} label={`Alcance medio semanal de ${c.name}`} />
                </td>
                <td className="px-5 py-3 text-right">{reportsEnabled && c.connected && <ReportLinkButton clientId={c.id} compact />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ---------- Recomendación + mejor hora ----------

export function Insights({ clients }: { clients: ClientHealth[] }) {
  const recs = clients.filter((c) => c.recommendation);
  const single = clients.length === 1 ? clients[0] : null;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="card p-5" aria-label="Recomendación de la semana">
        <h2 className="text-[15px] font-semibold text-ink">Recomendación de la semana</h2>
        <p className="mt-0.5 text-xs text-ink-3">Sale de vuestros propios resultados de los últimos 90 días</p>
        {recs.length === 0 ? (
          <p className="mt-4 text-sm text-ink-3">Con unas cuantas publicaciones más con métricas aparecerán aquí los patrones de lo que mejor funciona.</p>
        ) : (
          <ul className="mt-4 space-y-2.5">
            {recs.map((c) => (
              <li key={c.id} className="flex gap-3 rounded-2xl bg-canvas/60 p-3.5">
                <span className="mt-0.5 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-brand-600 text-accent-300">
                  <IconSpark size={15} />
                </span>
                <p className="text-sm leading-snug text-ink">
                  {!single && <span className="font-semibold">{c.name}: </span>}
                  {c.recommendation}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <BestTimesPanel clients={clients.filter((c) => c.connected).map((c) => ({ id: c.id, name: c.name, bestTimes: c.bestTimes }))} />
    </div>
  );
}
