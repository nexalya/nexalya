/**
 * Almacén de los archivos que se programan desde el Planificador (vídeos,
 * imágenes de posts/carruseles/historias y portadas de reels).
 *
 * En Netlify usa Netlify Blobs (incluido en el plan, sin cuentas ni claves
 * nuevas). En local, sin el entorno de Netlify, guarda en data/uploads/
 * (carpeta ignorada por git), para poder probar sin tocar nada real.
 *
 * Los archivos se guardan POR TROZOS de CHUNK_SIZE: las funciones de
 * Netlify no aceptan peticiones de más de ~6 MB, así que un reel de 80 MB
 * no se puede subir de una vez. El navegador lo trocea, sube cada trozo
 * por separado (app/api/media/[key]/chunks/[index]) y luego, a la hora de
 * publicar, esos mismos trozos se mandan a Instagram con su subida
 * reanudable (ver lib/ig-publish.ts).
 */

import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

export const CHUNK_SIZE = 4 * 1024 * 1024; // 4 MB: cabe con margen en una petición de Netlify

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // límite de Instagram para imágenes
export const MAX_VIDEO_BYTES = 300 * 1024 * 1024; // límite de Instagram para reels

export interface MediaManifest {
  key: string;
  clientId: string;
  name: string;
  contentType: string;
  size: number;
  chunkSize: number;
  chunks: number;
  complete: boolean;
  createdAt: string;
}

interface Backend {
  getBytes(name: string): Promise<Uint8Array | null>;
  setBytes(name: string, data: Uint8Array): Promise<void>;
  delete(name: string): Promise<void>;
}

// ---- Netlify Blobs ----
async function netlifyBackend(): Promise<Backend | null> {
  if (process.env.MEDIA_STORE === "fs") return null;
  try {
    const { getStore } = await import("@netlify/blobs");
    // Comprueba ya aquí que hay entorno de Blobs (fuera de Netlify lanza).
    getStore({ name: "nexalya-media", consistency: "strong" });
    // El almacén se pide de nuevo en CADA operación: lleva dentro el token
    // de acceso de la invocación en curso, y ese token caduca. La tarea de
    // publicar llama cada 5 min y mantiene viva la misma instancia durante
    // días, así que un almacén guardado en memoria acababa dando
    // «Failed to decode token: Token expired» (500 en /api/media, 04/12/2026).
    const store = () => getStore({ name: "nexalya-media", consistency: "strong" });
    return {
      async getBytes(name) {
        const buf = await store().get(name, { type: "arrayBuffer" });
        return buf ? new Uint8Array(buf) : null;
      },
      async setBytes(name, data) {
        // Copia a un ArrayBuffer propio: set() no acepta vistas parciales.
        await store().set(name, data.slice().buffer as ArrayBuffer);
      },
      async delete(name) {
        await store().delete(name);
      },
    };
  } catch {
    // Fuera de Netlify (ej. `next dev`) getStore lanza
    // MissingBlobsEnvironmentError: usamos el disco local.
    return null;
  }
}

// ---- Disco local (desarrollo) ----
const LOCAL_DIR = path.join(process.cwd(), "data", "uploads");

function fsBackend(): Backend {
  const file = (name: string) => path.join(LOCAL_DIR, name.replace(/[^a-zA-Z0-9._-]/g, "_"));
  return {
    async getBytes(name) {
      try {
        return new Uint8Array(await fs.readFile(file(name)));
      } catch {
        return null;
      }
    },
    async setBytes(name, data) {
      await fs.mkdir(LOCAL_DIR, { recursive: true });
      await fs.writeFile(file(name), data);
    },
    async delete(name) {
      await fs.rm(file(name), { force: true });
    },
  };
}

let backendPromise: Promise<Backend> | null = null;
function backend(): Promise<Backend> {
  if (!backendPromise) backendPromise = netlifyBackend().then((b) => b ?? fsBackend());
  return backendPromise;
}

const manifestName = (key: string) => `${key}.manifest`;
const chunkName = (key: string, index: number) => `${key}.part${index}`;

export function isValidKey(key: string): boolean {
  return /^[0-9a-f-]{36}$/.test(key);
}

export async function createMedia(data: {
  clientId: string;
  name: string;
  contentType: string;
  size: number;
}): Promise<MediaManifest> {
  const manifest: MediaManifest = {
    key: randomUUID(),
    clientId: data.clientId,
    name: data.name.slice(0, 200),
    contentType: data.contentType,
    size: data.size,
    chunkSize: CHUNK_SIZE,
    chunks: Math.max(1, Math.ceil(data.size / CHUNK_SIZE)),
    complete: false,
    createdAt: new Date().toISOString(),
  };
  await saveManifest(manifest);
  return manifest;
}

async function saveManifest(m: MediaManifest) {
  const b = await backend();
  await b.setBytes(manifestName(m.key), new TextEncoder().encode(JSON.stringify(m)));
}

export async function getManifest(key: string): Promise<MediaManifest | null> {
  if (!isValidKey(key)) return null;
  const b = await backend();
  const bytes = await b.getBytes(manifestName(key));
  if (!bytes) return null;
  return JSON.parse(new TextDecoder().decode(bytes)) as MediaManifest;
}

export function expectedChunkLength(m: MediaManifest, index: number): number {
  if (index < m.chunks - 1) return m.chunkSize;
  return m.size - m.chunkSize * (m.chunks - 1);
}

export async function putChunk(m: MediaManifest, index: number, data: Uint8Array) {
  const b = await backend();
  await b.setBytes(chunkName(m.key, index), data);
}

export async function getChunk(key: string, index: number): Promise<Uint8Array | null> {
  const b = await backend();
  return b.getBytes(chunkName(key, index));
}

/** Comprueba que están todos los trozos y marca el archivo como completo. */
export async function completeMedia(m: MediaManifest): Promise<{ ok: true } | { ok: false; error: string }> {
  for (let i = 0; i < m.chunks; i++) {
    const chunk = await getChunk(m.key, i);
    if (!chunk) return { ok: false, error: `Falta el trozo ${i + 1} de ${m.chunks}.` };
    if (chunk.byteLength !== expectedChunkLength(m, i)) {
      return { ok: false, error: `El trozo ${i + 1} no tiene el tamaño esperado.` };
    }
  }
  await saveManifest({ ...m, complete: true });
  return { ok: true };
}

/** Lee un rango de bytes [start, end] (ambos incluidos) juntando trozos. */
export async function readRange(m: MediaManifest, start: number, end: number): Promise<Uint8Array> {
  const out = new Uint8Array(end - start + 1);
  let written = 0;
  const first = Math.floor(start / m.chunkSize);
  const last = Math.floor(end / m.chunkSize);
  for (let i = first; i <= last; i++) {
    const chunk = await getChunk(m.key, i);
    if (!chunk) throw new Error(`Falta el trozo ${i + 1} del archivo.`);
    const chunkStart = i * m.chunkSize;
    const from = Math.max(start, chunkStart) - chunkStart;
    const to = Math.min(end, chunkStart + chunk.byteLength - 1) - chunkStart;
    out.set(chunk.subarray(from, to + 1), written);
    written += to - from + 1;
  }
  return out;
}

export async function deleteMedia(m: MediaManifest) {
  const b = await backend();
  for (let i = 0; i < m.chunks; i++) await b.delete(chunkName(m.key, i));
  await b.delete(manifestName(m.key));
}

/** URL pública de un archivo (la que Instagram descarga en imágenes). */
/** Enlace público al vídeo ENTERO (Edge Function media-full), para el video_url de Instagram. */
export function publicVideoUrl(key: string): string {
  const base = (process.env.APP_URL || process.env.URL || "").replace(/\/$/, "");
  return `${base}/media-full/${key}.mp4`;
}

export function publicMediaUrl(key: string, ext?: string): string {
  const base = (process.env.APP_URL || process.env.URL || "").replace(/\/$/, "");
  return `${base}/api/media/${key}${ext ? `.${ext}` : ""}`;
}
