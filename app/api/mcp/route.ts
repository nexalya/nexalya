import { NextRequest, NextResponse } from "next/server";
import { getApiKeyUser } from "@/lib/api-token";
import {
  getContentItem,
  listClientsBasicForUser,
  listScheduleForClient,
  updateContentItem,
  userCanAccessClient,
  type PublicUser,
} from "@/lib/db-turso";
import { buildPlannerPatch, lockedReason } from "@/lib/planner-save";

// Conector MCP de Nexalya (transporte «Streamable HTTP», sin estado).
// Se usa desde Claude Code con una clave personal:
//   claude mcp add --transport http nexalya https://nexalya.es/api/mcp \
//     --header "Authorization: Bearer nx_…"
// Mismas reglas que la web: cada persona solo ve sus clientes y todo lo que
// se cambia por aquí vuelve a «Pendiente de aprobación». Aprobar y publicar
// al momento solo se puede desde la web.

export const dynamic = "force-dynamic";

const PROTOCOL = "2025-06-18";
const TZ = "Europe/Madrid";

const INSTRUCTIONS = `Nexalya es el planificador de Instagram del equipo.
- Las horas se dan y se leen siempre en hora de Madrid, formato «AAAA-MM-DD HH:MM».
- Todo lo que se crea o se cambia desde aquí queda «Pendiente de aprobación»: alguien del equipo tiene que pulsar «Aprobar» en la web (https://nexalya.es) para que salga.
- Para PROGRAMAR UNA PIEZA NUEVA con su vídeo o imágenes, usa el script planner-push.mjs del Mac (suele estar en una carpeta «kit-…-nexalya» del Escritorio; necesita Node y NEXALYA_URL y NEXALYA_API_KEY en el entorno, normalmente en ~/.zshrc), porque los archivos están en el ordenador. Si no lo encuentras, pide a la persona que te diga dónde está:
  node planner-push.mjs --cliente "Nombre" --formato REEL|POST|CARRUSEL|STORY --fecha "AAAA-MM-DD HH:MM" --texto copy.txt archivo(s)
- Con estas herramientas: ver clientes, ver lo programado, mover de hora y cambiar el texto.`;

type Json = Record<string, unknown>;

const TOOLS = [
  {
    name: "listar_clientes",
    description: "Lista los clientes de Nexalya a los que tienes acceso, con su @ de Instagram y si la publicación automática está conectada.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "ver_programacion",
    description: "Publicaciones de un cliente entre dos fechas (por defecto, de hoy a 14 días), con su id, hora de Madrid, formato, estado y aprobación.",
    inputSchema: {
      type: "object",
      properties: {
        cliente: { type: "string", description: "Nombre del cliente (como en listar_clientes)." },
        desde: { type: "string", description: "Fecha inicial AAAA-MM-DD (opcional)." },
        hasta: { type: "string", description: "Fecha final AAAA-MM-DD, incluida (opcional)." },
      },
      required: ["cliente"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "mover_publicacion",
    description: "Cambia el día y la hora de una publicación (hora de Madrid). No sirve para publicaciones ya publicadas.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Id de la publicación (de ver_programacion)." },
        fecha: { type: "string", description: "Nueva fecha y hora «AAAA-MM-DD HH:MM» en hora de Madrid." },
      },
      required: ["id", "fecha"],
      additionalProperties: false,
    },
  },
  {
    name: "cambiar_texto",
    description: "Sustituye el texto (copy) de una publicación. Si ya estaba aprobada, vuelve a «Pendiente de aprobación».",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Id de la publicación." },
        texto: { type: "string", description: "Texto completo nuevo, con hashtags." },
      },
      required: ["id", "texto"],
      additionalProperties: false,
    },
  },
];

// ---- fechas en hora de Madrid ----
function madridToIso(s: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?$/.exec(s.trim());
  if (!m) return null;
  const [y, mo, d, hh = "0", mm = "0"] = m.slice(1);
  const guess = Date.UTC(+y, +mo - 1, +d, +hh, +mm);
  const f = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  const p = Object.fromEntries(f.formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return new Date(guess - (asUtc - guess)).toISOString();
}

function isoToMadrid(iso: string): string {
  const f = new Intl.DateTimeFormat("sv-SE", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  return f.format(new Date(iso));
}

function todayMadrid(): string {
  return isoToMadrid(new Date().toISOString()).slice(0, 10);
}

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const ESTADOS: Record<string, string> = {
  DRAFT: "borrador", READY: "lista sin programar", SCHEDULED: "programada", PUBLISHED: "publicada", FAILED: "falló",
};
const APROBACION: Record<string, string> = { PENDING: "pendiente de aprobación", APPROVED: "aprobada", CHANGES: "cambios pedidos" };

// ---- herramientas ----
class ToolError extends Error {}

async function findClient(user: PublicUser, name: unknown) {
  const clients = await listClientsBasicForUser(user.id);
  const wanted = String(name ?? "").trim().toLowerCase();
  const c = clients.find((x) => x.name.toLowerCase() === wanted) ?? clients.find((x) => x.name.toLowerCase().includes(wanted));
  if (!wanted || !c) throw new ToolError(`No tienes ningún cliente llamado «${name}». Tus clientes: ${clients.map((x) => x.name).join(", ")}.`);
  return c;
}

async function editableItem(user: PublicUser, id: unknown) {
  const item = await getContentItem(String(id ?? ""));
  if (!item || !(await userCanAccessClient(item.clientId, user.id))) throw new ToolError("No encuentro esa publicación.");
  const locked = lockedReason(item);
  if (locked) throw new ToolError(locked);
  return item;
}

async function callTool(user: PublicUser, name: string, args: Json): Promise<string> {
  if (name === "listar_clientes") {
    const clients = await listClientsBasicForUser(user.id);
    if (!clients.length) return "No tienes acceso a ningún cliente.";
    return clients
      .map((c) => `- ${c.name} ${c.igHandle ? `(@${String(c.igHandle).replace(/^@/, "")})` : ""} · ${c.connected ? "publicación automática activa" : "Instagram sin conectar"}`)
      .join("\n");
  }

  if (name === "ver_programacion") {
    const c = await findClient(user, args.cliente);
    const desde = typeof args.desde === "string" && args.desde ? args.desde : todayMadrid();
    const hasta = typeof args.hasta === "string" && args.hasta ? args.hasta : addDays(desde, 14);
    const from = madridToIso(desde);
    const to = madridToIso(addDays(hasta, 1));
    if (!from || !to) throw new ToolError("Las fechas tienen que ser AAAA-MM-DD.");
    const items = await listScheduleForClient(c.id, from, to);
    if (!items.length) return `${c.name}: no hay nada entre ${desde} y ${hasta}.`;
    const lines = items.map((i) => {
      const parts = [
        isoToMadrid(i.scheduledAt),
        i.format ?? "",
        ESTADOS[i.status] ?? i.status,
        i.approval ? APROBACION[i.approval] ?? i.approval : "",
        i.status === "SCHEDULED" && i.autoPublish !== 1 ? "subir a mano" : "",
      ].filter(Boolean);
      const extra = i.status === "FAILED" && i.errorMessage ? `\n    error: ${i.errorMessage}` : "";
      const permalink = i.permalink;
      return `- ${parts.join(" · ")} — «${i.title}» (id ${i.id})${permalink ? `\n    ${permalink}` : ""}${extra}`;
    });
    return `${c.name}, del ${desde} al ${hasta} (hora de Madrid):\n${lines.join("\n")}`;
  }

  if (name === "mover_publicacion") {
    const item = await editableItem(user, args.id);
    const iso = madridToIso(String(args.fecha ?? ""));
    if (!iso) throw new ToolError("La fecha tiene que ser «AAAA-MM-DD HH:MM».");
    if (item.status === "SCHEDULED" && item.autoPublish === 1 && new Date(iso).getTime() < Date.now() - 60_000) {
      throw new ToolError("Esa hora ya ha pasado.");
    }
    await updateContentItem(item.id, { scheduledAt: iso });
    return `Movida «${item.title}» al ${isoToMadrid(iso)} (hora de Madrid).`;
  }

  if (name === "cambiar_texto") {
    const item = await editableItem(user, args.id);
    const texto = String(args.texto ?? "").trim();
    if (!texto) throw new ToolError("El texto está vacío.");
    const mode = item.status === "SCHEDULED" ? "schedule" : "draft";
    const built = await buildPlannerPatch(item.clientId, { caption: texto, mode, needsApproval: true }, item);
    if (!built.ok) throw new ToolError(built.error);
    const updated = await updateContentItem(item.id, built.data);
    return `Texto cambiado en «${updated.title}». Estado: ${updated.approval ? APROBACION[updated.approval] : ESTADOS[updated.status] ?? updated.status}.`;
  }

  throw new ToolError(`Herramienta desconocida: ${name}`);
}

// ---- JSON-RPC ----
function rpcResult(id: unknown, result: unknown) {
  return { jsonrpc: "2.0", id, result };
}
function rpcError(id: unknown, code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

async function handle(user: PublicUser, msg: Json): Promise<Json | null> {
  const id = msg.id;
  const method = String(msg.method ?? "");
  if (id === undefined || id === null) return null; // notificación: no lleva respuesta
  switch (method) {
    case "initialize": {
      const asked = (msg.params as Json | undefined)?.protocolVersion;
      return rpcResult(id, {
        protocolVersion: typeof asked === "string" ? asked : PROTOCOL,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "nexalya", version: "1.0.0" },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return rpcResult(id, {});
    case "tools/list":
      return rpcResult(id, { tools: TOOLS });
    case "tools/call": {
      const params = (msg.params as Json | undefined) ?? {};
      try {
        const text = await callTool(user, String(params.name ?? ""), (params.arguments as Json) ?? {});
        return rpcResult(id, { content: [{ type: "text", text }] });
      } catch (err) {
        const text = err instanceof ToolError ? err.message : "Error interno de Nexalya. Inténtalo de nuevo.";
        if (!(err instanceof ToolError)) console.error("[mcp]", err);
        return rpcResult(id, { content: [{ type: "text", text }], isError: true });
      }
    }
    default:
      return rpcError(id, -32601, `Método no soportado: ${method}`);
  }
}

export async function POST(req: NextRequest) {
  const user = await getApiKeyUser(req);
  if (!user) {
    return NextResponse.json(rpcError(null, -32001, "Falta una clave de API válida (Usuarios → Claves de API en Nexalya)."), {
      status: 401,
    });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(rpcError(null, -32700, "JSON no válido."), { status: 400 });
  }
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => handle(user, m as Json)))).filter(Boolean);
    return out.length ? NextResponse.json(out) : new NextResponse(null, { status: 202 });
  }
  const out = await handle(user, body as Json);
  return out ? NextResponse.json(out) : new NextResponse(null, { status: 202 });
}

// Sin estado: no hay canal de eventos ni sesiones que cerrar.
export async function GET() {
  return new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
}
export async function DELETE() {
  return new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
}
