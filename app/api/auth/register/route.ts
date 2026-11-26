import { NextRequest, NextResponse } from "next/server";
import { MIN_PASSWORD_LENGTH, checkSignupCode, registerAccount, signupMode, startSession } from "@/lib/auth";
import { countRecentFailedLogins, recordLoginAttempt } from "@/lib/db-turso";

// Registro de una cuenta nueva de Nexalya: crea su espacio de trabajo
// propio y el primer usuario (dueño), inicia sesión y la pantalla manda al
// onboarding (/bienvenida).
const KINDS = new Set(["brand", "agency", "community"]);

export async function POST(req: NextRequest) {
  if (signupMode() === "closed") {
    return NextResponse.json({ error: "El registro no está abierto todavía." }, { status: 403 });
  }
  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const workspaceName = typeof body.workspaceName === "string" ? body.workspaceName.trim() : "";
  const kind = typeof body.kind === "string" && KINDS.has(body.kind) ? body.kind : null;

  // Freno a probar códigos de acceso a ciegas: 10 fallos en 15 min por IP.
  const ip = (req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for") || "").split(",")[0].trim();
  const codeKey = `signup:${ip}`;
  if (ip && (await countRecentFailedLogins(codeKey, 15)) >= 10) {
    return NextResponse.json({ error: "Demasiados intentos. Espera unos minutos." }, { status: 429 });
  }
  if (!checkSignupCode(typeof body.code === "string" ? body.code.trim() : undefined)) {
    if (ip) await recordLoginAttempt(codeKey, false);
    return NextResponse.json({ error: "El código de acceso no es correcto." }, { status: 403 });
  }
  if (!name || !email || !workspaceName) {
    return NextResponse.json({ error: "Rellena tu nombre, tu email y el nombre de tu marca o comunidad." }, { status: 400 });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "El email no parece válido." }, { status: 400 });
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return NextResponse.json(
      { error: `La contraseña tiene que tener al menos ${MIN_PASSWORD_LENGTH} caracteres.` },
      { status: 400 }
    );
  }
  if (body.acceptTerms !== true) {
    return NextResponse.json({ error: "Tienes que aceptar la política de privacidad." }, { status: 400 });
  }

  try {
    const user = await registerAccount({ name, email, password, workspaceName, kind });
    await startSession(user.id);
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    if (/UNIQUE constraint/i.test((err as Error).message || "")) {
      return NextResponse.json({ error: "Ya existe una cuenta con ese email. Inicia sesión." }, { status: 409 });
    }
    console.error("register", (err as Error).message);
    return NextResponse.json({ error: "No se pudo crear la cuenta. Inténtalo de nuevo." }, { status: 500 });
  }
}
