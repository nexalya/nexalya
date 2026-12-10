import { getManifest } from "@/lib/media-store";
import {
  PLANNER_FORMATS,
  parseMedia,
  validatePublication,
  type PlannerFormat,
  type PlannerMedia,
} from "@/lib/planner";
import type { ContentItem } from "@/lib/db-turso";

// Lógica común de crear/editar una publicación desde el Planificador
// (app/api/planner/route.ts y app/api/planner/[id]/route.ts).

export interface PlannerBody {
  title?: string;
  caption?: string;
  format?: string;
  media?: PlannerMedia[];
  scheduledAt?: string;
  autoPublish?: boolean;
  shareToFeed?: boolean;
  /** Etiqueta «Info de IA»: true/false fija, null = automático (reels sí). */
  aiLabel?: boolean | null;
  /** draft = guardar sin programar · schedule = programar · now = publicar ya */
  mode?: "draft" | "schedule" | "now";
  /** true = debe esperar el OK antes de publicarse */
  needsApproval?: boolean;
  figmaUrl?: string | null;
  /** Publicar también en la página de Facebook: true/false fijo, null = sí si hay página. */
  fbPublish?: boolean | null;
  /** Texto propio para Facebook; vacío o null = el mismo de Instagram. */
  fbCaption?: string | null;
}

type FacebookOptions = { fbPublish: number | null; fbCaption: string | null };
type Built = { ok: true; data: Partial<ContentItem>; facebook: FacebookOptions } | { ok: false; error: string };

function titleFrom(caption: string): string {
  const first = caption.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  if (!first) return "Publicación";
  return first.length > 80 ? `${first.slice(0, 77)}…` : first;
}

export async function buildPlannerPatch(
  clientId: string,
  body: PlannerBody,
  existing?: ContentItem
): Promise<Built> {
  const mode = body.mode ?? "draft";
  const format = (body.format ?? existing?.format ?? "POST") as PlannerFormat;
  if (!PLANNER_FORMATS.includes(format)) return { ok: false, error: "Formato no válido." };
  const caption = (body.caption ?? existing?.caption ?? "").slice(0, 5000);
  const media = body.media ?? parseMedia(existing?.media);

  // Cada archivo tiene que existir, estar completo y ser de este cliente.
  for (const m of media) {
    for (const key of [m.key, m.thumbKey].filter(Boolean) as string[]) {
      const manifest = await getManifest(key);
      if (!manifest || !manifest.complete || manifest.clientId !== clientId) {
        return { ok: false, error: `El archivo «${m.name}» no está subido del todo. Vuelve a añadirlo.` };
      }
    }
  }

  const scheduledAt =
    mode === "now" ? new Date().toISOString() : new Date(body.scheduledAt ?? existing?.scheduledAt ?? Date.now()).toISOString();
  if (Number.isNaN(new Date(scheduledAt).getTime())) return { ok: false, error: "Fecha no válida." };

  const autoPublish = mode === "now" ? true : mode === "schedule" ? body.autoPublish !== false : false;

  if (mode !== "draft") {
    const errors = validatePublication(format, media, caption).filter((i) => i.level === "error");
    if (autoPublish && errors.length) return { ok: false, error: errors.map((e) => e.text).join(" ") };
    if (mode === "schedule" && autoPublish && new Date(scheduledAt).getTime() < Date.now() - 60_000) {
      return { ok: false, error: "Esa hora ya ha pasado. Elige otra o usa «Publicar ahora»." };
    }
  }

  // Aprobación: si la pieza la necesita, se puede programar (queda la hora
  // reservada) pero no publicar hasta el OK.
  const figmaUrl = body.figmaUrl !== undefined ? body.figmaUrl?.trim() || null : existing?.figmaUrl ?? null;
  if (figmaUrl && !/^https:\/\/(www\.)?figma\.com\//.test(figmaUrl)) {
    return { ok: false, error: "El enlace de Figma no parece válido." };
  }
  let approval = existing?.approval ?? null;
  if (body.needsApproval === true && !approval) approval = "PENDING";
  if (body.needsApproval === false) approval = null;
  if (mode === "now" && (approval === "PENDING" || approval === "CHANGES")) {
    return { ok: false, error: "Esta publicación aún no está aprobada." };
  }

  const first = media[0];
  const shareToFeed = body.shareToFeed ?? (existing ? existing.shareToFeed !== 0 : true);
  const aiLabel =
    body.aiLabel === undefined ? (existing ? existing.aiLabel : null) : body.aiLabel === null ? null : body.aiLabel ? 1 : 0;
  // Cambiar la etiqueta no pide otra aprobación, pero hay que volver a
  // preparar el contenido en Instagram (la etiqueta va en el contenedor).
  const aiLabelChanged = !!existing && (existing.aiLabel ?? null) !== aiLabel;
  const contentChanged =
    !existing ||
    existing.caption !== caption ||
    existing.format !== format ||
    (existing.media ?? "[]") !== JSON.stringify(media) ||
    (existing.shareToFeed !== 0) !== shareToFeed;

  const status =
    mode === "draft"
      ? existing && ["DRAFT", "READY"].includes(existing.status)
        ? existing.status
        : media.length
          ? "READY"
          : "DRAFT"
      : "SCHEDULED";

  const data: Partial<ContentItem> = {
    title: body.title?.trim() || existing?.title || titleFrom(caption),
    caption,
    format,
    media: JSON.stringify(media),
    mediaType: first?.kind === "video" ? "VIDEO" : existing?.mediaType ?? "IMAGE",
    mediaUrl: first ? `/api/media/${first.thumbKey ?? first.key}` : existing?.mediaUrl ?? "",
    scheduledAt,
    autoPublish: autoPublish ? 1 : 0,
    shareToFeed: shareToFeed ? 1 : 0,
    aiLabel,
    status,
    errorMessage: null,
    pubAttempts: 0,
    approval,
    figmaUrl,
  };
  // Si ya estaba aprobada y se cambia lo que se publica, vuelve a revisión.
  if ((existing?.approval === "APPROVED" || existing?.approval === "CHANGES") && contentChanged && body.needsApproval !== false) {
    data.approval = "PENDING";
    data.approvedAt = null;
  }
  // Si cambia lo que se publica, lo que ya estuviera preparado en Instagram
  // no vale: se vuelve a preparar desde cero.
  if (contentChanged || aiLabelChanged || mode === "draft") {
    data.pubState = null;
    data.pubData = null;
  }
  const facebook: FacebookOptions = {
    fbPublish:
      body.fbPublish === undefined ? existing?.fbPublish ?? null : body.fbPublish === null ? null : body.fbPublish ? 1 : 0,
    fbCaption: body.fbCaption === undefined ? existing?.fbCaption ?? null : body.fbCaption?.trim() ? body.fbCaption.slice(0, 5000) : null,
  };
  return { ok: true, data, facebook };
}

/** No se puede tocar lo publicado ni lo que se está subiendo en este momento. */
export function lockedReason(item: ContentItem): string | null {
  if (item.status === "PUBLISHED") return "Esta publicación ya está publicada.";
  if (item.pubState === "UPLOADING" || item.pubState === "PROCESSING") {
    return "Se está subiendo a Instagram ahora mismo; espera a que termine.";
  }
  return null;
}
