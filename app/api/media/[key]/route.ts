import { NextRequest, NextResponse } from "next/server";
import { getManifest, readRange } from "@/lib/media-store";

// Sirve un archivo del Planificador. Es PÚBLICO a propósito: Instagram
// descarga desde aquí las imágenes al publicar, y la clave es un UUID
// aleatorio imposible de adivinar. Admite "Range" (Safari no reproduce
// un vídeo sin él) y nunca devuelve más de MAX_SLICE de golpe, porque
// Netlify limita el tamaño de cada respuesta.
export const dynamic = "force-dynamic";

const MAX_SLICE = 4 * 1024 * 1024;

export async function GET(req: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const { key: raw } = await params;
  const key = raw.replace(/\.(jpg|jpeg|mp4|mov)$/i, "");
  const m = await getManifest(key);
  if (!m || !m.complete) return new NextResponse("No encontrado", { status: 404 });

  const range = req.headers.get("range");
  let start = 0;
  let end = m.size - 1;
  let partial = false;
  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range);
    if (match) {
      partial = true;
      if (match[1] === "" && match[2] !== "") {
        start = Math.max(0, m.size - Number(match[2]));
      } else {
        start = Number(match[1] || 0);
        if (match[2] !== "") end = Math.min(Number(match[2]), m.size - 1);
      }
      if (start > end || start >= m.size) {
        return new NextResponse(null, { status: 416, headers: { "Content-Range": `bytes */${m.size}` } });
      }
    }
  }
  if (end - start + 1 > MAX_SLICE) {
    if (!partial && m.size > MAX_SLICE) partial = true;
    end = start + MAX_SLICE - 1;
  }

  const bytes = await readRange(m, start, end);
  const headers: Record<string, string> = {
    "Content-Type": m.contentType,
    "Content-Length": String(bytes.byteLength),
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=31536000, immutable",
  };
  if (partial) headers["Content-Range"] = `bytes ${start}-${end}/${m.size}`;
  return new NextResponse(bytes as unknown as BodyInit, { status: partial ? 206 : 200, headers });
}
