import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { deleteApiKey } from "@/lib/db-turso";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  const { id } = await params;
  if (!(await deleteApiKey(id, user.id))) return NextResponse.json({ error: "No encontrada." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
