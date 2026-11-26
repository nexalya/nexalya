import { NextResponse } from "next/server";
import { countUsers, deleteUser, getUserById } from "@/lib/db-turso";
import { getCurrentUser } from "@/lib/auth";

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });

  const { id } = await params;
  if (id === user.id) {
    return NextResponse.json({ error: "No puedes eliminar tu propia cuenta." }, { status: 400 });
  }
  // Solo el dueño, y solo a gente de su mismo espacio de trabajo.
  if (user.workspaceRole !== "owner") {
    return NextResponse.json({ error: "Solo el responsable de la cuenta puede eliminar usuarios." }, { status: 403 });
  }
  const target = await getUserById(id);
  if (!target || target.workspaceId !== user.workspaceId) {
    return NextResponse.json({ error: "Usuario no encontrado." }, { status: 404 });
  }
  if (await countUsers(user.workspaceId) <= 1) {
    return NextResponse.json({ error: "No puede quedar la cuenta sin ningún usuario." }, { status: 400 });
  }

  await deleteUser(id);
  return NextResponse.json({ ok: true });
}
