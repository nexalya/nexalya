import { NextRequest, NextResponse } from "next/server";
import { userCanAccessClient } from "@/lib/db-turso";
import { getCurrentUser } from "@/lib/auth";
import { buildAuthorizeUrl, isFacebookConfigured, siteUrl } from "@/lib/facebook-oauth";

// Empieza la conexión de la página de Facebook de un cliente (botón de la
// ficha del cliente; hace falta sesión en Nexalya).
export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  if (!isFacebookConfigured()) {
    return NextResponse.json({ error: "La conexión con Facebook todavía no está configurada (FACEBOOK_APP_ID / FACEBOOK_APP_SECRET)." }, { status: 503 });
  }
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(`${siteUrl(origin)}/login`);
  const clientId = req.nextUrl.searchParams.get("clientId");
  if (!clientId || !(await userCanAccessClient(clientId, user.id))) {
    return NextResponse.json({ error: "No tienes acceso a este cliente." }, { status: 403 });
  }
  return NextResponse.redirect(buildAuthorizeUrl(clientId, origin));
}
