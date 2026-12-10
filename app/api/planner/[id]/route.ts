import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getContentItem, updateContentItem, updateFacebookFields, userCanAccessClient } from "@/lib/db-turso";
import { buildPlannerPatch, lockedReason, type PlannerBody } from "@/lib/planner-save";

// Editar una publicación del Planificador (también una pieza del plan que
// se programa por primera vez) o solo moverla de día (arrastrar en el
// calendario: body = { scheduledAt, mode: "move" }).
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  const { id } = await params;
  const existing = await getContentItem(id);
  if (!existing) return NextResponse.json({ error: "No encontrado." }, { status: 404 });
  if (!(await userCanAccessClient(existing.clientId, user.id))) {
    return NextResponse.json({ error: "No tienes acceso a este cliente." }, { status: 403 });
  }
  const locked = lockedReason(existing);
  if (locked) return NextResponse.json({ error: locked }, { status: 409 });

  const body = (await req.json()) as Omit<PlannerBody, "mode"> & { mode?: PlannerBody["mode"] | "move" };

  if (body.mode === "move") {
    const when = new Date(body.scheduledAt ?? "");
    if (Number.isNaN(when.getTime())) return NextResponse.json({ error: "Fecha no válida." }, { status: 400 });
    if (existing.status === "SCHEDULED" && existing.autoPublish === 1 && when.getTime() < Date.now() - 60_000) {
      return NextResponse.json({ error: "No se puede mover una publicación automática a una hora pasada." }, { status: 400 });
    }
    const item = await updateContentItem(id, { scheduledAt: when.toISOString() });
    return NextResponse.json(item);
  }

  const built = await buildPlannerPatch(existing.clientId, body as PlannerBody, existing);
  if (!built.ok) return NextResponse.json({ error: built.error }, { status: 400 });
  const item = await updateContentItem(id, built.data);
  await updateFacebookFields(id, built.facebook);
  return NextResponse.json({ ...item, ...built.facebook });
}
