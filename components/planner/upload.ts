// Preparación y subida de archivos en el navegador para el Planificador:
// convierte imágenes a JPG (lo único que acepta Instagram por API), lee
// medidas y duración de los vídeos, saca la portada de un fotograma y sube
// todo por trozos a /api/media (ver lib/media-store.ts).

import type { PlannerMedia } from "@/lib/planner";

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_LONG_SIDE = 2160;

export interface PreparedFile {
  blob: Blob;
  kind: "image" | "video";
  name: string;
  contentType: string;
  width: number;
  height: number;
  duration?: number;
  /** URL local para la vista previa mientras se sube */
  previewUrl: string;
}

function videoType(file: File): string | null {
  if (file.type === "video/mp4" || file.type === "video/quicktime") return file.type;
  if (/\.mp4$/i.test(file.name)) return "video/mp4";
  if (/\.mov$/i.test(file.name)) return "video/quicktime";
  return null;
}

async function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No se pudo convertir la imagen."))), "image/jpeg", quality)
  );
}

export async function prepareFile(file: File): Promise<PreparedFile> {
  const vType = videoType(file);
  if (vType) {
    const url = URL.createObjectURL(file);
    const meta = await new Promise<{ w: number; h: number; d: number }>((resolve, reject) => {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.muted = true;
      v.onloadedmetadata = () => resolve({ w: v.videoWidth, h: v.videoHeight, d: v.duration });
      v.onerror = () => reject(new Error(`No se puede leer el vídeo «${file.name}».`));
      v.src = url;
    });
    return {
      blob: file,
      kind: "video",
      name: file.name,
      contentType: vType,
      width: meta.w,
      height: meta.h,
      duration: Math.round(meta.d * 10) / 10,
      previewUrl: url,
    };
  }

  if (!file.type.startsWith("image/")) throw new Error(`«${file.name}» no es una imagen ni un vídeo MP4/MOV.`);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(`No se puede abrir «${file.name}». Expórtala como JPG o PNG.`);
  }
  let { width, height } = bitmap;
  let blob: Blob = file;
  if (file.type !== "image/jpeg" || file.size > MAX_IMAGE_BYTES) {
    const scale = Math.min(1, MAX_LONG_SIDE / Math.max(width, height));
    width = Math.round(width * scale);
    height = Math.round(height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff"; // las transparencias de un PNG quedan en blanco, no en negro
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    blob = await canvasToJpeg(canvas, 0.92);
    if (blob.size > MAX_IMAGE_BYTES) blob = await canvasToJpeg(canvas, 0.8);
  }
  bitmap.close();
  return {
    blob,
    kind: "image",
    name: file.name.replace(/\.(png|webp|heic|gif|jpeg)$/i, ".jpg"),
    contentType: "image/jpeg",
    width,
    height,
    previewUrl: URL.createObjectURL(blob),
  };
}

/** Fotograma de un vídeo en el segundo `time`, como JPG (portada del reel). */
export async function grabFrame(videoUrl: string, time: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const v = document.createElement("video");
    v.muted = true;
    v.preload = "auto";
    v.crossOrigin = "anonymous";
    v.onloadedmetadata = () => {
      v.currentTime = Math.min(Math.max(0, time), Math.max(0, v.duration - 0.1));
    };
    v.onseeked = async () => {
      try {
        const scale = Math.min(1, 1080 / v.videoWidth);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(v.videoWidth * scale);
        canvas.height = Math.round(v.videoHeight * scale);
        canvas.getContext("2d")!.drawImage(v, 0, 0, canvas.width, canvas.height);
        resolve(await canvasToJpeg(canvas, 0.9));
      } catch (err) {
        reject(err);
      }
    };
    v.onerror = () => reject(new Error("No se pudo sacar la portada del vídeo."));
    v.src = videoUrl;
  });
}

async function withRetry<T>(fn: () => Promise<T>, tries = 3): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (err) {
      last = err;
      await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
  }
  throw last;
}

async function jsonOrThrow(res: Response) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Error ${res.status}`);
  return data;
}

/** Sube un archivo por trozos y devuelve su clave. */
export async function uploadBlob(
  clientId: string,
  blob: Blob,
  name: string,
  contentType: string,
  onProgress?: (fraction: number) => void
): Promise<string> {
  const init = (await jsonOrThrow(
    await fetch("/api/media", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId, name, contentType, size: blob.size }),
    })
  )) as { key: string; chunkSize: number; chunks: number };

  for (let i = 0; i < init.chunks; i++) {
    const part = blob.slice(i * init.chunkSize, Math.min(blob.size, (i + 1) * init.chunkSize));
    await withRetry(async () =>
      jsonOrThrow(
        await fetch(`/api/media/${init.key}/chunks/${i}`, {
          method: "PUT",
          headers: { "Content-Type": "application/octet-stream" },
          body: part,
        })
      )
    );
    onProgress?.((i + 1) / init.chunks);
  }
  await jsonOrThrow(await fetch(`/api/media/${init.key}/complete`, { method: "POST" }));
  return init.key;
}

/** Prepara + sube un archivo (y su portada si es vídeo). */
export async function uploadPrepared(
  clientId: string,
  prepared: PreparedFile,
  onProgress?: (fraction: number) => void
): Promise<PlannerMedia> {
  const key = await uploadBlob(clientId, prepared.blob, prepared.name, prepared.contentType, (f) =>
    onProgress?.(prepared.kind === "video" ? f * 0.95 : f)
  );
  let thumbKey: string | undefined;
  if (prepared.kind === "video") {
    try {
      const frame = await grabFrame(prepared.previewUrl, Math.min(1, (prepared.duration ?? 2) / 2));
      thumbKey = await uploadBlob(clientId, frame, prepared.name.replace(/\.\w+$/, "-portada.jpg"), "image/jpeg");
    } catch {
      // Sin portada: Instagram usa el primer fotograma.
    }
    onProgress?.(1);
  }
  return {
    key,
    kind: prepared.kind,
    name: prepared.name,
    size: prepared.blob.size,
    width: prepared.width,
    height: prepared.height,
    duration: prepared.duration,
    thumbKey,
  };
}
