import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getContentItem, updateContentItem, userCanAccessClient } from "@/lib/db-turso";

// Dar el OK a una publicación (o pedir cambios). Solo una persona con
// sesión en Nexalya puede hacerlo: la clave de API con la que Claude sube
// contenido NO sirve aquí, así que nada de lo que prepare se publica sin
// que alguien del equipo lo apruebe.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  const { id } = await params;
  const item = await getContentItem(id);
  if (!item) return NextResponse.json({ error: "No encontrado." }, { status: 404 });
  if (!(await userCanAccessClient(item.clientId, user.id))) {
    return NextResponse.json({ error: "No tienes acceso a este cliente." }, { status: 403 });
  }
  if (item.status === "PUBLISHED") return NextResponse.json({ error: "Ya está publicada." }, { status: 409 });

  const body = (await req.json()) as { decision?: string; note?: string };
  if (body.decision === "APPROVED") {
    if (item.status === "SCHEDULED" && item.autoPublish === 1 && new Date(item.scheduledAt).getTime() < Date.now() - 60_000) {
      return NextResponse.json(
        { error: "La hora programada ya pasó. Cambia la fecha y vuelve a aprobarla." },
        { status: 400 }
      );
    }
    const updated = await updateContentItem(id, {
      approval: "APPROVED",
      approvedAt: new Date().toISOString(),
      approvalNote: `Aprobado por ${user.name}`,
    });
    return NextResponse.json(updated);
  }
  if (body.decision === "CHANGES") {
    const updated = await updateContentItem(id, {
      approval: "CHANGES",
      approvedAt: null,
      approvalNote: (body.note ?? "").slice(0, 1000) || "Pide cambios",
      pubState: null,
      pubData: null,
    });
    return NextResponse.json(updated);
  }
  return NextResponse.json({ error: "Decisión no válida." }, { status: 400 });
}
