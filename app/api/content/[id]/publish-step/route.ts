import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getContentItem, userCanAccessClient } from "@/lib/db-turso";
import { runPublication } from "@/lib/ig-publish";

// "Publicar ahora" del Planificador: el navegador llama aquí una y otra vez
// (cada llamada avanza unos segundos: subir trozos, esperar a Instagram,
// publicar) hasta que queda publicada o falla. Si se cierra la pestaña a
// medias, la tarea programada la termina sola (la pieza ya está marcada
// como automática y con la hora de ahora).
export const dynamic = "force-dynamic";
export const maxDuration = 26;

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  const { id } = await params;
  const item = await getContentItem(id);
  if (!item) return NextResponse.json({ error: "No encontrado." }, { status: 404 });
  if (!(await userCanAccessClient(item.clientId, user.id))) {
    return NextResponse.json({ error: "No tienes acceso a este cliente." }, { status: 403 });
  }
  const result = await runPublication(id, 7000);
  return NextResponse.json(result);
}
