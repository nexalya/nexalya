/**
 * Enlaces de aprobación para el cliente final: /aprobar/<token>.
 *
 * El token lleva solo el cliente y la caducidad, firmado (HMAC) igual que
 * los informes (lib/report-link.ts), así que nadie puede fabricar el de
 * otro cliente. Quien tiene el enlace ve las piezas de ESE cliente que
 * esperan su OK y puede aprobarlas o pedir cambios; nada más.
 * Caduca a los 30 días; se puede generar otro cuando haga falta.
 */

import { createHmac, timingSafeEqual } from "node:crypto";

export const APPROVAL_LINK_DAYS = 30;

function secret(): string | null {
  return process.env.REPORT_LINK_SECRET || process.env.CRON_SECRET || null;
}

export function approvalLinksEnabled(): boolean {
  return !!secret();
}

export function createApprovalToken(clientId: string): { token: string; expiresAt: string } {
  const s = secret();
  if (!s) throw new Error("Falta REPORT_LINK_SECRET (o CRON_SECRET) para poder compartir enlaces de aprobación.");
  const exp = Date.now() + APPROVAL_LINK_DAYS * 86400000;
  const body = Buffer.from(JSON.stringify({ c: clientId, exp })).toString("base64url");
  const mac = createHmac("sha256", s).update(`approve:${body}`).digest("base64url");
  return { token: `${body}.${mac}`, expiresAt: new Date(exp).toISOString() };
}

export function readApprovalToken(token: string): { clientId: string; expiresAt: string } | null {
  const s = secret();
  if (!s) return null;
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const expected = createHmac("sha256", s).update(`approve:${body}`).digest("base64url");
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as { c: string; exp: number };
    if (typeof p.c !== "string" || !p.c || typeof p.exp !== "number" || p.exp < Date.now()) return null;
    return { clientId: p.c, expiresAt: new Date(p.exp).toISOString() };
  } catch {
    return null;
  }
}
