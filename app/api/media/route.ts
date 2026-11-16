import { NextRequest, NextResponse } from "next/server";
import { authorizeForClient } from "@/lib/api-token";
import { createMedia, MAX_IMAGE_BYTES, MAX_VIDEO_BYTES } from "@/lib/media-store";

// Paso 1 de la subida de un archivo del Planificador: reserva una clave y
// devuelve cuántos trozos hay que mandar (ver lib/media-store.ts).
const IMAGE_TYPES = ["image/jpeg"];
const VIDEO_TYPES = ["video/mp4", "video/quicktime"];

export async function POST(req: NextRequest) {
  const body = (await req.json()) as { clientId?: string; name?: string; contentType?: string; size?: number };
  if (!body.clientId || !body.name || !body.contentType || !body.size) {
    return NextResponse.json({ error: "Faltan datos del archivo." }, { status: 400 });
  }
  const auth = await authorizeForClient(req, body.clientId);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const isImage = IMAGE_TYPES.includes(body.contentType);
  const isVideo = VIDEO_TYPES.includes(body.contentType);
  if (!isImage && !isVideo) {
    return NextResponse.json(
      { error: "Instagram solo acepta imágenes JPG y vídeos MP4 o MOV." },
      { status: 400 }
    );
  }
  if (isImage && body.size > MAX_IMAGE_BYTES) {
    return NextResponse.json({ error: "La imagen pesa más de 8 MB (límite de Instagram)." }, { status: 400 });
  }
  if (isVideo && body.size > MAX_VIDEO_BYTES) {
    return NextResponse.json({ error: "El vídeo pesa más de 300 MB (límite de Instagram)." }, { status: 400 });
  }
  const m = await createMedia({
    clientId: body.clientId,
    name: body.name,
    contentType: body.contentType,
    size: body.size,
  });
  return NextResponse.json({ key: m.key, chunkSize: m.chunkSize, chunks: m.chunks });
}
