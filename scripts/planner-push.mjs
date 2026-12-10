#!/usr/bin/env node
// Sube al Planificador de Nexalya una pieza ya exportada (de Figma o del
// motor de reels) y la deja PROGRAMADA PERO PENDIENTE DE APROBACIÓN: no se
// publica hasta que alguien del equipo pulse «Aprobar» en Nexalya.
//
// Lo usa Claude (y cualquiera del equipo) desde el Mac. Necesita:
//   NEXALYA_URL         p. ej. https://nexalya.es  (o http://localhost:3100)
//   NEXALYA_API_KEY     clave personal «nx_…» (Nexalya → Usuarios → Claves de API)
//   (o PLANNER_API_TOKEN, la clave compartida que está en Netlify)
//
// Uso:
//   node scripts/planner-push.mjs --clientes
//   node scripts/planner-push.mjs --cliente "Importalia" --formato REEL \
//        --fecha "2026-11-18 13:00" --texto copy.txt \
//        --figma "https://www.figma.com/design/…?node-id=…" reel.mp4
//   (--texto-fb copy-facebook.txt: texto distinto para la página de Facebook)
//   (CARRUSEL: varios archivos en orden; POST/STORY: uno)
//
// Las imágenes se convierten a JPG con `sips` (de serie en macOS). Medidas y
// duración de vídeos con `mdls`; si hay ffmpeg (variable FFMPEG o en el PATH)
// se usa además para sacar la portada del reel.

import { readFile, mkdtemp, rm, stat } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const BASE = (process.env.NEXALYA_URL || "").replace(/\/$/, "");
const TOKEN = process.env.NEXALYA_API_KEY || process.env.PLANNER_API_TOKEN || "";
if (!BASE || !TOKEN) {
  console.error("Faltan NEXALYA_URL y NEXALYA_API_KEY (tu clave personal de Nexalya) en el entorno.");
  process.exit(1);
}
const auth = { Authorization: `Bearer ${TOKEN}` };

async function api(pathname, init = {}) {
  const res = await fetch(`${BASE}${pathname}`, { ...init, headers: { ...auth, ...(init.headers || {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${pathname}: ${data.error || res.status}`);
  return data;
}

if (args.includes("--clientes")) {
  const list = await api("/api/planner/clients");
  for (const c of list) console.log(`${c.connected ? "●" : "○"} ${c.name}  ${c.igHandle || ""}  (${c.id})`);
  console.log("● = Instagram conectado");
  process.exit(0);
}

const clientName = opt("cliente");
const format = (opt("formato") || "").toUpperCase();
const when = opt("fecha");
const figma = opt("figma") || null;
const captionFile = opt("texto");
// --texto-fb copy-facebook.txt: texto propio para la página de Facebook
const fbCaptionFile = opt("texto-fb");
const shareToFeed = !args.includes("--no-feed");
// --ia si|no: etiqueta «Info de IA» fija; sin la opción, automático (reels sí, imágenes no)
const iaOpt = opt("ia");
const aiLabel = iaOpt === undefined ? null : /^(si|sí|yes|true|1)$/i.test(iaOpt);
const valued = new Set(["--cliente", "--formato", "--fecha", "--figma", "--texto", "--texto-fb", "--ia"]);
const files = args.filter((a, i) => !a.startsWith("--") && !valued.has(args[i - 1]));

if (!clientName || !["REEL", "POST", "CARRUSEL", "STORY"].includes(format) || !when || !files.length) {
  console.error('Uso: --cliente "Nombre" --formato REEL|POST|CARRUSEL|STORY --fecha "AAAA-MM-DD HH:MM" [--texto copy.txt] [--figma URL] archivos…');
  process.exit(1);
}

// "2026-11-18 13:00" en hora de Madrid → ISO
function madridToIso(s) {
  const [d, t = "12:00"] = s.trim().split(/[ T]/);
  const [y, m, day] = d.split("-").map(Number);
  const [hh, mm] = t.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, day, hh, mm);
  const f = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  const p = Object.fromEntries(f.formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return new Date(guess - (asUtc - guess)).toISOString();
}

function findFfmpeg() {
  if (process.env.FFMPEG) return process.env.FFMPEG;
  try {
    return execFileSync("which", ["ffmpeg"]).toString().trim() || null;
  } catch {
    return null;
  }
}

function mdls(file, attr) {
  try {
    const out = execFileSync("mdls", ["-raw", "-name", attr, file]).toString().trim();
    return out === "(null)" ? null : Number(out);
  } catch {
    return null;
  }
}

const tmp = await mkdtemp(path.join(tmpdir(), "planner-push-"));

async function upload(clientId, filePath, name, contentType) {
  const bytes = await readFile(filePath);
  const init = await api("/api/media", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clientId, name, contentType, size: bytes.byteLength }),
  });
  for (let i = 0; i < init.chunks; i++) {
    const part = bytes.subarray(i * init.chunkSize, Math.min(bytes.byteLength, (i + 1) * init.chunkSize));
    for (let attempt = 1; ; attempt++) {
      try {
        await api(`/api/media/${init.key}/chunks/${i}`, {
          method: "PUT",
          headers: { "Content-Type": "application/octet-stream" },
          body: part,
        });
        break;
      } catch (err) {
        if (attempt >= 3) throw err;
      }
    }
    process.stdout.write(`\r  ${name}: ${Math.round(((i + 1) / init.chunks) * 100)}%   `);
  }
  await api(`/api/media/${init.key}/complete`, { method: "POST" });
  process.stdout.write("\n");
  return init.key;
}

try {
  const clients = await api("/api/planner/clients");
  const client = clients.find((c) => c.name.toLowerCase() === clientName.toLowerCase());
  if (!client) throw new Error(`No existe el cliente «${clientName}». Mira la lista con --clientes.`);

  const media = [];
  for (const file of files) {
    const abs = path.resolve(file);
    await stat(abs);
    const isVideo = /\.(mp4|mov)$/i.test(abs);
    if (isVideo) {
      const width = mdls(abs, "kMDItemPixelWidth");
      const height = mdls(abs, "kMDItemPixelHeight");
      const duration = mdls(abs, "kMDItemDurationSeconds");
      if (!width || !height) throw new Error(`No se pueden leer las medidas de ${file}.`);
      const contentType = /\.mov$/i.test(abs) ? "video/quicktime" : "video/mp4";
      const key = await upload(client.id, abs, path.basename(abs), contentType);
      let thumbKey;
      const ff = findFfmpeg();
      if (ff) {
        const cover = path.join(tmp, `${media.length}-portada.jpg`);
        execFileSync(ff, ["-y", "-loglevel", "error", "-ss", "1", "-i", abs, "-frames:v", "1", "-q:v", "3", cover]);
        thumbKey = await upload(client.id, cover, path.basename(abs).replace(/\.\w+$/, "-portada.jpg"), "image/jpeg");
      }
      media.push({ key, kind: "video", name: path.basename(abs), size: (await stat(abs)).size, width, height, duration: duration ?? undefined, thumbKey });
    } else {
      // A JPG siempre (Instagram no acepta PNG por API).
      const jpg = path.join(tmp, `${media.length}-${path.basename(abs).replace(/\.\w+$/, "")}.jpg`);
      execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "92", abs, "--out", jpg], { stdio: "ignore" });
      const info = execFileSync("sips", ["-g", "pixelWidth", "-g", "pixelHeight", jpg]).toString();
      const width = Number(/pixelWidth: (\d+)/.exec(info)?.[1]);
      const height = Number(/pixelHeight: (\d+)/.exec(info)?.[1]);
      const key = await upload(client.id, jpg, path.basename(jpg), "image/jpeg");
      media.push({ key, kind: "image", name: path.basename(jpg), size: (await stat(jpg)).size, width, height });
    }
  }

  const caption = captionFile ? (await readFile(captionFile, "utf8")).trim() : "";
  const fbCaption = fbCaptionFile ? (await readFile(fbCaptionFile, "utf8")).trim() : undefined;
  const item = await api("/api/planner", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      clientId: client.id,
      format,
      media,
      caption,
      scheduledAt: madridToIso(when),
      autoPublish: true,
      shareToFeed,
      aiLabel,
      ...(fbCaption ? { fbCaption } : {}),
      figmaUrl: figma,
      mode: "schedule",
    }),
  });
  console.log(`✓ ${client.name} · ${format} · ${when} → pendiente de aprobación`);
  console.log(`  ${BASE}/clients/${client.id}/planner?item=${item.id}`);
} catch (err) {
  console.error(`✗ ${err.message}`);
  process.exitCode = 1;
} finally {
  await rm(tmp, { recursive: true, force: true });
}
