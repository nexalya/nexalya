import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  createSession,
  createUser,
  createWorkspace,
  deleteWorkspace,
  deleteSession,
  getSessionUser,
  getUserByEmailWithHash,
  type PublicUser,
} from "@/lib/db-turso";

// Sesión guardada en la base de datos (no un JWT sin estado): así una
// contraseña cambiada o una sesión borrada surte efecto al instante, y no
// necesitamos Edge Middleware (node:sqlite no funciona ahí). Cada página o
// ruta protegida llama a requireUser() al principio.

export const SESSION_COOKIE = "nexalya_session";
const SESSION_DAYS = 30;

function sessionExpiry(): string {
  return new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

// ---- contraseñas ----
// scrypt (nativo de Node, sin dependencias nuevas). Formato guardado:
// "saltHex:hashHex".
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [saltHex, hashHex] = stored.split(":");
  if (!saltHex || !hashHex) return false;
  const salt = Buffer.from(saltHex, "hex");
  const expected = Buffer.from(hashHex, "hex");
  const actual = scryptSync(password, salt, expected.length);
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

// Genera una contraseña temporal legible (para compartir por chat al crear
// una cuenta nueva) — no confundir con un token de sesión.
export function generateTempPassword(): string {
  return randomBytes(9).toString("base64url");
}

// ---- cuentas ----

// Usuario nuevo dentro de un espacio de trabajo que ya existe (cuando el
// dueño invita a alguien de su equipo).
export async function registerUser(data: {
  name: string;
  email: string;
  password: string;
  workspaceId: string;
  workspaceRole?: "owner" | "member";
}): Promise<PublicUser> {
  return await createUser({
    name: data.name,
    email: data.email,
    passwordHash: hashPassword(data.password),
    workspaceId: data.workspaceId,
    workspaceRole: data.workspaceRole ?? "member",
  });
}

// ---- registro público (cuentas nuevas de Nexalya) ----
//
// Cerrado por defecto. SIGNUP_OPEN=true lo abre a cualquiera; si además (o
// en vez de eso) hay SIGNUP_CODE, hace falta ese código para registrarse:
// sirve para la beta con cuentas de confianza.

export const MIN_PASSWORD_LENGTH = 8;

export function signupMode(): "closed" | "code" | "open" {
  if (process.env.SIGNUP_CODE) return "code";
  if (process.env.SIGNUP_OPEN === "true") return "open";
  return "closed";
}

export function checkSignupCode(code: string | undefined): boolean {
  const mode = signupMode();
  if (mode === "open") return true;
  if (mode === "closed") return false;
  const expected = process.env.SIGNUP_CODE ?? "";
  const a = Buffer.from(code ?? "");
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Presupuesto mensual de IA de una cuenta nueva (en dólares). */
export function defaultAiBudgetUsd(): number {
  const v = Number(process.env.AI_DEFAULT_MONTHLY_BUDGET_USD);
  return Number.isFinite(v) && v > 0 ? v : 1.5;
}

/** Crea una cuenta nueva: su espacio de trabajo y su primer usuario (dueño). */
export async function registerAccount(data: {
  name: string;
  email: string;
  password: string;
  workspaceName: string;
  kind: string | null;
}): Promise<PublicUser> {
  const workspace = await createWorkspace({
    name: data.workspaceName,
    kind: data.kind,
    aiMonthlyBudgetUsd: defaultAiBudgetUsd(),
  });
  try {
    return await registerUser({
      name: data.name,
      email: data.email,
      password: data.password,
      workspaceId: workspace.id,
      workspaceRole: "owner",
    });
  } catch (err) {
    // Si el usuario no se pudo crear (email repetido), no dejar un espacio vacío.
    await deleteWorkspace(workspace.id);
    throw err;
  }
}

export async function verifyLogin(email: string, password: string): Promise<PublicUser | null> {
  const user = await getUserByEmailWithHash(email);
  if (!user) return null;
  if (!verifyPassword(password, user.passwordHash)) return null;
  const { passwordHash: _passwordHash, ...publicUser } = user;
  return publicUser;
}

// ---- sesiones (cookie HTTP-only) ----
// Solo se puede escribir la cookie desde un Route Handler o Server Action,
// así que startSession/endSession se llaman desde app/api/auth/*.

export async function startSession(userId: string) {
  const session = await createSession(userId, sessionExpiry());
  const store = await cookies();
  store.set(SESSION_COOKIE, session.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(session.expiresAt),
  });
}

export async function endSession() {
  const store = await cookies();
  const sessionId = store.get(SESSION_COOKIE)?.value;
  if (sessionId) await deleteSession(sessionId);
  store.delete(SESSION_COOKIE);
}

// Lee la sesión actual sin redirigir — para páginas que se comportan
// distinto si hay usuario o no (p.ej. el layout, o /login para no volver a
// pedir credenciales si ya hay sesión).
export async function getCurrentUser(): Promise<PublicUser | null> {
  const store = await cookies();
  const sessionId = store.get(SESSION_COOKIE)?.value;
  if (!sessionId) return null;
  return (await getSessionUser(sessionId)) ?? null;
}

// Para usar al principio de cualquier página o ruta protegida: si no hay
// sesión válida, manda a /login.
export async function requireUser(): Promise<PublicUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}
