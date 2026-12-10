import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { setClientFacebookPage, userCanAccessClient } from "@/lib/db-turso";
import { listPages, PICK_COOKIE, readPickCookie } from "@/lib/facebook-oauth";

async function guard(id: string) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  if (!(await userCanAccessClient(id, user.id))) return NextResponse.json({ error: "No tienes acceso a este cliente." }, { status: 403 });
  return null;
}

// Guarda la página elegida (solo esa) con su token cifrado.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const denied = await guard(id);
  if (denied) return denied;
  const userToken = readPickCookie(req.cookies.get(PICK_COOKIE)?.value, id);
  if (!userToken) return NextResponse.json({ error: "La autorización de Facebook ha caducado. Vuelve a conectar." }, { status: 400 });
  const { pageId } = (await req.json()) as { pageId?: string };
  const page = (await listPages(userToken)).find((p) => p.id === pageId);
  if (!page) return NextResponse.json({ error: "Esa página no está entre las que autorizaste." }, { status: 400 });
  if (!page.canPublish) return NextResponse.json({ error: "Con tu usuario no se puede publicar en esa página." }, { status: 400 });
  await setClientFacebookPage(id, { id: page.id, name: page.name, token: page.token });
  const res = NextResponse.json({ ok: true, name: page.name });
  res.cookies.delete(PICK_COOKIE);
  return res;
}

// Desconecta la página (deja de publicarse en Facebook).
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const denied = await guard(id);
  if (denied) return denied;
  await setClientFacebookPage(id, null);
  return NextResponse.json({ ok: true });
}
