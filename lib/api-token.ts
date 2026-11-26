import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getClient, userCanAccessClient, INTERNAL_WORKSPACE_ID } from "@/lib/db-turso";

/**
 * Clave de API del Planificador (variable PLANNER_API_TOKEN): la usa
 * Claude desde scripts/planner-push.mjs para subir lo exportado de Figma.
 *
 * Solo sirve para subir archivos y crear publicaciones, y todo lo que se
 * crea con ella entra SIEMPRE como "Pendiente de aprobación". No sirve
 * para aprobar, ni para "Publicar ahora", ni para nada más de la app: eso
 * exige sesión de una persona del equipo.
 */
export function isPlannerApiRequest(req: NextRequest): boolean {
  const expected = process.env.PLANNER_API_TOKEN;
  if (!expected || expected.length < 32) return false;
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Sesión de usuario con acceso al cliente, o clave de API del Planificador. */
export async function authorizeForClient(
  req: NextRequest,
  clientId: string
): Promise<{ ok: true; via: "user" | "api" } | { ok: false; status: number; error: string }> {
  if (isPlannerApiRequest(req)) {
    // El token del Planificador es una herramienta interna del equipo de
    // Innovapro: solo vale para clientes de su espacio de trabajo, nunca
    // para cuentas registradas por otros.
    const client = await getClient(clientId);
    if (!client || client.workspaceId !== INTERNAL_WORKSPACE_ID) {
      return { ok: false, status: 403, error: "Este cliente no es accesible con el token del Planificador." };
    }
    return { ok: true, via: "api" };
  }
  const user = await getCurrentUser();
  if (!user) return { ok: false, status: 401, error: "No autenticado." };
  if (!(await userCanAccessClient(clientId, user.id))) {
    return { ok: false, status: 403, error: "No tienes acceso a este cliente." };
  }
  return { ok: true, via: "user" };
}
