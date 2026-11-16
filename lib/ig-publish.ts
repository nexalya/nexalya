/**
 * Publicación real en Instagram desde el Planificador: reels, posts,
 * carruseles e historias (Instagram API con inicio de sesión de Instagram,
 * graph.instagram.com — el mismo token que ya usa la sincronización).
 *
 * Instagram publica en tres pasos: 1) crear un "contenedor" con el archivo,
 * 2) esperar a que lo procese, 3) publicarlo. Un reel grande puede tardar
 * minutos en subirse y procesarse, y cada ejecución en Netlify tiene unos
 * pocos segundos, así que esto funciona como una máquina de estados: cada
 * llamada a runPublication() avanza lo que le da tiempo y deja apuntado en
 * pubData por dónde va. La tarea programada (cada 5 min) o el botón
 * "Publicar ahora" (que repite la llamada desde el navegador) siguen desde
 * ahí. Se empieza a preparar unos minutos ANTES de la hora (contenedores
 * listos), y solo se publica cuando llega la hora.
 *
 * Los vídeos se suben con la subida reanudable de Instagram
 * (rupload.facebook.com), trozo a trozo desde Netlify Blobs: así no hace
 * falta que el vídeo esté en una URL pública (Netlify no sirve respuestas
 * tan grandes). Las imágenes sí se pasan por URL (/api/media/<clave>.jpg).
 *
 * Con PUBLISH_MODE=mock no se llama a Instagram: se simulan los pasos (para
 * probar la pantalla en local sin publicar nada de verdad).
 */

import {
  claimPublication,
  getContentItem,
  releasePublication,
  updateContentItem,
  type ContentItemWithClient,
} from "@/lib/db-turso";
import { getChunk, getManifest, publicMediaUrl } from "@/lib/media-store";
import { parseMedia, validatePublication, type PlannerFormat, type PlannerMedia, type PubData } from "@/lib/planner";

const API_VERSION = "v21.0";
const GRAPH = `https://graph.instagram.com/${API_VERSION}`;
const RUPLOAD = `https://rupload.facebook.com/ig-api-upload/${API_VERSION}`;
const MAX_ATTEMPTS = 5;

class IgError extends Error {
  constructor(message: string, public retryable: boolean) {
    super(message);
  }
}

type Outcome =
  | { kind: "published"; remoteId: string; permalink: string | null }
  | { kind: "waiting"; pubState: "UPLOADING" | "PROCESSING" | "READY"; pubData: PubData; progress?: number }
  | { kind: "failed"; error: string; retryable: boolean; pubData?: PubData };

// Códigos de error de Meta que suelen ser pasajeros (límite de llamadas,
// error interno...): se reintenta en la siguiente ejecución.
const TRANSIENT_CODES = new Set([1, 2, 4, 17, 32, 341, 613]);

async function igCall(
  method: "GET" | "POST",
  path: string,
  params: Record<string, string | undefined>,
  token: string
): Promise<Record<string, unknown>> {
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined)) as Record<string, string>;
  const qs = new URLSearchParams({ ...clean, access_token: token });
  let res: Response;
  try {
    res =
      method === "GET"
        ? await fetch(`${GRAPH}${path}?${qs}`, { cache: "no-store" })
        : await fetch(`${GRAPH}${path}`, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: qs,
          });
  } catch (err) {
    throw new IgError(`No se pudo conectar con Instagram: ${(err as Error).message}`, true);
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown> & {
    error?: { message?: string; code?: number; is_transient?: boolean; error_user_msg?: string };
  };
  if (!res.ok || data.error) {
    const e = data.error ?? {};
    const retryable = res.status >= 500 || !!e.is_transient || TRANSIENT_CODES.has(e.code ?? -1);
    throw new IgError(e.error_user_msg || e.message || `Instagram respondió ${res.status}.`, retryable);
  }
  return data;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function advance(
  item: ContentItemWithClient,
  opts: { deadline: number; allowPublish: boolean }
): Promise<Outcome> {
  const format = (item.format ?? "POST") as PlannerFormat;
  const media = parseMedia(item.media);
  const errors = validatePublication(format, media, item.caption).filter((i) => i.level === "error");
  if (errors.length) return { kind: "failed", error: errors.map((e) => e.text).join(" "), retryable: false };

  const pd: PubData = item.pubData ? (JSON.parse(item.pubData) as PubData) : {};
  pd.startedAt ??= new Date().toISOString();

  if (process.env.PUBLISH_MODE === "mock") return advanceMock(pd, opts.allowPublish);

  const token = item.client.accessToken;
  const igUserId = item.client.igUserId;
  if (!token || !igUserId) {
    return { kind: "failed", error: "Este cliente no tiene la cuenta de Instagram conectada.", retryable: false };
  }

  const timeLeft = () => opts.deadline - Date.now();

  async function createContainer(params: Record<string, string | undefined>) {
    const r = await igCall("POST", `/${igUserId}/media`, params, token!);
    if (!r.id) throw new IgError("Instagram no devolvió el contenedor.", true);
    return String(r.id);
  }

  // Sube (o sigue subiendo) un vídeo al contenedor. false = se acabó el tiempo.
  async function uploadVideo(m: PlannerMedia, state: { containerId?: string; uploaded?: number }) {
    const manifest = await getManifest(m.key);
    if (!manifest?.complete) throw new IgError(`El archivo «${m.name}» ya no está disponible; vuelve a subirlo.`, false);
    state.uploaded ??= 0;
    while (state.uploaded < manifest.size) {
      if (timeLeft() < 3500) return false;
      const index = Math.floor(state.uploaded / manifest.chunkSize);
      const chunk = await getChunk(manifest.key, index);
      if (!chunk) throw new IgError(`Falta un trozo de «${m.name}»; vuelve a subirlo.`, false);
      const body = chunk.subarray(state.uploaded - index * manifest.chunkSize);
      let res: Response;
      try {
        res = await fetch(`${RUPLOAD}/${state.containerId}`, {
          method: "POST",
          headers: {
            Authorization: `OAuth ${token}`,
            offset: String(state.uploaded),
            file_size: String(manifest.size),
          },
          body: body as unknown as BodyInit,
        });
      } catch (err) {
        throw new IgError(`Se cortó la subida del vídeo: ${(err as Error).message}`, true);
      }
      const j = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        debug_info?: { message?: string };
        error?: { message?: string };
      };
      if (!res.ok || j.success === false) {
        throw new IgError(
          j.debug_info?.message || j.error?.message || `Error subiendo el vídeo (${res.status}).`,
          res.status >= 500
        );
      }
      state.uploaded += body.byteLength;
    }
    return true;
  }

  async function containerStatus(id: string): Promise<{ code: string; text: string }> {
    const r = await igCall("GET", `/${id}`, { fields: "status_code,status" }, token!);
    return { code: String(r.status_code ?? ""), text: String(r.status ?? "") };
  }

  function uploadProgress(): number {
    const videos: { size: number; uploaded: number }[] = [];
    if (format === "CARRUSEL") {
      media.forEach((m, i) => {
        if (m.kind === "video") videos.push({ size: m.size, uploaded: pd.children?.[i]?.uploaded ?? 0 });
      });
    } else if (media[0]?.kind === "video") {
      videos.push({ size: media[0].size, uploaded: pd.uploaded ?? 0 });
    }
    const total = videos.reduce((a, v) => a + v.size, 0);
    return total ? Math.min(1, videos.reduce((a, v) => a + v.uploaded, 0) / total) : 1;
  }

  const waitingUpload = (): Outcome => ({ kind: "waiting", pubState: "UPLOADING", pubData: pd, progress: uploadProgress() });

  try {
    // ---- 1. Contenedores y subida ----
    if (format === "CARRUSEL") {
      pd.children ??= media.map((m) => ({ key: m.key }));
      for (let i = 0; i < media.length; i++) {
        const m = media[i];
        const child = pd.children[i];
        if (!child.containerId) {
          if (timeLeft() < 3000) return waitingUpload();
          child.containerId =
            m.kind === "video"
              ? await createContainer({ media_type: "VIDEO", is_carousel_item: "true", upload_type: "resumable" })
              : await createContainer({ is_carousel_item: "true", image_url: publicMediaUrl(m.key, "jpg") });
          if (m.kind === "video") child.uploaded = 0;
        }
        if (m.kind === "video" && !(await uploadVideo(m, child))) return waitingUpload();
      }
      if (!pd.containerId) {
        // El carrusel solo se crea cuando todas las diapositivas están procesadas.
        for (const child of pd.children) {
          const st = await containerStatus(child.containerId!);
          if (st.code === "ERROR") throw new IgError(`Instagram rechazó una diapositiva: ${st.text}`, false);
          if (st.code !== "FINISHED") return { kind: "waiting", pubState: "PROCESSING", pubData: pd };
        }
        pd.containerId = await createContainer({
          media_type: "CAROUSEL",
          children: pd.children.map((c) => c.containerId).join(","),
          caption: item.caption,
        });
      }
    } else {
      const m = media[0];
      const isVideo = m.kind === "video";
      if (!pd.containerId) {
        const base: Record<string, string | undefined> =
          format === "REEL"
            ? {
                media_type: "REELS",
                caption: item.caption,
                share_to_feed: item.shareToFeed === 0 ? "false" : "true",
                cover_url: m.thumbKey ? publicMediaUrl(m.thumbKey, "jpg") : undefined,
              }
            : format === "STORY"
              ? { media_type: "STORIES" }
              : { caption: item.caption };
        pd.containerId = isVideo
          ? await createContainer({ ...base, upload_type: "resumable" })
          : await createContainer({ ...base, image_url: publicMediaUrl(m.key, "jpg") });
        if (isVideo) pd.uploaded = 0;
      }
      if (isVideo && !(await uploadVideo(m, pd))) return waitingUpload();
    }

    // ---- 2. Esperar a que Instagram lo procese ----
    for (;;) {
      const st = await containerStatus(pd.containerId!);
      if (st.code === "FINISHED") break;
      if (st.code === "PUBLISHED") {
        return { kind: "published", remoteId: item.remoteId ?? pd.containerId!, permalink: item.permalink };
      }
      if (st.code === "ERROR") throw new IgError(`Instagram no pudo procesar el archivo: ${st.text}`, false);
      if (st.code === "EXPIRED") {
        // El contenedor caduca a las 24 h: se vuelve a empezar.
        return { kind: "failed", error: "El contenido preparado caducó en Instagram; se vuelve a preparar.", retryable: true, pubData: {} };
      }
      if (timeLeft() < 4000) return { kind: "waiting", pubState: "PROCESSING", pubData: pd };
      await sleep(2000);
    }

    // ---- 3. Publicar (solo cuando llega la hora) ----
    if (!opts.allowPublish) return { kind: "waiting", pubState: "READY", pubData: pd };
    if (timeLeft() < 2500) return { kind: "waiting", pubState: "READY", pubData: pd };
    const pub = await igCall("POST", `/${igUserId}/media_publish`, { creation_id: pd.containerId }, token);
    const remoteId = String(pub.id);
    let permalink: string | null = null;
    try {
      const info = await igCall("GET", `/${remoteId}`, { fields: "permalink" }, token);
      permalink = (info.permalink as string) ?? null;
    } catch {
      // El enlace es solo informativo: si falla, la publicación ya está hecha.
    }
    return { kind: "published", remoteId, permalink };
  } catch (err) {
    if (err instanceof IgError) {
      let msg = err.message;
      if (/download|media.*(url|fetch)/i.test(msg)) {
        msg += " (Instagram no pudo descargar la imagen: revisa que APP_URL sea la dirección pública de Nexalya.)";
      }
      return { kind: "failed", error: msg, retryable: err.retryable, pubData: pd };
    }
    return { kind: "failed", error: (err as Error).message, retryable: true, pubData: pd };
  }
}

// Simulación para probar en local: recorre los mismos estados que la real.
function advanceMock(pd: PubData, allowPublish: boolean): Outcome {
  if (!pd.step) return { kind: "waiting", pubState: "UPLOADING", pubData: { ...pd, step: "mock-upload" }, progress: 0.5 };
  if (pd.step === "mock-upload") return { kind: "waiting", pubState: "PROCESSING", pubData: { ...pd, step: "mock-processing" } };
  if (!allowPublish) return { kind: "waiting", pubState: "READY", pubData: { ...pd, step: "mock-ready" } };
  return { kind: "published", remoteId: `mock_${Date.now()}`, permalink: null };
}

export interface RunResult {
  id: string;
  status: string;
  pubState: string | null;
  progress?: number;
  errorMessage: string | null;
  permalink: string | null;
  busy?: boolean;
}

/**
 * Avanza la publicación de una pieza durante, como mucho, budgetMs.
 * La llaman la tarea programada y el botón "Publicar ahora".
 */
export async function runPublication(id: string, budgetMs: number): Promise<RunResult> {
  const deadline = Date.now() + budgetMs;
  const claimed = await claimPublication(id, Math.ceil(budgetMs / 1000) + 30);
  const item = await getContentItem(id);
  if (!item) throw new Error("Contenido no encontrado.");
  const base = { id, status: item.status, pubState: item.pubState, errorMessage: item.errorMessage, permalink: item.permalink };
  if (!claimed) return { ...base, busy: true };

  try {
    if (item.status !== "SCHEDULED" || item.autoPublish !== 1) return base;
    // Sin el OK no se sube nada a Instagram (ni siquiera se prepara).
    if (item.approval === "PENDING" || item.approval === "CHANGES") {
      return { ...base, errorMessage: "Falta la aprobación." };
    }
    const allowPublish = Date.now() >= new Date(item.scheduledAt).getTime();
    const outcome = await advance(item, { deadline, allowPublish });

    if (outcome.kind === "published") {
      const updated = await updateContentItem(id, {
        status: "PUBLISHED",
        publishedAt: new Date().toISOString(),
        remoteId: outcome.remoteId,
        permalink: outcome.permalink,
        pubState: null,
        errorMessage: null,
      });
      return { id, status: updated.status, pubState: null, errorMessage: null, permalink: updated.permalink };
    }
    if (outcome.kind === "waiting") {
      await updateContentItem(id, { pubState: outcome.pubState, pubData: JSON.stringify(outcome.pubData), errorMessage: null });
      return { ...base, pubState: outcome.pubState, progress: outcome.progress, errorMessage: null };
    }
    const attempts = (item.pubAttempts ?? 0) + 1;
    if (outcome.retryable && attempts < MAX_ATTEMPTS) {
      await updateContentItem(id, {
        pubAttempts: attempts,
        pubData: outcome.pubData ? JSON.stringify(outcome.pubData) : item.pubData,
        errorMessage: `Reintentando (${attempts}/${MAX_ATTEMPTS - 1}): ${outcome.error}`,
      });
      return { ...base, errorMessage: `Reintentando: ${outcome.error}` };
    }
    await updateContentItem(id, {
      status: "FAILED",
      pubAttempts: attempts,
      pubState: null,
      pubData: null,
      errorMessage: outcome.error,
    });
    return { ...base, status: "FAILED", pubState: null, errorMessage: outcome.error };
  } finally {
    await releasePublication(id);
  }
}

/** ¿El token del cliente tiene permiso para publicar? (llamada de solo lectura) */
export async function checkPublishingPermission(
  token: string,
  igUserId: string
): Promise<{ ok: true; used: number; limit: number } | { ok: false; error: string }> {
  if (process.env.PUBLISH_MODE === "mock") return { ok: true, used: 0, limit: 100 };
  try {
    const r = (await igCall("GET", `/${igUserId}/content_publishing_limit`, { fields: "quota_usage,config" }, token)) as {
      data?: { quota_usage?: number; config?: { quota_total?: number } }[];
    };
    const row = r.data?.[0];
    return { ok: true, used: row?.quota_usage ?? 0, limit: row?.config?.quota_total ?? 100 };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}
