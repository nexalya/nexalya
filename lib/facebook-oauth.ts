/**
 * Conexión de la PÁGINA de Facebook de un cliente, para que el Planificador
 * publique también allí (lib/fb-publish.ts).
 *
 * Flujo: botón «Conectar página de Facebook» en la ficha del cliente →
 * /api/facebook/oauth/start → pantalla de permisos de Facebook (se marcan
 * solo las páginas que se quieran) → /api/facebook/oauth/callback → la
 * lista de páginas se enseña en /clients/<id>/facebook y se elige UNA. Solo
 * se guarda el token de esa página (cifrado). El token de la persona que
 * conecta no se guarda: vive 15 minutos en una cookie cifrada, lo justo
 * para elegir la página.
 *
 * No toca el Centro de cuentas de Meta ni enlaza perfiles entre sí.
 *
 * Variables (app de Meta → Configuración → Básica):
 *   FACEBOOK_APP_ID, FACEBOOK_APP_SECRET
 *   FACEBOOK_LOGIN_CONFIG_ID  (opcional: si la app usa «Inicio de sesión con
 *                              Facebook para empresas», el ID de configuración)
 * En el producto de inicio de sesión hay que dar de alta como URI de
 * redireccionamiento exactamente: <URL del sitio>/api/facebook/oauth/callback
 *
 * FACEBOOK_MOCK=1 simula todo el flujo sin Facebook (sandbox local).
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import { decryptSecret, encryptSecret } from "@/lib/crypto";

const API_VERSION = "v21.0";
const GRAPH = `https://graph.facebook.com/${API_VERSION}`;
const SCOPES = ["pages_show_list", "pages_manage_posts", "pages_read_engagement", "business_management"];
const STATE_MINUTES = 30;
export const PICK_COOKIE = "nx_fb_pick";
export const PICK_MINUTES = 15;

const mock = () => process.env.FACEBOOK_MOCK === "1";

export function isFacebookConfigured(): boolean {
  return mock() || (!!process.env.FACEBOOK_APP_ID && !!process.env.FACEBOOK_APP_SECRET);
}

function secret(): string {
  const s = process.env.FACEBOOK_APP_SECRET || (mock() ? process.env.CRON_SECRET || "mock-secret" : "");
  if (!s) throw new Error("Falta FACEBOOK_APP_SECRET.");
  return s;
}

export function siteUrl(origin: string): string {
  return (process.env.APP_URL || origin).replace(/\/$/, "");
}

function redirectUri(origin: string): string {
  return `${siteUrl(origin)}/api/facebook/oauth/callback`;
}

// ---------- "state" firmado (cliente + caducidad) ----------

export function signState(clientId: string): string {
  const body = Buffer.from(JSON.stringify({ c: clientId, exp: Date.now() + STATE_MINUTES * 60000 })).toString("base64url");
  return `${body}.${createHmac("sha256", secret()).update(body).digest("base64url")}`;
}

export function readState(state: string): { clientId: string } | null {
  const [body, mac] = state.split(".");
  if (!body || !mac) return null;
  const a = Buffer.from(mac);
  const b = Buffer.from(createHmac("sha256", secret()).update(body).digest("base64url"));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as { c: string; exp: number };
    return p.exp > Date.now() ? { clientId: p.c } : null;
  } catch {
    return null;
  }
}

export function buildAuthorizeUrl(clientId: string, origin: string): string {
  const state = signState(clientId);
  if (mock()) return `${redirectUri(origin)}?code=mock&state=${encodeURIComponent(state)}`;
  const params = new URLSearchParams({
    client_id: process.env.FACEBOOK_APP_ID!,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    state,
  });
  if (process.env.FACEBOOK_LOGIN_CONFIG_ID) params.set("config_id", process.env.FACEBOOK_LOGIN_CONFIG_ID);
  else params.set("scope", SCOPES.join(","));
  return `https://www.facebook.com/${API_VERSION}/dialog/oauth?${params}`;
}

async function graphGet(path: string, params: Record<string, string>) {
  const res = await fetch(`${GRAPH}${path}?${new URLSearchParams(params)}`, { cache: "no-store" });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown> & { error?: { message?: string } };
  if (!res.ok || data.error) throw new Error(data.error?.message ?? `Facebook respondió ${res.status}.`);
  return data;
}

/** code → token de la persona de larga duración (60 días; solo se usa para elegir la página). */
export async function exchangeCode(code: string, origin: string): Promise<string> {
  if (mock()) return "mock-user-token";
  const short = await graphGet("/oauth/access_token", {
    client_id: process.env.FACEBOOK_APP_ID!,
    client_secret: secret(),
    redirect_uri: redirectUri(origin),
    code,
  });
  const long = await graphGet("/oauth/access_token", {
    grant_type: "fb_exchange_token",
    client_id: process.env.FACEBOOK_APP_ID!,
    client_secret: secret(),
    fb_exchange_token: String(short.access_token),
  });
  return String(long.access_token);
}

export interface FacebookPage {
  id: string;
  name: string;
  pictureUrl: string | null;
  /** token de la página (sin caducidad al venir de un token de larga duración) */
  token: string;
  canPublish: boolean;
}

type RawPage = { id: string; name: string; access_token?: string; tasks?: string[]; picture?: { data?: { url?: string } } };

const PAGE_FIELDS = "id,name,access_token,tasks,picture{url}";

function toPage(p: RawPage): FacebookPage | null {
  if (!p.access_token) return null;
  return {
    id: p.id,
    name: p.name,
    pictureUrl: p.picture?.data?.url ?? null,
    token: p.access_token,
    canPublish: !p.tasks || p.tasks.includes("CREATE_CONTENT") || p.tasks.includes("MANAGE"),
  };
}

/**
 * Páginas que la persona ha autorizado. Primero las que administra
 * directamente (/me/accounts); después las que cuelgan de un porfolio
 * empresarial (Business Suite), que no salen en /me/accounts y se piden a
 * través del porfolio (permiso business_management).
 */
export async function listPages(userToken: string): Promise<FacebookPage[]> {
  if (mock()) {
    return [
      { id: "mock_page_fiero", name: "Somos Fiero", pictureUrl: null, token: "mock-page-token", canPublish: true },
      { id: "mock_page_otra", name: "Otra página de prueba", pictureUrl: null, token: "mock-page-token-2", canPublish: true },
    ];
  }
  const found = new Map<string, FacebookPage>();
  const direct = (await graphGet("/me/accounts", { fields: PAGE_FIELDS, limit: "100", access_token: userToken })) as { data?: RawPage[] };
  for (const raw of direct.data ?? []) {
    const page = toPage(raw);
    if (page) found.set(page.id, page);
  }

  try {
    const biz = (await graphGet("/me/businesses", { fields: "id", limit: "50", access_token: userToken })) as { data?: { id: string }[] };
    for (const b of biz.data ?? []) {
      for (const edge of ["owned_pages", "client_pages"]) {
        let list: RawPage[] = [];
        try {
          list = ((await graphGet(`/${b.id}/${edge}`, { fields: "id,name,access_token,picture{url}", limit: "100", access_token: userToken })) as { data?: RawPage[] }).data ?? [];
        } catch {
          continue;
        }
        for (const raw of list) {
          if (found.has(raw.id)) continue;
          let withToken = raw;
          if (!raw.access_token) {
            try {
              withToken = { ...raw, ...((await graphGet(`/${raw.id}`, { fields: "access_token", access_token: userToken })) as { access_token?: string }) };
            } catch {
              continue;
            }
          }
          const page = toPage(withToken);
          if (page) found.set(page.id, page);
        }
      }
    }
  } catch {
    // sin permiso business_management o sin porfolios: solo las directas
  }
  return [...found.values()];
}

/** Permisos que Facebook concedió de verdad (para explicar una lista vacía). */
export async function grantedPermissions(userToken: string): Promise<string[]> {
  if (mock()) return ["pages_show_list", "pages_manage_posts", "pages_read_engagement", "business_management"];
  try {
    const data = (await graphGet("/me/permissions", { access_token: userToken })) as { data?: { permission: string; status: string }[] };
    return (data.data ?? []).filter((p) => p.status === "granted").map((p) => p.permission);
  } catch {
    return [];
  }
}

// ---------- cookie temporal para elegir la página ----------

export function packPickCookie(clientId: string, userToken: string): string {
  return encryptSecret(JSON.stringify({ c: clientId, t: userToken, exp: Date.now() + PICK_MINUTES * 60000 }))!;
}

export function readPickCookie(value: string | undefined, clientId: string): string | null {
  if (!value) return null;
  try {
    const p = JSON.parse(decryptSecret(value) ?? "") as { c: string; t: string; exp: number };
    return p.c === clientId && p.exp > Date.now() ? p.t : null;
  } catch {
    return null;
  }
}
