import { NextRequest, NextResponse } from "next/server";
import { authorizeForClient } from "@/lib/api-token";
import { expectedChunkLength, getManifest, putChunk } from "@/lib/media-store";

// Paso 2: un trozo del archivo, en binario, en el cuerpo de la petición.
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ key: string; index: string }> }
) {
  const { key, index: indexStr } = await params;
  const m = await getManifest(key);
  if (!m) return NextResponse.json({ error: "Archivo no encontrado." }, { status: 404 });
  const auth = await authorizeForClient(req, m.clientId);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (m.complete) return NextResponse.json({ error: "Este archivo ya está completo." }, { status: 409 });
  const index = Number(indexStr);
  if (!Number.isInteger(index) || index < 0 || index >= m.chunks) {
    return NextResponse.json({ error: "Número de trozo no válido." }, { status: 400 });
  }
  const data = new Uint8Array(await req.arrayBuffer());
  if (data.byteLength !== expectedChunkLength(m, index)) {
    return NextResponse.json({ error: "El trozo no tiene el tamaño esperado." }, { status: 400 });
  }
  await putChunk(m, index, data);
  return NextResponse.json({ ok: true });
}
