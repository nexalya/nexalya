import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import {
  getClient,
  getUserByApiKey,
  userCanAccessClient,
  INTERNAL_WORKSPACE_ID,
  type PublicUser,
} from "@/lib/db-turso";

/**
 * Dos tipos de clave para usar Nexalya sin la web:
 *
 * - PLANNER_API_TOKEN (variable de Netlify): la clave compartida que usa
 *   Claude desde scripts/planner-push.mjs. Solo clientes del espacio de
 *   Innovapro.
 * - Claves personales «nx_…» (Usuarios → Claves de API): cada persona crea
 *   la suya. Actúa como esa persona y solo llega a SUS clientes. Se puede
 *   borrar sin afectar a nadie más.
 *
 * Con cualquiera de las dos solo se suben archivos, se crean publicaciones y
 * se cambia la hora o el texto. Todo lo creado o cambiado así entra como
 * «Pendiente de aprobación». Aprobar y «Publicar ahora» exigen sesión.
 */

function bearer(req: NextRequest): string {
  return req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ?? "";
}

export function isPlannerApiRequest(req: NextRequest): boolean {
  const expected = process.env.PLANNER_API_TOKEN;
  if (!expected || expected.length < 32) return false;
  const a = Buffer.from(bearer(req));
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Usuario de una clave personal «nx_…», o null. */
export async function getApiKeyUser(req: NextRequest): Promise<PublicUser | null> {
  const key = bearer(req);
  if (!key.startsWith("nx_")) return null;
  return (await getUserByApiKey(key)) ?? null;
}

/** Sesión de usuario con acceso al cliente, o una clave de API. */
export async function authorizeForClient(
  req: NextRequest,
  clientId: string
): Promise<{ ok: true; via: "user" | "api" } | { ok: false; status: number; error: string }> {
  if (isPlannerApiRequest(req)) {
    // El token compartido es una herramienta interna del equipo de
    // Innovapro: solo vale para clientes de su espacio de trabajo.
    const client = await getClient(clientId);
    if (!client || client.workspaceId !== INTERNAL_WORKSPACE_ID) {
      return { ok: false, status: 403, error: "Este cliente no es accesible con el token del Planificador." };
    }
    return { ok: true, via: "api" };
  }
  const usesKey = bearer(req).startsWith("nx_");
  const keyUser = usesKey ? await getApiKeyUser(req) : null;
  if (usesKey && !keyUser) return { ok: false, status: 401, error: "Clave de API no válida o borrada." };
  const user = keyUser ?? (await getCurrentUser());
  if (!user) return { ok: false, status: 401, error: "No autenticado." };
  if (!(await userCanAccessClient(clientId, user.id))) {
    return { ok: false, status: 403, error: "No tienes acceso a este cliente." };
  }
  return { ok: true, via: keyUser ? "api" : "user" };
}
