import { NextRequest, NextResponse } from "next/server";
import { verifyLogin, startSession } from "@/lib/auth";
import { countRecentFailedLogins, recordLoginAttempt } from "@/lib/db-turso";

// Freno a la fuerza bruta: tras 8 fallos en 15 min para el mismo email
// desde la misma IP (o 30 fallos desde una IP) se bloquea temporalmente.
// El email va unido a la IP para que nadie pueda bloquear la cuenta de otro
// solo con saber su email.
const WINDOW_MIN = 15;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const email = typeof body.email === "string" ? body.email : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!email || !password) {
    return NextResponse.json({ error: "Introduce email y contraseña." }, { status: 400 });
  }

  const ip = (req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for") || "").split(",")[0].trim();
  const emailKey = `email:${email.trim().toLowerCase()}|${ip}`;
  const ipKey = ip ? `ip:${ip}` : null;
  const [emailFails, ipFails] = await Promise.all([
    countRecentFailedLogins(emailKey, WINDOW_MIN),
    ipKey ? countRecentFailedLogins(ipKey, WINDOW_MIN) : Promise.resolve(0),
  ]);
  if (emailFails >= 8 || ipFails >= 30) {
    return NextResponse.json(
      { error: "Demasiados intentos fallidos. Espera unos minutos antes de volver a probar." },
      { status: 429 }
    );
  }

  const user = await verifyLogin(email, password);
  await recordLoginAttempt(emailKey, !!user);
  if (ipKey) await recordLoginAttempt(ipKey, !!user);
  if (!user) {
    return NextResponse.json({ error: "Email o contraseña incorrectos." }, { status: 401 });
  }

  await startSession(user.id);
  return NextResponse.json({ ok: true, user });
}
