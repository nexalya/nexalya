import { getStore } from "@netlify/blobs";

// Sirve un vídeo del Planificador ENTERO, en una sola respuesta.
//
// Con la conexión «Instagram Login» que usa Nexalya, Instagram no admite la
// subida por trozos: hay que darle un enlace público (video_url) y él se
// descarga el archivo completo. Las funciones normales de Netlify no pueden
// devolver más de ~6 MB por respuesta, así que esto es una Edge Function,
// que va mandando los trozos guardados en Netlify Blobs uno detrás de otro
// sin cargarlos todos en memoria. Admite también «Range».
//
// Es público a propósito, igual que /api/media/[key]: la clave es un UUID
// aleatorio imposible de adivinar.

interface Manifest {
  key: string;
  contentType: string;
  size: number;
  chunkSize: number;
  chunks: number;
  complete: boolean;
}

export default async (req: Request) => {
  const url = new URL(req.url);
  const key = url.pathname.split("/").pop()!.replace(/\.(mp4|mov)$/i, "");
  if (!/^[0-9a-f-]{36}$/.test(key)) return new Response("No encontrado", { status: 404 });

  const store = getStore({ name: "nexalya-media", consistency: "strong" });
  const raw = await store.get(`${key}.manifest`, { type: "text" });
  if (!raw) return new Response("No encontrado", { status: 404 });
  const m = JSON.parse(raw) as Manifest;
  if (!m.complete) return new Response("No encontrado", { status: 404 });

  let start = 0;
  let end = m.size - 1;
  let partial = false;
  const range = req.headers.get("range");
  const match = range ? /bytes=(\d*)-(\d*)/.exec(range) : null;
  if (match) {
    partial = true;
    if (match[1] === "" && match[2] !== "") start = Math.max(0, m.size - Number(match[2]));
    else {
      start = Number(match[1] || 0);
      if (match[2] !== "") end = Math.min(Number(match[2]), m.size - 1);
    }
    if (start > end || start >= m.size) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${m.size}` } });
    }
  }

  const headers: Record<string, string> = {
    "Content-Type": m.contentType || "video/mp4",
    "Content-Length": String(end - start + 1),
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=86400",
  };
  if (partial) headers["Content-Range"] = `bytes ${start}-${end}/${m.size}`;
  if (req.method === "HEAD") return new Response(null, { status: partial ? 206 : 200, headers });

  const first = Math.floor(start / m.chunkSize);
  const last = Math.floor(end / m.chunkSize);
  let i = first;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (i > last) return controller.close();
      const buf = await store.get(`${key}.part${i}`, { type: "arrayBuffer" });
      if (!buf) return controller.error(new Error(`Falta el trozo ${i}`));
      const offset = i * m.chunkSize;
      const from = Math.max(0, start - offset);
      const to = Math.min(buf.byteLength, end - offset + 1);
      controller.enqueue(new Uint8Array(buf, from, to - from));
      i++;
    },
  });
  return new Response(body, { status: partial ? 206 : 200, headers });
};

export const config = { path: "/media-full/*", method: ["GET", "HEAD"] };
