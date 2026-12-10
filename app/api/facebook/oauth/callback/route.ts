import { NextRequest, NextResponse } from "next/server";
import { userCanAccessClient } from "@/lib/db-turso";
import { getCurrentUser } from "@/lib/auth";
import { exchangeCode, packPickCookie, PICK_COOKIE, PICK_MINUTES, readState, siteUrl } from "@/lib/facebook-oauth";

/**
 * Vuelta desde Facebook tras dar permiso. No guarda nada en el cliente
 * todavía: deja el token de la persona 15 minutos en una cookie cifrada y
 * manda a /clients/<id>/facebook para elegir UNA página.
 */
export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const base = siteUrl(origin);
  const params = req.nextUrl.searchParams;
  const state = readState(params.get("state") ?? "");
  if (!state) return NextResponse.redirect(`${base}/dashboard`);
  const back = (motivo: string) => NextResponse.redirect(`${base}/clients/${state.clientId}?facebook=error&motivo=${encodeURIComponent(motivo)}`);

  const user = await getCurrentUser();
  if (!user || !(await userCanAccessClient(state.clientId, user.id))) return NextResponse.redirect(`${base}/login`);
  if (params.get("error")) return back("cancelado");
  const code = params.get("code");
  if (!code) return back("sin-codigo");

  try {
    const userToken = await exchangeCode(code, origin);
    const res = NextResponse.redirect(`${base}/clients/${state.clientId}/facebook`);
    res.cookies.set(PICK_COOKIE, packPickCookie(state.clientId, userToken), {
      httpOnly: true,
      secure: base.startsWith("https://"),
      sameSite: "lax",
      path: "/",
      maxAge: PICK_MINUTES * 60,
    });
    return res;
  } catch (err) {
    console.error("facebook oauth callback", (err as Error).message);
    return back("facebook");
  }
}
