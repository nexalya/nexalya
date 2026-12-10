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
 * Instagram se descarga los archivos desde enlaces públicos: las imágenes
 * desde /api/media/<clave>.jpg y los vídeos ENTEROS desde /media-full/
 * <clave>.mp4 (Edge Function, porque una función normal no puede devolver
 * más de ~6 MB). La subida por trozos (rupload) no sirve: Meta solo la
 * permite con Facebook Login, y Nexalya usa Instagram Login.
 *
 * Con PUBLISH_MODE=mock no se llama a Instagram: se simulan los pasos (para
 * probar la pantalla en local sin publicar nada de verdad).
 */

import {
  claimPublication,
  getClientFacebookPage,
  getContentItem,
  releasePublication,
  updateContentItem,
  updateFacebookFields,
  type ContentItemWithClient,
} from "@/lib/db-turso";
import { advanceFacebook } from "@/lib/fb-publish";
import { publicMediaUrl, publicVideoUrl } from "@/lib/media-store";
import { parseMedia, validatePublication, type PlannerFormat, type PlannerMedia, type PubData } from "@/lib/planner";

const API_VERSION = "v21.0";
const GRAPH = `https://graph.instagram.com/${API_VERSION}`;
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
  opts: {
    deadline: number;
    allowPublish: boolean;
    onProgress?: (pubState: "UPLOADING" | "PROCESSING", pd: PubData) => Promise<void>;
  }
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
    let r;
    try {
      r = await igCall("POST", `/${igUserId}/media`, params, token!);
    } catch (err) {
      // Si Instagram no admite la etiqueta en este tipo (p. ej. historias),
      // se publica igual sin ella antes que dejar de publicar.
      if (!params.is_ai_generated || !(err instanceof IgError) || !/is_ai_generated/i.test(err.message)) throw err;
      const { is_ai_generated: _omit, ...rest } = params;
      r = await igCall("POST", `/${igUserId}/media`, rest, token!);
    }
    if (!r.id) throw new IgError("Instagram no devolvió el contenedor.", true);
    return String(r.id);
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

  // Guarda pubData a mitad de ejecución (en orden: cada guardado lleva todo
  // lo conseguido hasta ese momento).
  let saveChain: Promise<void> = Promise.resolve();
  const saveProgress = (pubState: "UPLOADING" | "PROCESSING") => {
    if (!opts.onProgress) return saveChain;
    saveChain = saveChain.then(() => opts.onProgress!(pubState, pd)).catch(() => {});
    return saveChain;
  };

  const waitingUpload = (): Outcome => ({ kind: "waiting", pubState: "UPLOADING", pubData: pd, progress: uploadProgress() });

  // Etiqueta «Info de IA» (is_ai_generated, junio 2026). Sin decidir = los
  // reels y cualquier vídeo (también historias de vídeo).
  const hasVideo = media.some((m) => m.kind === "video");
  const aiGenerated = (item.aiLabel ?? (format === "REEL" || hasVideo ? 1 : 0)) === 1;
  const aiParam = aiGenerated ? { is_ai_generated: "true" } : {};

  try {
    // ---- 1. Contenedores y subida ----
    if (format === "CARRUSEL") {
      pd.children ??= media.map((m) => ({ key: m.key }));
      // Instagram tarda varios segundos en aceptar cada diapositiva (se
      // descarga la imagen al momento). Se crean todas las que faltan A LA
      // VEZ y cada una se guarda en cuanto está, para que una ejecución
      // cortada no pierda lo hecho (09/12: un carrusel de 6 se quedó
      // atascado en 4 porque se creaban de una en una y sin guardar).
      const pending = media.map((m, i) => ({ m, child: pd.children![i] })).filter(({ child }) => !child.containerId);
      if (pending.length) {
        if (timeLeft() < 3000) return waitingUpload();
        const results = await Promise.allSettled(
          pending.map(async ({ m, child }) => {
            const id =
              m.kind === "video"
                ? await createContainer({ media_type: "VIDEO", is_carousel_item: "true", video_url: publicVideoUrl(m.key) })
                : await createContainer({ is_carousel_item: "true", image_url: publicMediaUrl(m.key, "jpg") });
            child.containerId = id;
            // Instagram descarga el vídeo él mismo desde video_url.
            if (m.kind === "video") child.uploaded = m.size;
            await saveProgress("UPLOADING");
          })
        );
        const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
        if (failed) throw failed.reason;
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
          ...aiParam,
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
                ...aiParam,
              }
            : format === "STORY"
              ? { media_type: "STORIES", ...aiParam }
              : { caption: item.caption, ...aiParam };
        // Con «Instagram Login» no existe la subida por trozos (solo con
        // Facebook Login): Instagram se descarga el vídeo desde video_url.
        pd.containerId = isVideo
          ? await createContainer({ ...base, video_url: publicVideoUrl(m.key) })
          : await createContainer({ ...base, image_url: publicMediaUrl(m.key, "jpg") });
        if (isVideo) pd.uploaded = m.size;
      }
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
  /** Página de Facebook: WORKING / PUBLISHED / FAILED (null = no va a Facebook) */
  fbState?: string | null;
  fbError?: string | null;
}

/**
 * Avanza la publicación en la página de Facebook de una pieza que ya salió
 * en Instagram (fbState = WORKING).
 */
async function runFacebook(item: ContentItemWithClient, deadline: number): Promise<{ fbState: string; fbError: string | null }> {
  const page = await getClientFacebookPage(item.clientId);
  if (!page) {
    const fbError = "La página de Facebook ya no está conectada.";
    await updateFacebookFields(item.id, { fbState: "FAILED", fbError, fbData: null });
    return { fbState: "FAILED", fbError };
  }
  const outcome = await advanceFacebook(item, page, deadline);
  if (outcome.kind === "published") {
    await updateFacebookFields(item.id, {
      fbState: "PUBLISHED",
      fbRemoteId: outcome.remoteId,
      fbPermalink: outcome.permalink,
      fbData: null,
      fbError: null,
    });
    return { fbState: "PUBLISHED", fbError: null };
  }
  if (outcome.kind === "waiting") {
    await updateFacebookFields(item.id, { fbData: JSON.stringify(outcome.fbData), fbError: null });
    return { fbState: "WORKING", fbError: null };
  }
  const attempts = (item.fbAttempts ?? 0) + 1;
  if (outcome.retryable && attempts < MAX_ATTEMPTS) {
    const fbError = `Reintentando (${attempts}/${MAX_ATTEMPTS - 1}): ${outcome.error}`;
    await updateFacebookFields(item.id, {
      fbAttempts: attempts,
      fbData: outcome.fbData ? JSON.stringify(outcome.fbData) : item.fbData ?? null,
      fbError,
    });
    return { fbState: "WORKING", fbError };
  }
  await updateFacebookFields(item.id, { fbState: "FAILED", fbAttempts: attempts, fbData: null, fbError: outcome.error });
  return { fbState: "FAILED", fbError: outcome.error };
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
    // Ya salió en Instagram y falta terminar en la página de Facebook.
    if (item.status === "PUBLISHED" && item.fbState === "WORKING") {
      return { ...base, ...(await runFacebook(item, deadline)) };
    }
    if (item.status !== "SCHEDULED" || item.autoPublish !== 1) return base;
    // Sin el OK no se sube nada a Instagram (ni siquiera se prepara).
    if (item.approval === "PENDING" || item.approval === "CHANGES") {
      return { ...base, errorMessage: "Falta la aprobación." };
    }
    const allowPublish = Date.now() >= new Date(item.scheduledAt).getTime();
    const outcome = await advance(item, {
      deadline,
      allowPublish,
      onProgress: async (pubState, pd) => {
        await updateContentItem(id, { pubState, pubData: JSON.stringify(pd), errorMessage: null });
      },
    });

    if (outcome.kind === "published") {
      const updated = await updateContentItem(id, {
        status: "PUBLISHED",
        publishedAt: new Date().toISOString(),
        remoteId: outcome.remoteId,
        permalink: outcome.permalink,
        pubState: null,
        errorMessage: null,
      });
      const result: RunResult = { id, status: updated.status, pubState: null, errorMessage: null, permalink: updated.permalink };
      // Y a continuación en la página de Facebook, si el cliente la tiene
      // conectada y la pieza no lo desactiva (fbPublish = 0).
      if (item.fbPublish !== 0 && (await getClientFacebookPage(item.clientId))) {
        await updateFacebookFields(id, { fbState: "WORKING", fbData: null, fbError: null, fbAttempts: 0 });
        const fresh = await getContentItem(id);
        if (fresh && deadline - Date.now() > 3000) return { ...result, ...(await runFacebook(fresh, deadline)) };
        return { ...result, fbState: "WORKING", fbError: null };
      }
      return result;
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
