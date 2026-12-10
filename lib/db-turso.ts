import { createClient as createLibsqlClient, type Client as LibsqlClient } from "@libsql/client";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { decryptSecret, encryptSecret } from "@/lib/crypto";

// Versión "archivo B" de lib/db.ts: misma capa de acceso a datos, misma
// forma de cada función exportada, pero hablando con Turso (libSQL remoto)
// en vez de con node:sqlite en un archivo local. Se mantiene en paralelo a
// lib/db.ts sin tocarlo — nada de la app importa este archivo todavía. El
// día que esté probado contra la base de datos real de Turso, se cambian
// los imports de "@/lib/db" a "@/lib/db-turso" (y se añade `await` donde
// falte, ya que aquí todo es async) en los ~28 archivos que lo usan.
//
// Variables de entorno necesarias (ver README / .env.local):
//   TURSO_DATABASE_URL   — ej. libsql://nexalya-tuusuario.turso.io
//   TURSO_AUTH_TOKEN     — token de la base de datos (Turso dashboard → Create Token)

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;

let client: LibsqlClient | null = null;

function getDb(): LibsqlClient {
  if (!url) {
    throw new Error(
      "Falta TURSO_DATABASE_URL. Añádela a .env.local (desarrollo) o a las variables de entorno de Netlify (producción)."
    );
  }
  if (!client) {
    client = createLibsqlClient({ url, authToken });
  }
  return client;
}

type SqlArg = string | number | null;

async function run(sql: string, args: SqlArg[] = []) {
  return getDb().execute({ sql, args });
}

// Las filas que devuelve el driver de Turso no son objetos "planos": cada
// columna se define con Object.defineProperty, lo que basta para que
// Next.js rechace pasarlas de un Server Component a un Client Component
// ("Only plain objects can be passed..."). Al hacer spread creamos un
// objeto literal normal con esas mismas columnas, así que cualquier
// función de este archivo puede devolver sus resultados directamente a
// un componente cliente sin volver a tropezar con esto.
async function all<T>(sql: string, args: SqlArg[] = []): Promise<T[]> {
  const rs = await getDb().execute({ sql, args });
  return rs.rows.map((row) => ({ ...row })) as unknown as T[];
}

async function get<T>(sql: string, args: SqlArg[] = []): Promise<T | undefined> {
  const rs = await getDb().execute({ sql, args });
  const row = rs.rows[0];
  return row ? ({ ...row } as unknown as T) : undefined;
}

// ---------- Esquema (se inicializa una sola vez por instancia caliente) ----------

let initPromise: Promise<void> | null = null;

function ensureInit(): Promise<void> {
  if (!initPromise) initPromise = initSchema();
  return initPromise;
}

async function ensureColumn(table: string, columnDef: string) {
  const columnName = columnDef.trim().split(/\s+/)[0];
  const info = await all<{ name: string }>(`PRAGMA table_info(${table})`);
  const exists = info.some((c) => c.name === columnName);
  if (!exists) {
    try {
      await run(`ALTER TABLE ${table} ADD COLUMN ${columnDef};`);
    } catch (err) {
      // Igual que en lib/db.ts: dos invocaciones "frías" a la vez pueden
      // intentar añadir la misma columna nueva; la segunda falla con
      // "duplicate column" y no es un error real, la columna ya está.
      if (!/duplicate column name/i.test((err as Error).message)) throw err;
    }
  }
}

async function initSchema() {
  const c = getDb();

  await c.executeMultiple(`
    CREATE TABLE IF NOT EXISTS clients (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      sector TEXT,
      igHandle TEXT,
      fbPageId TEXT,
      accessToken TEXT,
      notes TEXT,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS content_items (
      id TEXT PRIMARY KEY,
      clientId TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      caption TEXT NOT NULL,
      mediaUrl TEXT NOT NULL,
      mediaType TEXT NOT NULL DEFAULT 'IMAGE',
      platform TEXT NOT NULL DEFAULT 'INSTAGRAM',
      scheduledAt TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'DRAFT',
      publishedAt TEXT,
      errorMessage TEXT,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS plan_batches (
      id TEXT PRIMARY KEY,
      clientId TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      periodDays INTEGER NOT NULL,
      trendsSummary TEXT,
      model TEXT,
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS plan_items (
      id TEXT PRIMARY KEY,
      clientId TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      planBatchId TEXT REFERENCES plan_batches(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      day TEXT,
      format TEXT,
      family TEXT,
      topic TEXT,
      objective TEXT,
      kpi TEXT,
      keyword TEXT,
      notes TEXT,
      status TEXT NOT NULL DEFAULT 'IDEA',
      contentItemId TEXT REFERENCES content_items(id) ON DELETE SET NULL,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS idea_bank (
      id TEXT PRIMARY KEY,
      clientId TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      planBatchId TEXT REFERENCES plan_batches(id) ON DELETE SET NULL,
      priority TEXT DEFAULT 'MEDIA',
      family TEXT,
      idea TEXT NOT NULL,
      hook TEXT,
      execution TEXT,
      resources TEXT,
      duration TEXT,
      objective TEXT,
      whenToUse TEXT,
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS follower_snapshots (
      id TEXT PRIMARY KEY,
      clientId TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      followers INTEGER NOT NULL,
      notes TEXT,
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      passwordHash TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      createdAt TEXT NOT NULL,
      expiresAt TEXT NOT NULL
    );

    -- Publicaciones REALES de Instagram (posts, reels, carruseles e
    -- historias), importadas solas por la sincronización automática
    -- (lib/instagram-sync.ts). Es la fuente de verdad de las métricas, al
    -- estilo Metricool: no depende de que alguien vincule nada a mano.
    -- contentItemId la relaciona, si se encuentra, con la pieza del
    -- calendario que corresponde.
    CREATE TABLE IF NOT EXISTS ig_media (
      id TEXT PRIMARY KEY,
      clientId TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      mediaType TEXT,
      productType TEXT,
      caption TEXT,
      permalink TEXT,
      thumbnailUrl TEXT,
      timestamp TEXT NOT NULL,
      reach INTEGER,
      views INTEGER,
      likes INTEGER,
      comments INTEGER,
      saves INTEGER,
      shares INTEGER,
      interactions INTEGER,
      follows INTEGER,
      profileVisits INTEGER,
      replies INTEGER,
      navigation INTEGER,
      metricsUpdatedAt TEXT,
      contentItemId TEXT REFERENCES content_items(id) ON DELETE SET NULL,
      linkLocked INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    -- Clientes que cada usuario ha ocultado de SU vista (lista, menú,
    -- dashboard). Es por usuario: ocultar no afecta a los compañeros ni
    -- borra ni pausa nada del cliente.
    CREATE TABLE IF NOT EXISTS client_hidden (
      userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      clientId TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      createdAt TEXT NOT NULL,
      PRIMARY KEY (userId, clientId)
    );

    -- Espacios de trabajo: cada cuenta que se registra tiene el suyo, con
    -- sus usuarios y sus clientes. Nadie ve nada de otro espacio. El de
    -- Innovapro (isInternal = 1) agrupa los datos de antes de existir esto.
    CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      kind TEXT,
      plan TEXT NOT NULL DEFAULT 'beta',
      aiMonthlyBudgetUsd REAL,
      isInternal INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    -- Gasto de IA por espacio de trabajo (para el límite mensual).
    CREATE TABLE IF NOT EXISTS ai_usage (
      id TEXT PRIMARY KEY,
      workspaceId TEXT NOT NULL,
      clientId TEXT,
      kind TEXT NOT NULL,
      costUsd REAL NOT NULL,
      createdAt TEXT NOT NULL
    );

    -- Tareas de IA en segundo plano (planes y análisis de marca tardan
    -- minutos y Netlify corta las peticiones normales a los 60 s): la
    -- pantalla consulta su estado. kind: plan | analysis. input: JSON.
    CREATE TABLE IF NOT EXISTS ai_jobs (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      workspaceId TEXT NOT NULL,
      clientId TEXT REFERENCES clients(id) ON DELETE CASCADE,
      userId TEXT,
      input TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING',
      periodDays INTEGER,
      startDate TEXT,
      error TEXT,
      result TEXT,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    -- Intentos de inicio de sesión, para frenar ataques de fuerza bruta.
    CREATE TABLE IF NOT EXISTS login_attempts (
      id TEXT PRIMARY KEY,
      attemptKey TEXT NOT NULL,
      success INTEGER NOT NULL,
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS client_shares (
      id TEXT PRIMARY KEY,
      clientId TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      createdAt TEXT NOT NULL,
      UNIQUE(clientId, userId)
    );

    -- Claves de API personales (Claude Code / conector MCP). Se guarda solo
    -- el hash SHA-256; la clave entera se enseña una única vez al crearla.
    CREATE TABLE IF NOT EXISTS api_keys (
      id TEXT PRIMARY KEY,
      userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      prefix TEXT NOT NULL,
      keyHash TEXT NOT NULL UNIQUE,
      createdAt TEXT NOT NULL,
      lastUsedAt TEXT
    );
  `);

  // ---- migraciones ligeras: mismas columnas que en lib/db.ts ----
  await ensureColumn("clients", "planPeriodDays INTEGER DEFAULT 30");
  await ensureColumn("clients", "brandBrief TEXT");
  await ensureColumn("clients", "lastPlanGeneratedAt TEXT");

  await ensureColumn("content_items", "reach INTEGER");
  await ensureColumn("content_items", "likes INTEGER");
  await ensureColumn("content_items", "comments INTEGER");
  await ensureColumn("content_items", "saves INTEGER");
  await ensureColumn("content_items", "shares INTEGER");
  await ensureColumn("content_items", "profileVisits INTEGER");
  await ensureColumn("content_items", "followersGained INTEGER");
  await ensureColumn("content_items", "metricsUpdatedAt TEXT");
  await ensureColumn("content_items", "remoteId TEXT");
  await ensureColumn("content_items", "productionNotes TEXT");
  await ensureColumn("clients", "ownerId TEXT");
  await ensureColumn("clients", "website TEXT");
  await ensureColumn("clients", "targetAudience TEXT");
  await ensureColumn("clients", "competitors TEXT");
  await ensureColumn("clients", "avoidTopics TEXT");
  await ensureColumn("clients", "toneOfVoice TEXT");
  await ensureColumn("clients", "visualIdentity TEXT");
  await ensureColumn("clients", "contentPillars TEXT");
  await ensureColumn("clients", "igUserId TEXT");
  await ensureColumn("clients", "lastSyncAt TEXT");
  await ensureColumn("clients", "lastSyncError TEXT");
  await ensureColumn("clients", "tokenRefreshedAt TEXT");
  await ensureColumn("clients", "igProfilePictureUrl TEXT");

  // ---- Planificador (publicación programada en Instagram) ----
  // format: REEL | POST | CARRUSEL | STORY (si es NULL se deduce de
  //   productionNotes/mediaType como hasta ahora, ver getFormatKey).
  // media: JSON con los archivos reales subidos (ver lib/media-store.ts).
  // autoPublish: 1 = la tarea programada lo publicará sola a su hora. Las
  //   piezas que ya existían quedan a 0, así que nada se publica solo sin
  //   haberlo programado desde el Planificador.
  // pubState/pubData: en qué paso va la subida a Instagram (contenedores,
  //   bytes subidos...), para poder repartirla entre varias ejecuciones.
  await ensureColumn("content_items", "format TEXT");
  await ensureColumn("content_items", "media TEXT");
  await ensureColumn("content_items", "autoPublish INTEGER DEFAULT 0");
  await ensureColumn("content_items", "shareToFeed INTEGER DEFAULT 1");
  // aiLabel: etiqueta «Info de IA» de Instagram. NULL = automático (los
  //   reels sí, el resto no); 1 = siempre; 0 = nunca.
  await ensureColumn("content_items", "aiLabel INTEGER");
  await ensureColumn("content_items", "pubState TEXT");
  await ensureColumn("content_items", "pubData TEXT");
  await ensureColumn("content_items", "pubAttempts INTEGER DEFAULT 0");
  await ensureColumn("content_items", "pubLockedUntil TEXT");
  await ensureColumn("content_items", "permalink TEXT");
  // Aprobación: lo que prepara el equipo (o Claude) espera el OK del
  // responsable antes de poder publicarse. NULL = no requiere aprobación.
  // PENDING = en Figma esperando el OK · APPROVED · CHANGES = pidió cambios.
  await ensureColumn("content_items", "approval TEXT");
  await ensureColumn("content_items", "approvalNote TEXT");
  await ensureColumn("content_items", "approvedAt TEXT");
  await ensureColumn("content_items", "figmaUrl TEXT");

  // ---- Página de Facebook (lib/fb-publish.ts) ----
  // clients.fbPageId ya existía; se añaden el nombre y el token de la
  // página (cifrado como el de Instagram). Se conecta con
  // /api/facebook/oauth/start y se elige UNA página concreta.
  await ensureColumn("clients", "fbPageName TEXT");
  await ensureColumn("clients", "fbPageToken TEXT");
  // fbPublish: NULL = sí si el cliente tiene página conectada · 1 = sí · 0 = no.
  // fbCaption: texto propio para Facebook (NULL = el mismo de Instagram).
  // fbState: NULL (aún no) · WORKING (publicándose en Facebook tras salir en
  //   Instagram) · PUBLISHED · FAILED. fbData = en qué paso va.
  await ensureColumn("content_items", "fbPublish INTEGER");
  await ensureColumn("content_items", "fbCaption TEXT");
  await ensureColumn("content_items", "fbState TEXT");
  await ensureColumn("content_items", "fbData TEXT");
  await ensureColumn("content_items", "fbRemoteId TEXT");
  await ensureColumn("content_items", "fbPermalink TEXT");
  await ensureColumn("content_items", "fbError TEXT");
  await ensureColumn("content_items", "fbAttempts INTEGER DEFAULT 0");

  // ---- Espacios de trabajo y onboarding ----
  await ensureColumn("users", "workspaceId TEXT");
  await ensureColumn("users", "workspaceRole TEXT");
  await ensureColumn("clients", "workspaceId TEXT");
  // Respuestas del onboarding que más afinan el plan: capacidad real de
  // producción y medios disponibles (un plan con 4 reels a la semana no
  // sirve a quien no graba vídeo).
  await ensureColumn("clients", "city TEXT");
  await ensureColumn("clients", "goal TEXT");
  await ensureColumn("clients", "weeklyCapacity TEXT");
  await ensureColumn("clients", "canRecordVideo INTEGER");
  await ensureColumn("clients", "onCamera TEXT");
  await ensureColumn("clients", "hasOwnPhotos INTEGER");

  // Migración: todo lo que no tiene espacio de trabajo pasa al interno de
  // Innovapro. Al principio son los datos de antes de existir esto; después
  // solo puede ser algo creado por la versión anterior de la app (que solo
  // usa el equipo de Innovapro) o por un script interno, porque el código
  // nuevo siempre asigna espacio. Por eso se repite en cada arranque:
  // nunca queda un cliente o usuario huérfano. Las cuentas antiguas pasan
  // como responsables (antes cualquiera podía gestionar usuarios).
  const ts = new Date().toISOString();
  await c.execute({
    sql: `INSERT OR IGNORE INTO workspaces (id, name, kind, plan, aiMonthlyBudgetUsd, isInternal, createdAt, updatedAt)
          VALUES (?, 'Innovapro', 'agency', 'internal', NULL, 1, ?, ?)`,
    args: [INTERNAL_WORKSPACE_ID, ts, ts],
  });
  // El rol se decide dentro de la propia sentencia (no según quién creó el
  // espacio): si dos arranques a la vez hacen esto, el equipo sigue siendo
  // responsable. Solo pasa a "member" quien llega cuando ya hay dueño.
  await c.execute({
    sql: `UPDATE users SET workspaceId = ?1, workspaceRole = COALESCE(workspaceRole,
            CASE WHEN EXISTS (SELECT 1 FROM users u WHERE u.workspaceId = ?1 AND u.workspaceRole = 'owner') THEN 'member' ELSE 'owner' END)
          WHERE workspaceId IS NULL`,
    args: [INTERNAL_WORKSPACE_ID],
  });
  await c.execute({ sql: `UPDATE clients SET workspaceId = ? WHERE workspaceId IS NULL`, args: [INTERNAL_WORKSPACE_ID] });
}

export const INTERNAL_WORKSPACE_ID = "ws_innovapro";

// ---------- Tipos (idénticos a lib/db.ts) ----------

export interface Client {
  id: string;
  name: string;
  sector: string | null;
  igHandle: string | null;
  fbPageId: string | null;
  accessToken: string | null;
  notes: string | null;
  planPeriodDays: number;
  brandBrief: string | null;
  lastPlanGeneratedAt: string | null;
  ownerId: string | null;
  website: string | null;
  targetAudience: string | null;
  competitors: string | null;
  avoidTopics: string | null;
  toneOfVoice: string | null;
  visualIdentity: string | null;
  contentPillars: string | null;
  igUserId: string | null;
  lastSyncAt: string | null;
  lastSyncError: string | null;
  tokenRefreshedAt: string | null;
  igProfilePictureUrl: string | null;
  workspaceId: string | null;
  city: string | null;
  goal: string | null;
  weeklyCapacity: string | null;
  canRecordVideo: number | null;
  onCamera: string | null;
  hasOwnPhotos: number | null;
  /** Página de Facebook conectada (el token se lee aparte, ver getClientFacebookPage). */
  fbPageName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContentItem {
  id: string;
  clientId: string;
  title: string;
  caption: string;
  mediaUrl: string;
  mediaType: string;
  platform: string;
  scheduledAt: string;
  status: string;
  publishedAt: string | null;
  errorMessage: string | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  saves: number | null;
  shares: number | null;
  profileVisits: number | null;
  followersGained: number | null;
  metricsUpdatedAt: string | null;
  remoteId: string | null;
  productionNotes: string | null;
  format: string | null;
  media: string | null;
  autoPublish: number | null;
  shareToFeed: number | null;
  aiLabel: number | null;
  pubState: string | null;
  pubData: string | null;
  pubAttempts: number | null;
  pubLockedUntil: string | null;
  permalink: string | null;
  approval: string | null;
  approvalNote: string | null;
  approvedAt: string | null;
  figmaUrl: string | null;
  fbPublish?: number | null;
  fbCaption?: string | null;
  fbState?: string | null;
  fbData?: string | null;
  fbRemoteId?: string | null;
  fbPermalink?: string | null;
  fbError?: string | null;
  fbAttempts?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContentItemWithClient extends ContentItem {
  client: Client;
}

export interface PlanBatch {
  id: string;
  clientId: string;
  periodDays: number;
  trendsSummary: string | null;
  model: string | null;
  createdAt: string;
}

export interface PlanItem {
  id: string;
  clientId: string;
  planBatchId: string | null;
  date: string;
  day: string | null;
  format: string | null;
  family: string | null;
  topic: string | null;
  objective: string | null;
  kpi: string | null;
  keyword: string | null;
  notes: string | null;
  status: string;
  contentItemId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IdeaBankItem {
  id: string;
  clientId: string;
  planBatchId: string | null;
  priority: string;
  family: string | null;
  idea: string;
  hook: string | null;
  execution: string | null;
  resources: string | null;
  duration: string | null;
  objective: string | null;
  whenToUse: string | null;
  createdAt: string;
}

export interface FollowerSnapshot {
  id: string;
  clientId: string;
  date: string;
  followers: number;
  notes: string | null;
  createdAt: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  workspaceId: string | null;
  workspaceRole: string | null; // owner | member
  createdAt: string;
  updatedAt: string;
}

export interface Workspace {
  id: string;
  name: string;
  kind: string | null; // brand | agency | community
  plan: string;
  aiMonthlyBudgetUsd: number | null; // NULL = sin límite de Nexalya
  isInternal: number;
  createdAt: string;
  updatedAt: string;
}

export type PublicUser = Omit<User, "passwordHash">;

export interface Session {
  id: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
}

function now() {
  return new Date().toISOString();
}

// ---------- Clients ----------

// Un usuario ve los clientes de SU espacio de trabajo que son de todo el
// equipo (ownerId NULL), suyos o compartidos con él. Usa 3 veces el userId.
const ACCESSIBLE_CLIENTS_SQL = `(c.workspaceId = (SELECT u.workspaceId FROM users u WHERE u.id = ?) AND (c.ownerId IS NULL OR c.ownerId = ? OR c.id IN (SELECT clientId FROM client_shares WHERE userId = ?)))`;

// Los tokens de Instagram se guardan cifrados (lib/crypto.ts) y se
// descifran al leer, así que el resto de la app los ve como siempre.
function hydrateClient<T extends { accessToken: string | null } | undefined>(row: T): T {
  if (!row) return row;
  // El token de la página de Facebook no viaja en el cliente (las rutas
  // de /api/clients lo devolverían al navegador): solo se lee con
  // getClientFacebookPage, al publicar.
  const { fbPageToken: _fbPageToken, ...rest } = row as typeof row & { fbPageToken?: string | null };
  return { ...rest, accessToken: decryptSecret(row.accessToken) } as T;
}
// Clientes que el usuario NO ha ocultado de su vista (ver client_hidden).
const NOT_HIDDEN_SQL = `c.id NOT IN (SELECT clientId FROM client_hidden WHERE userId = ?)`;

// Por defecto no devuelve los clientes que el usuario ha ocultado;
// { includeHidden: true } los incluye marcados con hidden = 1.
export async function listClients(
  userId: string,
  opts?: { includeHidden?: boolean }
): Promise<(Client & { contentCount: number; hidden: number })[]> {
  await ensureInit();
  const rows = await all<Client & { contentCount: number; hidden: number }>(
    `SELECT c.*, (SELECT COUNT(*) FROM content_items ci WHERE ci.clientId = c.id) as contentCount,
       (SELECT COUNT(*) FROM client_hidden h WHERE h.clientId = c.id AND h.userId = ?) as hidden
     FROM clients c WHERE ${ACCESSIBLE_CLIENTS_SQL} ${opts?.includeHidden ? "" : `AND ${NOT_HIDDEN_SQL}`}
     ORDER BY c.createdAt DESC`,
    opts?.includeHidden ? [userId, userId, userId, userId] : [userId, userId, userId, userId, userId]
  );
  return rows.map(hydrateClient);
}

export async function setClientHidden(clientId: string, userId: string, hidden: boolean) {
  await ensureInit();
  if (hidden) {
    await run(`INSERT OR IGNORE INTO client_hidden (userId, clientId, createdAt) VALUES (?, ?, ?)`, [userId, clientId, now()]);
  } else {
    await run(`DELETE FROM client_hidden WHERE userId = ? AND clientId = ?`, [userId, clientId]);
  }
}

export async function isClientHidden(clientId: string, userId: string): Promise<boolean> {
  await ensureInit();
  return !!(await get(`SELECT 1 FROM client_hidden WHERE userId = ? AND clientId = ?`, [userId, clientId]));
}

export async function getClient(id: string): Promise<Client | undefined> {
  await ensureInit();
  return hydrateClient(await get<Client>(`SELECT * FROM clients WHERE id = ?`, [id]));
}

export async function userCanAccessClient(clientId: string, userId: string): Promise<boolean> {
  await ensureInit();
  const client = await getClient(clientId);
  if (!client) return false;
  const user = await get<{ workspaceId: string | null }>(`SELECT workspaceId FROM users WHERE id = ?`, [userId]);
  // Nunca se cruza de un espacio de trabajo a otro.
  if (!user?.workspaceId || client.workspaceId !== user.workspaceId) return false;
  if (client.ownerId === null || client.ownerId === userId) return true;
  const row = await get(`SELECT 1 FROM client_shares WHERE clientId = ? AND userId = ?`, [clientId, userId]);
  return !!row;
}

export async function createClient(data: {
  name: string;
  sector?: string | null;
  igHandle?: string | null;
  fbPageId?: string | null;
  notes?: string | null;
  brandBrief?: string | null;
  planPeriodDays?: number;
  ownerId?: string | null;
  website?: string | null;
  targetAudience?: string | null;
  competitors?: string | null;
  avoidTopics?: string | null;
  toneOfVoice?: string | null;
  visualIdentity?: string | null;
  contentPillars?: string | null;
  igUserId?: string | null;
  workspaceId: string;
}): Promise<Client> {
  await ensureInit();
  const id = randomUUID();
  const ts = now();
  await run(
    `INSERT INTO clients (id, name, sector, igHandle, fbPageId, accessToken, notes, planPeriodDays, brandBrief, lastPlanGeneratedAt, ownerId, website, targetAudience, competitors, avoidTopics, toneOfVoice, visualIdentity, contentPillars, igUserId, workspaceId, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      data.name,
      data.sector ?? null,
      data.igHandle ?? null,
      data.fbPageId ?? null,
      data.notes ?? null,
      data.planPeriodDays ?? 30,
      data.brandBrief ?? null,
      data.ownerId ?? null,
      data.website ?? null,
      data.targetAudience ?? null,
      data.competitors ?? null,
      data.avoidTopics ?? null,
      data.toneOfVoice ?? null,
      data.visualIdentity ?? null,
      data.contentPillars ?? null,
      data.igUserId ?? null,
      data.workspaceId,
      ts,
      ts,
    ]
  );
  return (await getClient(id))!;
}

export async function updateClient(
  id: string,
  data: Partial<Omit<Client, "id" | "createdAt" | "updatedAt">>
): Promise<Client> {
  await ensureInit();
  const current = await getClient(id);
  if (!current) throw new Error("Cliente no encontrado.");
  const merged = { ...current, ...data, workspaceId: current.workspaceId, updatedAt: now() };
  await run(
    `UPDATE clients SET name = ?, sector = ?, igHandle = ?, fbPageId = ?, accessToken = ?, notes = ?,
      planPeriodDays = ?, brandBrief = ?, lastPlanGeneratedAt = ?, ownerId = ?, website = ?,
      targetAudience = ?, competitors = ?, avoidTopics = ?, toneOfVoice = ?, visualIdentity = ?,
      contentPillars = ?, igUserId = ?, city = ?, goal = ?, weeklyCapacity = ?, canRecordVideo = ?,
      onCamera = ?, hasOwnPhotos = ?, updatedAt = ?
     WHERE id = ?`,
    [
      merged.name,
      merged.sector,
      merged.igHandle,
      merged.fbPageId,
      encryptSecret(merged.accessToken),
      merged.notes,
      merged.planPeriodDays,
      merged.brandBrief,
      merged.lastPlanGeneratedAt,
      merged.ownerId,
      merged.website,
      merged.targetAudience,
      merged.competitors,
      merged.avoidTopics,
      merged.toneOfVoice,
      merged.visualIdentity,
      merged.contentPillars,
      merged.igUserId,
      merged.city ?? null,
      merged.goal ?? null,
      merged.weeklyCapacity ?? null,
      merged.canRecordVideo ?? null,
      merged.onCamera ?? null,
      merged.hasOwnPhotos ?? null,
      merged.updatedAt,
      id,
    ]
  );
  return (await getClient(id))!;
}

export async function deleteClient(id: string) {
  await ensureInit();
  await run(`DELETE FROM clients WHERE id = ?`, [id]);
}

// ---------- Compartir clientes entre cuentas ----------

export async function shareClientWithUser(clientId: string, userId: string) {
  await ensureInit();
  await run(`INSERT OR IGNORE INTO client_shares (id, clientId, userId, createdAt) VALUES (?, ?, ?, ?)`, [
    randomUUID(),
    clientId,
    userId,
    now(),
  ]);
}

export async function unshareClientFromUser(clientId: string, userId: string) {
  await ensureInit();
  await run(`DELETE FROM client_shares WHERE clientId = ? AND userId = ?`, [clientId, userId]);
}

export async function listClientShares(clientId: string): Promise<PublicUser[]> {
  await ensureInit();
  const rows = await all<User>(
    `SELECT u.* FROM client_shares cs JOIN users u ON u.id = cs.userId
     WHERE cs.clientId = ? ORDER BY u.name ASC`,
    [clientId]
  );
  return rows.map(({ passwordHash: _passwordHash, ...rest }) => rest);
}

// ---------- Content items ----------

export async function listContentItems(filter?: {
  clientId?: string;
  fromDaysAgo?: number;
  userId?: string;
}): Promise<ContentItemWithClient[]> {
  await ensureInit();
  let query = `SELECT ci.*, c.id as c_id, c.name as c_name, c.sector as c_sector, c.igHandle as c_igHandle,
                      c.fbPageId as c_fbPageId, c.accessToken as c_accessToken, c.notes as c_notes,
                      c.planPeriodDays as c_planPeriodDays, c.brandBrief as c_brandBrief,
                      c.lastPlanGeneratedAt as c_lastPlanGeneratedAt, c.ownerId as c_ownerId,
                      c.website as c_website, c.targetAudience as c_targetAudience,
                      c.competitors as c_competitors, c.avoidTopics as c_avoidTopics,
                      c.toneOfVoice as c_toneOfVoice, c.visualIdentity as c_visualIdentity,
                      c.contentPillars as c_contentPillars, c.igUserId as c_igUserId,
                      c.lastSyncAt as c_lastSyncAt, c.lastSyncError as c_lastSyncError,
                      c.tokenRefreshedAt as c_tokenRefreshedAt, c.igProfilePictureUrl as c_igProfilePictureUrl,
                      c.workspaceId as c_workspaceId, c.city as c_city, c.goal as c_goal,
                      c.weeklyCapacity as c_weeklyCapacity, c.canRecordVideo as c_canRecordVideo,
                      c.onCamera as c_onCamera, c.hasOwnPhotos as c_hasOwnPhotos,
                      c.createdAt as c_createdAt, c.updatedAt as c_updatedAt
               FROM content_items ci JOIN clients c ON c.id = ci.clientId WHERE 1=1`;
  const params: SqlArg[] = [];

  if (filter?.clientId) {
    query += ` AND ci.clientId = ?`;
    params.push(filter.clientId);
  }
  if (filter?.fromDaysAgo !== undefined) {
    const from = new Date();
    from.setDate(from.getDate() - filter.fromDaysAgo);
    query += ` AND ci.scheduledAt >= ?`;
    params.push(from.toISOString());
  }
  if (filter?.userId) {
    query += ` AND ${ACCESSIBLE_CLIENTS_SQL} AND ${NOT_HIDDEN_SQL}`;
    params.push(filter.userId, filter.userId, filter.userId, filter.userId);
  }
  query += ` ORDER BY ci.scheduledAt ASC`;

  const rows = await all<Record<string, unknown>>(query, params);
  return rows.map((r) => ({
    id: r.id as string,
    clientId: r.clientId as string,
    title: r.title as string,
    caption: r.caption as string,
    mediaUrl: r.mediaUrl as string,
    mediaType: r.mediaType as string,
    platform: r.platform as string,
    scheduledAt: r.scheduledAt as string,
    status: r.status as string,
    publishedAt: r.publishedAt as string | null,
    errorMessage: r.errorMessage as string | null,
    reach: r.reach as number | null,
    likes: r.likes as number | null,
    comments: r.comments as number | null,
    saves: r.saves as number | null,
    shares: r.shares as number | null,
    profileVisits: r.profileVisits as number | null,
    followersGained: r.followersGained as number | null,
    metricsUpdatedAt: r.metricsUpdatedAt as string | null,
    remoteId: r.remoteId as string | null,
    productionNotes: r.productionNotes as string | null,
    format: (r.format as string | null) ?? null,
    media: (r.media as string | null) ?? null,
    autoPublish: (r.autoPublish as number | null) ?? 0,
    shareToFeed: (r.shareToFeed as number | null) ?? 1,
    aiLabel: (r.aiLabel as number | null) ?? null,
    pubState: (r.pubState as string | null) ?? null,
    pubData: (r.pubData as string | null) ?? null,
    pubAttempts: (r.pubAttempts as number | null) ?? 0,
    pubLockedUntil: (r.pubLockedUntil as string | null) ?? null,
    permalink: (r.permalink as string | null) ?? null,
    approval: (r.approval as string | null) ?? null,
    approvalNote: (r.approvalNote as string | null) ?? null,
    approvedAt: (r.approvedAt as string | null) ?? null,
    figmaUrl: (r.figmaUrl as string | null) ?? null,
    fbPublish: (r.fbPublish as number | null) ?? null,
    fbCaption: (r.fbCaption as string | null) ?? null,
    fbState: (r.fbState as string | null) ?? null,
    fbData: (r.fbData as string | null) ?? null,
    fbRemoteId: (r.fbRemoteId as string | null) ?? null,
    fbPermalink: (r.fbPermalink as string | null) ?? null,
    fbError: (r.fbError as string | null) ?? null,
    fbAttempts: (r.fbAttempts as number | null) ?? 0,
    createdAt: r.createdAt as string,
    updatedAt: r.updatedAt as string,
    client: {
      id: r.c_id as string,
      name: r.c_name as string,
      sector: r.c_sector as string | null,
      igHandle: r.c_igHandle as string | null,
      fbPageId: r.c_fbPageId as string | null,
      accessToken: decryptSecret(r.c_accessToken as string | null),
      notes: r.c_notes as string | null,
      planPeriodDays: r.c_planPeriodDays as number,
      brandBrief: r.c_brandBrief as string | null,
      lastPlanGeneratedAt: r.c_lastPlanGeneratedAt as string | null,
      ownerId: r.c_ownerId as string | null,
      website: r.c_website as string | null,
      targetAudience: r.c_targetAudience as string | null,
      competitors: r.c_competitors as string | null,
      avoidTopics: r.c_avoidTopics as string | null,
      toneOfVoice: r.c_toneOfVoice as string | null,
      visualIdentity: r.c_visualIdentity as string | null,
      contentPillars: r.c_contentPillars as string | null,
      igUserId: r.c_igUserId as string | null,
      lastSyncAt: r.c_lastSyncAt as string | null,
      lastSyncError: r.c_lastSyncError as string | null,
      tokenRefreshedAt: r.c_tokenRefreshedAt as string | null,
      igProfilePictureUrl: r.c_igProfilePictureUrl as string | null,
      workspaceId: r.c_workspaceId as string | null,
      city: r.c_city as string | null,
      goal: r.c_goal as string | null,
      weeklyCapacity: r.c_weeklyCapacity as string | null,
      canRecordVideo: r.c_canRecordVideo as number | null,
      onCamera: r.c_onCamera as string | null,
      hasOwnPhotos: r.c_hasOwnPhotos as number | null,
      createdAt: r.c_createdAt as string,
      updatedAt: r.c_updatedAt as string,
    },
  }));
}

export async function getContentItem(id: string): Promise<ContentItemWithClient | undefined> {
  await ensureInit();
  const items = await listContentItems();
  return items.find((i) => i.id === id);
}

export async function createContentItem(data: {
  clientId: string;
  title: string;
  caption: string;
  mediaUrl: string;
  mediaType?: string;
  platform?: string;
  scheduledAt: string;
  status?: string;
  productionNotes?: string | null;
  format?: string | null;
  media?: string | null;
  autoPublish?: number;
  shareToFeed?: number;
  aiLabel?: number | null;
  approval?: string | null;
  figmaUrl?: string | null;
}): Promise<ContentItem> {
  await ensureInit();
  const id = randomUUID();
  const ts = now();
  await run(
    `INSERT INTO content_items
      (id, clientId, title, caption, mediaUrl, mediaType, platform, scheduledAt, status, publishedAt, errorMessage, productionNotes,
       format, media, autoPublish, shareToFeed, aiLabel, approval, figmaUrl, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      data.clientId,
      data.title,
      data.caption,
      data.mediaUrl,
      data.mediaType ?? "IMAGE",
      data.platform ?? "INSTAGRAM",
      new Date(data.scheduledAt).toISOString(),
      data.status ?? "SCHEDULED",
      data.productionNotes ?? null,
      data.format ?? null,
      data.media ?? null,
      data.autoPublish ?? 0,
      data.shareToFeed ?? 1,
      data.aiLabel ?? null,
      data.approval ?? null,
      data.figmaUrl ?? null,
      ts,
      ts,
    ]
  );
  return (await get<ContentItem>(`SELECT * FROM content_items WHERE id = ?`, [id]))!;
}

export async function updateContentItem(id: string, data: Partial<ContentItem>): Promise<ContentItem> {
  await ensureInit();
  const current = await get<ContentItem>(`SELECT * FROM content_items WHERE id = ?`, [id]);
  if (!current) throw new Error("Contenido no encontrado.");
  const merged = { ...current, ...data, updatedAt: now() };
  await run(
    `UPDATE content_items SET title = ?, caption = ?, mediaUrl = ?, mediaType = ?, platform = ?,
      scheduledAt = ?, status = ?, publishedAt = ?, errorMessage = ?,
      reach = ?, likes = ?, comments = ?, saves = ?, shares = ?, profileVisits = ?, followersGained = ?, metricsUpdatedAt = ?,
      remoteId = ?, productionNotes = ?,
      format = ?, media = ?, autoPublish = ?, shareToFeed = ?, aiLabel = ?, pubState = ?, pubData = ?, pubAttempts = ?,
      pubLockedUntil = ?, permalink = ?, approval = ?, approvalNote = ?, approvedAt = ?, figmaUrl = ?, updatedAt = ?
     WHERE id = ?`,
    [
      merged.title,
      merged.caption,
      merged.mediaUrl,
      merged.mediaType,
      merged.platform,
      merged.scheduledAt,
      merged.status,
      merged.publishedAt,
      merged.errorMessage,
      merged.reach,
      merged.likes,
      merged.comments,
      merged.saves,
      merged.shares,
      merged.profileVisits,
      merged.followersGained,
      merged.metricsUpdatedAt,
      merged.remoteId,
      merged.productionNotes,
      merged.format ?? null,
      merged.media ?? null,
      merged.autoPublish ?? 0,
      merged.shareToFeed ?? 1,
      merged.aiLabel ?? null,
      merged.pubState ?? null,
      merged.pubData ?? null,
      merged.pubAttempts ?? 0,
      merged.pubLockedUntil ?? null,
      merged.permalink ?? null,
      merged.approval ?? null,
      merged.approvalNote ?? null,
      merged.approvedAt ?? null,
      merged.figmaUrl ?? null,
      merged.updatedAt,
      id,
    ]
  );
  return (await get<ContentItem>(`SELECT * FROM content_items WHERE id = ?`, [id]))!;
}

export async function deleteContentItem(id: string) {
  await ensureInit();
  await run(`DELETE FROM content_items WHERE id = ?`, [id]);
}

export async function countClients(userId: string): Promise<number> {
  await ensureInit();
  const row = await get<{ n: number }>(
    `SELECT COUNT(*) as n FROM clients c WHERE ${ACCESSIBLE_CLIENTS_SQL} AND ${NOT_HIDDEN_SQL}`,
    [userId, userId, userId, userId]
  );
  return row?.n ?? 0;
}

export async function countContentByStatus(userId: string): Promise<Record<string, number>> {
  await ensureInit();
  const rows = await all<{ status: string; n: number }>(
    `SELECT ci.status as status, COUNT(*) as n FROM content_items ci
     JOIN clients c ON c.id = ci.clientId
     WHERE ${ACCESSIBLE_CLIENTS_SQL} AND ${NOT_HIDDEN_SQL}
     GROUP BY ci.status`,
    [userId, userId, userId, userId]
  );
  const result: Record<string, number> = {};
  for (const r of rows) result[r.status] = r.n;
  return result;
}

// ---------- Plan de contenido IA ----------

export async function createPlanBatch(data: {
  clientId: string;
  periodDays: number;
  trendsSummary?: string | null;
  model?: string | null;
}): Promise<PlanBatch> {
  await ensureInit();
  const id = randomUUID();
  const ts = now();
  await run(`INSERT INTO plan_batches (id, clientId, periodDays, trendsSummary, model, createdAt) VALUES (?, ?, ?, ?, ?, ?)`, [
    id,
    data.clientId,
    data.periodDays,
    data.trendsSummary ?? null,
    data.model ?? null,
    ts,
  ]);
  return (await get<PlanBatch>(`SELECT * FROM plan_batches WHERE id = ?`, [id]))!;
}

export async function getLatestPlanBatch(clientId: string): Promise<PlanBatch | undefined> {
  await ensureInit();
  return get<PlanBatch>(`SELECT * FROM plan_batches WHERE clientId = ? ORDER BY createdAt DESC LIMIT 1`, [clientId]);
}

export async function createPlanItem(data: {
  clientId: string;
  planBatchId: string;
  date: string;
  day?: string | null;
  format?: string | null;
  family?: string | null;
  topic?: string | null;
  objective?: string | null;
  kpi?: string | null;
  keyword?: string | null;
  notes?: string | null;
  status?: string;
}): Promise<PlanItem> {
  await ensureInit();
  const id = randomUUID();
  const ts = now();
  await run(
    `INSERT INTO plan_items (id, clientId, planBatchId, date, day, format, family, topic, objective, kpi, keyword, notes, status, contentItemId, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
    [
      id,
      data.clientId,
      data.planBatchId,
      data.date,
      data.day ?? null,
      data.format ?? null,
      data.family ?? null,
      data.topic ?? null,
      data.objective ?? null,
      data.kpi ?? null,
      data.keyword ?? null,
      data.notes ?? null,
      data.status ?? "IDEA",
      ts,
      ts,
    ]
  );
  return (await get<PlanItem>(`SELECT * FROM plan_items WHERE id = ?`, [id]))!;
}

export async function listPlanItems(clientId: string): Promise<PlanItem[]> {
  await ensureInit();
  return all<PlanItem>(`SELECT * FROM plan_items WHERE clientId = ? ORDER BY date ASC`, [clientId]);
}

export async function updatePlanItem(id: string, data: Partial<PlanItem>): Promise<PlanItem> {
  await ensureInit();
  const current = await get<PlanItem>(`SELECT * FROM plan_items WHERE id = ?`, [id]);
  if (!current) throw new Error("Elemento de plan no encontrado.");
  const merged = { ...current, ...data, updatedAt: now() };
  await run(
    `UPDATE plan_items SET date = ?, day = ?, format = ?, family = ?, topic = ?, objective = ?, kpi = ?, keyword = ?,
      notes = ?, status = ?, contentItemId = ?, updatedAt = ? WHERE id = ?`,
    [
      merged.date,
      merged.day,
      merged.format,
      merged.family,
      merged.topic,
      merged.objective,
      merged.kpi,
      merged.keyword,
      merged.notes,
      merged.status,
      merged.contentItemId,
      merged.updatedAt,
      id,
    ]
  );
  return (await get<PlanItem>(`SELECT * FROM plan_items WHERE id = ?`, [id]))!;
}

export async function deleteIdeaPlanItemsForClient(clientId: string) {
  await ensureInit();
  await run(`DELETE FROM plan_items WHERE clientId = ? AND status = 'IDEA'`, [clientId]);
}

// ---------- Banco de ideas ----------

export async function createIdeaBankItem(data: {
  clientId: string;
  planBatchId?: string | null;
  priority?: string;
  family?: string | null;
  idea: string;
  hook?: string | null;
  execution?: string | null;
  resources?: string | null;
  duration?: string | null;
  objective?: string | null;
  whenToUse?: string | null;
}): Promise<IdeaBankItem> {
  await ensureInit();
  const id = randomUUID();
  const ts = now();
  await run(
    `INSERT INTO idea_bank (id, clientId, planBatchId, priority, family, idea, hook, execution, resources, duration, objective, whenToUse, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      data.clientId,
      data.planBatchId ?? null,
      data.priority ?? "MEDIA",
      data.family ?? null,
      data.idea,
      data.hook ?? null,
      data.execution ?? null,
      data.resources ?? null,
      data.duration ?? null,
      data.objective ?? null,
      data.whenToUse ?? null,
      ts,
    ]
  );
  return (await get<IdeaBankItem>(`SELECT * FROM idea_bank WHERE id = ?`, [id]))!;
}

export async function listIdeaBank(clientId: string): Promise<IdeaBankItem[]> {
  await ensureInit();
  return all<IdeaBankItem>(`SELECT * FROM idea_bank WHERE clientId = ? ORDER BY createdAt DESC`, [clientId]);
}

export async function deleteIdeaBankItem(id: string) {
  await ensureInit();
  await run(`DELETE FROM idea_bank WHERE id = ?`, [id]);
}

// ---------- Seguidores ----------

export async function createFollowerSnapshot(data: {
  clientId: string;
  date: string;
  followers: number;
  notes?: string | null;
}): Promise<FollowerSnapshot> {
  await ensureInit();
  const id = randomUUID();
  const ts = now();
  await run(`INSERT INTO follower_snapshots (id, clientId, date, followers, notes, createdAt) VALUES (?, ?, ?, ?, ?, ?)`, [
    id,
    data.clientId,
    data.date,
    data.followers,
    data.notes ?? null,
    ts,
  ]);
  return (await get<FollowerSnapshot>(`SELECT * FROM follower_snapshots WHERE id = ?`, [id]))!;
}

export async function listFollowerSnapshots(clientId: string): Promise<FollowerSnapshot[]> {
  await ensureInit();
  return all<FollowerSnapshot>(`SELECT * FROM follower_snapshots WHERE clientId = ? ORDER BY date ASC`, [clientId]);
}

// ---------- Usuarios y sesiones ----------

function toPublicUser(u: User): PublicUser {
  const { passwordHash: _passwordHash, ...rest } = u;
  return rest;
}

export async function createUser(data: {
  name: string;
  email: string;
  passwordHash: string;
  workspaceId: string;
  workspaceRole: "owner" | "member";
}): Promise<PublicUser> {
  await ensureInit();
  const id = randomUUID();
  const ts = now();
  await run(
    `INSERT INTO users (id, name, email, passwordHash, workspaceId, workspaceRole, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, data.name, data.email.trim().toLowerCase(), data.passwordHash, data.workspaceId, data.workspaceRole, ts, ts]
  );
  return toPublicUser((await get<User>(`SELECT * FROM users WHERE id = ?`, [id]))!);
}

export async function getUserByEmailWithHash(email: string): Promise<User | undefined> {
  await ensureInit();
  return get<User>(`SELECT * FROM users WHERE email = ?`, [email.trim().toLowerCase()]);
}

export async function getUserById(id: string): Promise<PublicUser | undefined> {
  await ensureInit();
  const u = await get<User>(`SELECT * FROM users WHERE id = ?`, [id]);
  return u ? toPublicUser(u) : undefined;
}

// Solo los usuarios del mismo espacio de trabajo.
export async function listUsers(workspaceId: string | null): Promise<PublicUser[]> {
  await ensureInit();
  if (!workspaceId) return [];
  const rows = await all<User>(`SELECT * FROM users WHERE workspaceId = ? ORDER BY createdAt ASC`, [workspaceId]);
  return rows.map(toPublicUser);
}

export async function countUsers(workspaceId?: string | null): Promise<number> {
  await ensureInit();
  const row = workspaceId
    ? await get<{ n: number }>(`SELECT COUNT(*) as n FROM users WHERE workspaceId = ?`, [workspaceId])
    : await get<{ n: number }>(`SELECT COUNT(*) as n FROM users`);
  return row?.n ?? 0;
}

export async function updateUserPassword(id: string, passwordHash: string) {
  await ensureInit();
  await run(`UPDATE users SET passwordHash = ?, updatedAt = ? WHERE id = ?`, [passwordHash, now(), id]);
}

export async function deleteUser(id: string) {
  await ensureInit();
  await run(`DELETE FROM users WHERE id = ?`, [id]);
}

export async function createSession(userId: string, expiresAt: string): Promise<Session> {
  await ensureInit();
  const id = randomUUID();
  const ts = now();
  await run(`INSERT INTO sessions (id, userId, createdAt, expiresAt) VALUES (?, ?, ?, ?)`, [id, userId, ts, expiresAt]);
  return (await get<Session>(`SELECT * FROM sessions WHERE id = ?`, [id]))!;
}

export async function getSessionUser(sessionId: string): Promise<PublicUser | undefined> {
  await ensureInit();
  const row = await get<User>(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.userId
     WHERE s.id = ? AND s.expiresAt > ?`,
    [sessionId, now()]
  );
  return row ? toPublicUser(row) : undefined;
}

export async function deleteSession(sessionId: string) {
  await ensureInit();
  await run(`DELETE FROM sessions WHERE id = ?`, [sessionId]);
}

export async function resetAll() {
  await ensureInit();
  await getDb().executeMultiple(
    `DELETE FROM client_hidden; DELETE FROM ig_media; DELETE FROM idea_bank; DELETE FROM plan_items; DELETE FROM plan_batches; DELETE FROM follower_snapshots; DELETE FROM content_items; DELETE FROM clients;`
  );
}

// ---------- Publicaciones reales de Instagram (sincronización automática) ----------

export interface IgMedia {
  id: string;
  clientId: string;
  mediaType: string | null;
  productType: string | null;
  caption: string | null;
  permalink: string | null;
  thumbnailUrl: string | null;
  timestamp: string;
  reach: number | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  saves: number | null;
  shares: number | null;
  interactions: number | null;
  follows: number | null;
  profileVisits: number | null;
  replies: number | null;
  navigation: number | null;
  metricsUpdatedAt: string | null;
  contentItemId: string | null;
  // 1 si alguien eligió/quitó la pieza vinculada a mano: la sincronización
  // automática ya no vuelve a tocar ese vínculo.
  linkLocked: number;
  createdAt: string;
  updatedAt: string;
}

export type IgMediaMetrics = Pick<
  IgMedia,
  "reach" | "views" | "likes" | "comments" | "saves" | "shares" | "interactions" | "follows" | "profileVisits" | "replies" | "navigation"
>;

export interface IgMediaWithItem extends IgMedia {
  contentItemTitle: string | null;
  // Línea editorial y tema de la pieza del plan IA vinculada, si la hay:
  // permite a la analítica ver qué líneas editoriales funcionan.
  family: string | null;
  topic: string | null;
}

export async function listIgMedia(clientId: string): Promise<IgMediaWithItem[]> {
  await ensureInit();
  return all<IgMediaWithItem>(
    `SELECT m.*, ci.title as contentItemTitle,
       (SELECT pi.family FROM plan_items pi WHERE pi.contentItemId = m.contentItemId LIMIT 1) as family,
       (SELECT pi.topic FROM plan_items pi WHERE pi.contentItemId = m.contentItemId LIMIT 1) as topic
     FROM ig_media m
     LEFT JOIN content_items ci ON ci.id = m.contentItemId
     WHERE m.clientId = ? ORDER BY m.timestamp DESC`,
    [clientId]
  );
}

export async function getIgMedia(id: string): Promise<IgMedia | undefined> {
  await ensureInit();
  return get<IgMedia>(`SELECT * FROM ig_media WHERE id = ?`, [id]);
}

// Inserta la publicación si es nueva o refresca sus datos básicos (el
// caption o la miniatura pueden cambiar si se edita en Instagram) sin
// tocar métricas ni vínculo.
export async function upsertIgMedia(data: {
  id: string;
  clientId: string;
  mediaType: string | null;
  productType: string | null;
  caption: string | null;
  permalink: string | null;
  thumbnailUrl: string | null;
  timestamp: string;
}) {
  await ensureInit();
  const ts = now();
  await run(
    `INSERT INTO ig_media (id, clientId, mediaType, productType, caption, permalink, thumbnailUrl, timestamp, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET mediaType = excluded.mediaType, productType = excluded.productType,
       caption = excluded.caption, permalink = COALESCE(excluded.permalink, ig_media.permalink),
       thumbnailUrl = COALESCE(excluded.thumbnailUrl, ig_media.thumbnailUrl), updatedAt = excluded.updatedAt`,
    [data.id, data.clientId, data.mediaType, data.productType, data.caption, data.permalink, data.thumbnailUrl, data.timestamp, ts, ts]
  );
}

export async function updateIgMediaMetrics(id: string, metrics: IgMediaMetrics) {
  await ensureInit();
  const ts = now();
  await run(
    `UPDATE ig_media SET reach = ?, views = ?, likes = ?, comments = ?, saves = ?, shares = ?, interactions = ?,
       follows = ?, profileVisits = ?, replies = ?, navigation = ?, metricsUpdatedAt = ?, updatedAt = ?
     WHERE id = ?`,
    [
      metrics.reach,
      metrics.views,
      metrics.likes,
      metrics.comments,
      metrics.saves,
      metrics.shares,
      metrics.interactions,
      metrics.follows,
      metrics.profileVisits,
      metrics.replies,
      metrics.navigation,
      ts,
      ts,
      id,
    ]
  );
}

// Publicaciones que se han borrado (o archivado) en Instagram: se quitan
// para que no cuenten en la analítica ni en el contexto de la IA.
export async function deleteIgMedia(ids: string[]) {
  await ensureInit();
  for (const id of ids) await run(`DELETE FROM ig_media WHERE id = ?`, [id]);
}

export async function setIgMediaLink(id: string, contentItemId: string | null, locked: boolean) {
  await ensureInit();
  await run(`UPDATE ig_media SET contentItemId = ?, linkLocked = ?, updatedAt = ? WHERE id = ?`, [
    contentItemId,
    locked ? 1 : 0,
    now(),
    id,
  ]);
}

export async function setClientSyncState(
  id: string,
  data: {
    lastSyncAt?: string;
    lastSyncError?: string | null;
    accessToken?: string;
    tokenRefreshedAt?: string;
    igHandle?: string;
    igProfilePictureUrl?: string | null;
  }
) {
  await ensureInit();
  const sets: string[] = [];
  const args: SqlArg[] = [];
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    sets.push(`${key} = ?`);
    args.push(key === "accessToken" ? encryptSecret(value as string) : value);
  }
  if (sets.length === 0) return;
  await run(`UPDATE clients SET ${sets.join(", ")} WHERE id = ?`, [...args, id]);
}

// Un solo registro de seguidores por día y cliente cuando viene de la
// sincronización: si ya hay uno de hoy se actualiza con la cifra más
// reciente en vez de ir acumulando uno por hora.
export async function upsertFollowerSnapshotForDate(clientId: string, date: string, followers: number, notes: string) {
  await ensureInit();
  const existing = await get<FollowerSnapshot>(
    `SELECT * FROM follower_snapshots WHERE clientId = ? AND date = ? ORDER BY createdAt DESC LIMIT 1`,
    [clientId, date]
  );
  if (existing) {
    await run(`UPDATE follower_snapshots SET followers = ?, notes = ? WHERE id = ?`, [followers, notes, existing.id]);
    return;
  }
  await createFollowerSnapshot({ clientId, date, followers, notes });
}

export async function listConnectedClients(): Promise<Client[]> {
  await ensureInit();
  const rows = await all<Client>(
    `SELECT * FROM clients WHERE accessToken IS NOT NULL AND accessToken != '' AND igUserId IS NOT NULL AND igUserId != ''`
  );
  return rows.map(hydrateClient);
}

// ---------- Planificador: cola de publicación automática ----------

/**
 * Piezas que la tarea programada tiene que mover: programadas con
 * publicación automática cuya hora cae antes de `untilIso` (se empieza a
 * preparar el contenido en Instagram unos minutos antes de la hora, ver
 * app/api/cron/publish/route.ts) y que no tiene ya otra ejecución entre
 * manos (pubLockedUntil).
 */
export async function listDuePublications(untilIso: string): Promise<string[]> {
  await ensureInit();
  const rows = await all<{ id: string }>(
    `SELECT id FROM content_items
      WHERE ((autoPublish = 1 AND status = 'SCHEDULED' AND scheduledAt <= ?
              AND (approval IS NULL OR approval = 'APPROVED'))
             -- ya salió en Instagram y falta terminar en Facebook
             OR (status = 'PUBLISHED' AND fbState = 'WORKING'))
        AND (pubLockedUntil IS NULL OR pubLockedUntil < ?)
      ORDER BY scheduledAt ASC LIMIT 20`,
    [untilIso, now()]
  );
  return rows.map((r) => r.id);
}

/**
 * Reserva una pieza para que solo una ejecución (la tarea programada o el
 * botón "Publicar ahora") la publique a la vez. Devuelve false si otra ya
 * la tiene reservada.
 */
export async function claimPublication(id: string, lockSeconds: number): Promise<boolean> {
  await ensureInit();
  const nowIso = now();
  const until = new Date(Date.now() + lockSeconds * 1000).toISOString();
  const rs = await run(
    `UPDATE content_items SET pubLockedUntil = ?
      WHERE id = ? AND (pubLockedUntil IS NULL OR pubLockedUntil < ?)`,
    [until, id, nowIso]
  );
  return rs.rowsAffected > 0;
}

export async function releasePublication(id: string) {
  await ensureInit();
  await run(`UPDATE content_items SET pubLockedUntil = NULL WHERE id = ?`, [id]);
}

// ---------- Página de Facebook ----------

export async function setClientFacebookPage(id: string, page: { id: string; name: string; token: string } | null) {
  await ensureInit();
  await run(`UPDATE clients SET fbPageId = ?, fbPageName = ?, fbPageToken = ?, updatedAt = ? WHERE id = ?`, [
    page?.id ?? null,
    page?.name ?? null,
    page ? encryptSecret(page.token) : null,
    now(),
    id,
  ]);
}

/** Página de Facebook del cliente con su token descifrado (solo para publicar). */
export async function getClientFacebookPage(clientId: string): Promise<{ id: string; name: string; token: string } | null> {
  await ensureInit();
  const row = await get<{ fbPageId: string | null; fbPageName: string | null; fbPageToken: string | null }>(
    `SELECT fbPageId, fbPageName, fbPageToken FROM clients WHERE id = ?`,
    [clientId]
  );
  const token = decryptSecret(row?.fbPageToken ?? null);
  if (!row?.fbPageId || !token) return null;
  return { id: row.fbPageId, name: row.fbPageName ?? "Página de Facebook", token };
}

type FacebookFields = Pick<
  ContentItem,
  "fbPublish" | "fbCaption" | "fbState" | "fbData" | "fbRemoteId" | "fbPermalink" | "fbError" | "fbAttempts"
>;

/** Cambia solo los campos de Facebook de una pieza (no toca nada de Instagram). */
export async function updateFacebookFields(id: string, data: Partial<FacebookFields>) {
  await ensureInit();
  const sets: string[] = [];
  const args: SqlArg[] = [];
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    sets.push(`${key} = ?`);
    args.push(value as SqlArg);
  }
  if (!sets.length) return;
  await run(`UPDATE content_items SET ${sets.join(", ")}, updatedAt = ? WHERE id = ?`, [...args, now(), id]);
}

/** Todos los clientes, solo con datos públicos (para la clave de API del Planificador). */
export async function listClientsBasic(): Promise<
  { id: string; name: string; igHandle: string | null; connected: number }[]
> {
  await ensureInit();
  return all(
    `SELECT id, name, igHandle,
            (accessToken IS NOT NULL AND accessToken != '' AND igUserId IS NOT NULL AND igUserId != '') AS connected
       FROM clients WHERE workspaceId = ? ORDER BY name`,
    [INTERNAL_WORKSPACE_ID]
  );
}

// ---------- Espacios de trabajo ----------

export async function createWorkspace(data: {
  name: string;
  kind?: string | null;
  aiMonthlyBudgetUsd?: number | null;
}): Promise<Workspace> {
  await ensureInit();
  const id = `ws_${randomUUID()}`;
  const ts = now();
  await run(
    `INSERT INTO workspaces (id, name, kind, plan, aiMonthlyBudgetUsd, isInternal, createdAt, updatedAt)
     VALUES (?, ?, ?, 'beta', ?, 0, ?, ?)`,
    [id, data.name, data.kind ?? null, data.aiMonthlyBudgetUsd ?? null, ts, ts]
  );
  return (await getWorkspace(id))!;
}

export async function getWorkspace(id: string | null | undefined): Promise<Workspace | undefined> {
  await ensureInit();
  if (!id) return undefined;
  return get<Workspace>(`SELECT * FROM workspaces WHERE id = ?`, [id]);
}

export async function updateWorkspaceName(id: string, name: string) {
  await ensureInit();
  await run(`UPDATE workspaces SET name = ?, updatedAt = ? WHERE id = ?`, [name, now(), id]);
}

export async function deleteWorkspace(id: string) {
  await ensureInit();
  if (id === INTERNAL_WORKSPACE_ID) throw new Error("No se puede borrar el espacio interno.");
  await run(`DELETE FROM clients WHERE workspaceId = ?`, [id]);
  await run(`DELETE FROM users WHERE workspaceId = ?`, [id]);
  await run(`DELETE FROM ai_usage WHERE workspaceId = ?`, [id]);
  await run(`DELETE FROM workspaces WHERE id = ?`, [id]);
}

// ---------- Gasto de IA ----------

export async function recordAiUsage(data: { workspaceId: string; clientId?: string | null; kind: string; costUsd: number }) {
  await ensureInit();
  await run(`INSERT INTO ai_usage (id, workspaceId, clientId, kind, costUsd, createdAt) VALUES (?, ?, ?, ?, ?, ?)`, [
    randomUUID(),
    data.workspaceId,
    data.clientId ?? null,
    data.kind,
    data.costUsd,
    now(),
  ]);
}

/** Lo gastado en IA este mes natural (UTC) por un espacio de trabajo, en dólares. */
export async function getMonthlyAiSpend(workspaceId: string): Promise<number> {
  await ensureInit();
  const d = new Date();
  const monthStart = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
  const row = await get<{ total: number | null }>(
    `SELECT SUM(costUsd) as total FROM ai_usage WHERE workspaceId = ? AND createdAt >= ?`,
    [workspaceId, monthStart]
  );
  return row?.total ?? 0;
}

// ---------- Tareas de IA en segundo plano ----------

export interface AiJob {
  id: string;
  kind: string; // plan | analysis
  workspaceId: string;
  clientId: string | null;
  userId: string | null;
  input: string | null;
  status: string; // PENDING | RUNNING | DONE | FAILED
  periodDays: number | null;
  startDate: string | null;
  error: string | null;
  result: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function createAiJob(data: {
  kind: "plan" | "analysis";
  workspaceId: string;
  clientId: string | null;
  userId: string | null;
  input?: unknown;
  periodDays?: number | null;
  startDate?: string | null;
}): Promise<AiJob> {
  await ensureInit();
  const id = randomUUID();
  const ts = now();
  await run(
    `INSERT INTO ai_jobs (id, kind, workspaceId, clientId, userId, input, status, periodDays, startDate, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, ?)`,
    [
      id,
      data.kind,
      data.workspaceId,
      data.clientId,
      data.userId,
      data.input === undefined ? null : JSON.stringify(data.input),
      data.periodDays ?? null,
      data.startDate ?? null,
      ts,
      ts,
    ]
  );
  return (await getAiJob(id))!;
}

export async function getAiJob(id: string): Promise<AiJob | undefined> {
  await ensureInit();
  return get<AiJob>(`SELECT * FROM ai_jobs WHERE id = ?`, [id]);
}

export async function getActivePlanJob(clientId: string): Promise<AiJob | undefined> {
  await ensureInit();
  // Una generación que lleva más de 20 min "en marcha" se da por muerta.
  const cutoff = new Date(Date.now() - 20 * 60000).toISOString();
  return get<AiJob>(
    `SELECT * FROM ai_jobs WHERE kind = 'plan' AND clientId = ? AND status IN ('PENDING','RUNNING') AND updatedAt > ? ORDER BY createdAt DESC LIMIT 1`,
    [clientId, cutoff]
  );
}

/** Tareas de IA en marcha de un espacio de trabajo (las de más de 20 min se dan por muertas). */
export async function countActiveAiJobs(workspaceId: string): Promise<number> {
  await ensureInit();
  const cutoff = new Date(Date.now() - 20 * 60000).toISOString();
  const row = await get<{ n: number }>(
    `SELECT COUNT(*) as n FROM ai_jobs WHERE workspaceId = ? AND status IN ('PENDING','RUNNING') AND updatedAt > ?`,
    [workspaceId, cutoff]
  );
  return row?.n ?? 0;
}

/** Marca la tarea como en marcha solo si seguía pendiente (evita ejecutarla dos veces). */
export async function claimAiJob(id: string): Promise<boolean> {
  await ensureInit();
  const r = await run(`UPDATE ai_jobs SET status = 'RUNNING', updatedAt = ? WHERE id = ? AND status = 'PENDING'`, [
    now(),
    id,
  ]);
  return r.rowsAffected > 0;
}

export async function finishAiJob(id: string, data: { status: "DONE" | "FAILED"; error?: string | null; result?: string | null }) {
  await ensureInit();
  await run(`UPDATE ai_jobs SET status = ?, error = ?, result = ?, updatedAt = ? WHERE id = ?`, [
    data.status,
    data.error ?? null,
    data.result ?? null,
    now(),
    id,
  ]);
}

// ---------- Intentos de inicio de sesión ----------

export async function recordLoginAttempt(attemptKey: string, success: boolean) {
  await ensureInit();
  await run(`INSERT INTO login_attempts (id, attemptKey, success, createdAt) VALUES (?, ?, ?, ?)`, [
    randomUUID(),
    attemptKey,
    success ? 1 : 0,
    now(),
  ]);
}

export async function countRecentFailedLogins(attemptKey: string, minutes: number): Promise<number> {
  await ensureInit();
  const since = new Date(Date.now() - minutes * 60000).toISOString();
  const row = await get<{ n: number }>(
    `SELECT COUNT(*) as n FROM login_attempts WHERE attemptKey = ? AND success = 0 AND createdAt > ?`,
    [attemptKey, since]
  );
  return row?.n ?? 0;
}

// ---------- Claves de API personales ----------

export interface ApiKeyInfo {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** Crea una clave nueva y devuelve la clave entera (solo esta vez). */
export async function createApiKey(userId: string, name: string): Promise<{ key: string; info: ApiKeyInfo }> {
  await ensureInit();
  const key = `nx_${randomBytes(24).toString("base64url")}`;
  const info: ApiKeyInfo = { id: randomUUID(), name, prefix: key.slice(0, 9), createdAt: now(), lastUsedAt: null };
  await run(`INSERT INTO api_keys (id, userId, name, prefix, keyHash, createdAt) VALUES (?, ?, ?, ?, ?, ?)`, [
    info.id, userId, name, info.prefix, sha256Hex(key), info.createdAt,
  ]);
  return { key, info };
}

export async function listApiKeys(userId: string): Promise<ApiKeyInfo[]> {
  await ensureInit();
  return all<ApiKeyInfo>(
    `SELECT id, name, prefix, createdAt, lastUsedAt FROM api_keys WHERE userId = ? ORDER BY createdAt DESC`,
    [userId]
  );
}

export async function deleteApiKey(id: string, userId: string): Promise<boolean> {
  await ensureInit();
  const rs = await run(`DELETE FROM api_keys WHERE id = ? AND userId = ?`, [id, userId]);
  return rs.rowsAffected > 0;
}

/** Usuario dueño de una clave personal (o undefined si no existe). */
export async function getUserByApiKey(key: string): Promise<PublicUser | undefined> {
  await ensureInit();
  if (!/^nx_[A-Za-z0-9_-]{20,}$/.test(key)) return undefined;
  const row = await get<{ id: string; userId: string; lastUsedAt: string | null }>(
    `SELECT id, userId, lastUsedAt FROM api_keys WHERE keyHash = ?`,
    [sha256Hex(key)]
  );
  if (!row) return undefined;
  // Apuntar el último uso como mucho una vez por hora (menos escrituras).
  if (!row.lastUsedAt || Date.now() - new Date(row.lastUsedAt).getTime() > 3_600_000) {
    await run(`UPDATE api_keys SET lastUsedAt = ? WHERE id = ?`, [now(), row.id]);
  }
  return getUserById(row.userId);
}

/** Clientes a los que tiene acceso un usuario (para la API y el conector). */
export async function listClientsBasicForUser(
  userId: string
): Promise<{ id: string; name: string; igHandle: string | null; connected: number }[]> {
  await ensureInit();
  return all(
    `SELECT c.id, c.name, c.igHandle,
            (c.accessToken IS NOT NULL AND c.accessToken != '' AND c.igUserId IS NOT NULL AND c.igUserId != '') AS connected
       FROM clients c WHERE ${ACCESSIBLE_CLIENTS_SQL} ORDER BY c.name`,
    [userId, userId, userId]
  );
}

/** Publicaciones de un cliente entre dos fechas (ISO), para el conector. */
export async function listScheduleForClient(clientId: string, fromIso: string, toIso: string): Promise<ContentItem[]> {
  await ensureInit();
  return all<ContentItem>(
    `SELECT * FROM content_items WHERE clientId = ? AND scheduledAt >= ? AND scheduledAt < ? ORDER BY scheduledAt ASC`,
    [clientId, fromIso, toIso]
  );
}
