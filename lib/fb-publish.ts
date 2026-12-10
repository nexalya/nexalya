/**
 * Publicación en la PÁGINA de Facebook del cliente, justo después de que
 * la pieza salga en Instagram (lib/ig-publish.ts la arranca y la tarea
 * programada la termina si hace falta más de una ejecución).
 *
 * Usa el token de la página que se guardó al conectarla (Facebook Login,
 * /api/facebook/oauth/*): solo esa página, sin tocar el Centro de cuentas
 * de Meta ni enlazar perfiles.
 *
 * Cómo se publica cada formato (Graph API de páginas):
 *  - POST: /{page}/photos con la imagen y el texto.
 *  - CARRUSEL: cada imagen a /{page}/photos sin publicar y luego una sola
 *    publicación en /{page}/feed con todas (attached_media). Los vídeos de
 *    un carrusel no se pueden mezclar así: se publican solo las imágenes.
 *  - REEL: /{page}/video_reels (start → Facebook se descarga el vídeo desde
 *    su enlace público con rupload + file_url → finish con el texto) y se
 *    espera a que termine de procesarlo.
 *  - STORY: imagen → /{page}/photos sin publicar + /{page}/photo_stories;
 *    vídeo → /{page}/video_stories (start, rupload, finish).
 *
 * Igual que en Instagram, funciona por pasos: cada llamada avanza lo que le
 * da tiempo y deja apuntado en fbData por dónde va.
 */

import type { ContentItemWithClient } from "@/lib/db-turso";
import { publicMediaUrl, publicVideoUrl } from "@/lib/media-store";
import { parseMedia, type PlannerFormat } from "@/lib/planner";

const API_VERSION = "v21.0";
const GRAPH = `https://graph.facebook.com/${API_VERSION}`;
const RUPLOAD = `https://rupload.facebook.com/video-upload/${API_VERSION}`;

export interface FbData {
  step?: string;
  /** imágenes de un carrusel ya subidas sin publicar, en orden */
  photoIds?: string[];
  /** foto de una historia de imagen */
  photoId?: string;
  videoId?: string;
  uploaded?: boolean;
  finished?: boolean;
  postId?: string;
}

export type FbOutcome =
  | { kind: "published"; remoteId: string; permalink: string | null }
  | { kind: "waiting"; fbData: FbData }
  | { kind: "failed"; error: string; retryable: boolean; fbData?: FbData };

class FbError extends Error {
  constructor(message: string, public retryable: boolean) {
    super(message);
  }
}

const TRANSIENT_CODES = new Set([1, 2, 4, 17, 32, 341, 368, 613]);

async function fbCall(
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
    throw new FbError(`No se pudo conectar con Facebook: ${(err as Error).message}`, true);
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown> & {
    error?: { message?: string; code?: number; is_transient?: boolean; error_user_msg?: string };
  };
  if (!res.ok || data.error) {
    const e = data.error ?? {};
    const retryable = res.status >= 500 || !!e.is_transient || TRANSIENT_CODES.has(e.code ?? -1);
    throw new FbError(e.error_user_msg || e.message || `Facebook respondió ${res.status}.`, retryable);
  }
  return data;
}

/** Facebook se descarga el vídeo él mismo desde su enlace público. */
async function hostedUpload(videoId: string, fileUrl: string, token: string) {
  let res: Response;
  try {
    res = await fetch(`${RUPLOAD}/${videoId}`, {
      method: "POST",
      headers: { Authorization: `OAuth ${token}`, file_url: fileUrl },
    });
  } catch (err) {
    throw new FbError(`No se pudo enviar el vídeo a Facebook: ${(err as Error).message}`, true);
  }
  const data = (await res.json().catch(() => ({}))) as { success?: boolean; debug_info?: { message?: string } };
  if (!res.ok || !data.success) {
    throw new FbError(data.debug_info?.message || `Facebook no aceptó el vídeo (${res.status}).`, res.status >= 500);
  }
}

async function permalinkOf(id: string, token: string): Promise<string | null> {
  try {
    const r = await fbCall("GET", `/${id}`, { fields: "permalink_url" }, token);
    const url = r.permalink_url as string | undefined;
    if (!url) return null;
    return url.startsWith("http") ? url : `https://www.facebook.com${url}`;
  } catch {
    return null; // solo informativo
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Texto que sale en Facebook: el propio si lo hay, si no el de Instagram. */
export function facebookCaption(item: Pick<ContentItemWithClient, "caption" | "fbCaption">): string {
  return (item.fbCaption ?? "").trim() || item.caption;
}

export async function advanceFacebook(
  item: ContentItemWithClient,
  page: { id: string; token: string },
  deadline: number
): Promise<FbOutcome> {
  const fd: FbData = item.fbData ? (JSON.parse(item.fbData) as FbData) : {};
  if (process.env.PUBLISH_MODE === "mock") {
    if (!fd.step) return { kind: "waiting", fbData: { step: "mock-processing" } };
    return { kind: "published", remoteId: `mock_fb_${Date.now()}`, permalink: null };
  }

  const format = (item.format ?? "POST") as PlannerFormat;
  const media = parseMedia(item.media);
  const caption = facebookCaption(item);
  const { id: pageId, token } = page;
  const timeLeft = () => deadline - Date.now();

  try {
    if (format === "POST" || (format === "CARRUSEL" && media.filter((m) => m.kind === "image").length === 1)) {
      const img = media.find((m) => m.kind === "image");
      if (!img) return { kind: "failed", error: "Facebook: no hay imagen que publicar.", retryable: false };
      const r = await fbCall("POST", `/${pageId}/photos`, { url: publicMediaUrl(img.key, "jpg"), message: caption, published: "true" }, token);
      const postId = String(r.post_id ?? r.id);
      return { kind: "published", remoteId: postId, permalink: await permalinkOf(postId, token) };
    }

    if (format === "CARRUSEL") {
      const images = media.filter((m) => m.kind === "image");
      if (!images.length) return { kind: "failed", error: "Facebook: el carrusel solo tiene vídeos y no se puede publicar así.", retryable: false };
      fd.photoIds ??= [];
      for (let i = fd.photoIds.length; i < images.length; i++) {
        if (timeLeft() < 3000) return { kind: "waiting", fbData: fd };
        const r = await fbCall("POST", `/${pageId}/photos`, { url: publicMediaUrl(images[i].key, "jpg"), published: "false" }, token);
        fd.photoIds.push(String(r.id));
      }
      if (timeLeft() < 2500) return { kind: "waiting", fbData: fd };
      const params: Record<string, string> = { message: caption };
      fd.photoIds.forEach((id, i) => (params[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id })));
      const r = await fbCall("POST", `/${pageId}/feed`, params, token);
      const postId = String(r.id);
      return { kind: "published", remoteId: postId, permalink: await permalinkOf(postId, token) };
    }

    const m = media[0];
    if (!m) return { kind: "failed", error: "Facebook: falta el archivo.", retryable: false };

    if (format === "STORY" && m.kind === "image") {
      if (!fd.photoId) {
        const r = await fbCall("POST", `/${pageId}/photos`, { url: publicMediaUrl(m.key, "jpg"), published: "false" }, token);
        fd.photoId = String(r.id);
      }
      if (timeLeft() < 2500) return { kind: "waiting", fbData: fd };
      const r = await fbCall("POST", `/${pageId}/photo_stories`, { photo_id: fd.photoId }, token);
      return { kind: "published", remoteId: String(r.post_id ?? fd.photoId), permalink: null };
    }

    // REEL o historia de vídeo: start → subida por enlace → finish
    if (m.kind !== "video") return { kind: "failed", error: "Facebook: un reel tiene que ser un vídeo.", retryable: false };
    const edge = format === "STORY" ? "video_stories" : "video_reels";
    if (!fd.videoId) {
      const r = await fbCall("POST", `/${pageId}/${edge}`, { upload_phase: "start" }, token);
      fd.videoId = String(r.video_id);
      if (timeLeft() < 3000) return { kind: "waiting", fbData: fd };
    }
    if (!fd.uploaded) {
      await hostedUpload(fd.videoId, publicVideoUrl(m.key), token);
      fd.uploaded = true;
      if (timeLeft() < 3000) return { kind: "waiting", fbData: fd };
    }
    if (!fd.finished) {
      const r = await fbCall(
        "POST",
        `/${pageId}/${edge}`,
        format === "STORY"
          ? { upload_phase: "finish", video_id: fd.videoId }
          : { upload_phase: "finish", video_id: fd.videoId, video_state: "PUBLISHED", description: caption },
        token
      );
      fd.finished = true;
      if (r.post_id) fd.postId = String(r.post_id);
      if (format === "STORY") return { kind: "published", remoteId: fd.postId ?? fd.videoId, permalink: null };
    }
    // Reel: esperar a que Facebook lo procese y lo publique.
    for (;;) {
      const st = (await fbCall("GET", `/${fd.videoId}`, { fields: "status" }, token)) as {
        status?: { video_status?: string; publishing_phase?: { status?: string; errors?: { message?: string }[] }; processing_phase?: { status?: string } };
      };
      const s = st.status ?? {};
      if (s.video_status === "error" || s.processing_phase?.status === "error" || s.publishing_phase?.status === "error") {
        const why = s.publishing_phase?.errors?.[0]?.message ?? "Facebook no pudo procesar el vídeo.";
        return { kind: "failed", error: `Facebook: ${why}`, retryable: false };
      }
      if (s.publishing_phase?.status === "complete" || s.video_status === "ready") {
        return { kind: "published", remoteId: fd.videoId, permalink: await permalinkOf(fd.videoId, token) };
      }
      if (timeLeft() < 4000) return { kind: "waiting", fbData: fd };
      await sleep(2000);
    }
  } catch (err) {
    if (err instanceof FbError) return { kind: "failed", error: `Facebook: ${err.message}`, retryable: err.retryable, fbData: fd };
    return { kind: "failed", error: `Facebook: ${(err as Error).message}`, retryable: true, fbData: fd };
  }
}
