import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getClient, userCanAccessClient } from "@/lib/db-turso";
import { checkPublishingPermission } from "@/lib/ig-publish";

// ¿Puede Nexalya publicar en el Instagram de este cliente? Consulta de solo
// lectura del cupo de publicaciones (falla si el token no tiene el permiso
// instagram_business_content_publish).
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  const { id } = await params;
  if (!(await userCanAccessClient(id, user.id))) {
    return NextResponse.json({ error: "No tienes acceso a este cliente." }, { status: 403 });
  }
  const client = await getClient(id);
  if (!client?.accessToken || !client.igUserId) {
    return NextResponse.json({ ok: false, error: "Instagram no está conectado para este cliente." });
  }
  return NextResponse.json(await checkPublishingPermission(client.accessToken, client.igUserId));
}
