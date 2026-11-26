/**
 * Enlaces de informe para el cliente final: /informe/<token>.
 *
 * El token lleva el cliente y el mes, firmado (HMAC) para que nadie pueda
 * fabricar el de otro cliente ni cambiar el mes. Caduca a los 90 días; se
 * puede generar otro cuando haga falta. Firma con REPORT_LINK_SECRET o, si
 * no existe, con CRON_SECRET; sin ninguno de los dos, los informes no se
 * pueden compartir.
 */

import { createHmac, timingSafeEqual } from "node:crypto";

const VALID_DAYS = 90;

function secret(): string | null {
  return process.env.REPORT_LINK_SECRET || process.env.CRON_SECRET || null;
}

export function reportLinksEnabled(): boolean {
  return !!secret();
}

export type ReportPeriod = "current" | "previous";

export function createReportToken(clientId: string, period: ReportPeriod): string {
  const s = secret();
  if (!s) throw new Error("Falta REPORT_LINK_SECRET (o CRON_SECRET) para poder compartir informes.");
  // El mes queda fijado al crear el enlace (un "mes anterior" no cambia con el tiempo).
  const now = new Date();
  const ref = period === "previous" ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15)) : now;
  const month = `${ref.getUTCFullYear()}-${String(ref.getUTCMonth() + 1).padStart(2, "0")}`;
  const body = Buffer.from(JSON.stringify({ c: clientId, m: month, exp: Date.now() + VALID_DAYS * 86400000 })).toString("base64url");
  const mac = createHmac("sha256", s).update(`report:${body}`).digest("base64url");
  return `${body}.${mac}`;
}

export function readReportToken(token: string): { clientId: string; month: string } | null {
  const s = secret();
  if (!s) return null;
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const expected = createHmac("sha256", s).update(`report:${body}`).digest("base64url");
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as { c: string; m: string; exp: number };
    if (!/^\d{4}-\d{2}$/.test(p.m) || p.exp < Date.now()) return null;
    return { clientId: p.c, month: p.m };
  } catch {
    return null;
  }
}
