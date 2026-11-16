import { NextRequest, NextResponse } from "next/server";
import { authorizeForClient } from "@/lib/api-token";
import { completeMedia, getManifest } from "@/lib/media-store";

// Paso 3: comprueba que han llegado todos los trozos.
export async function POST(req: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const m = await getManifest(key);
  if (!m) return NextResponse.json({ error: "Archivo no encontrado." }, { status: 404 });
  const auth = await authorizeForClient(req, m.clientId);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const result = await completeMedia(m);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true, key });
}
