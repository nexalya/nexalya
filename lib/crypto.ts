/**
 * Cifrado de secretos guardados en la base de datos (tokens de Instagram).
 *
 * AES-256-GCM con la clave TOKEN_ENCRYPTION_KEY (32 bytes en base64 o hex;
 * se genera con `openssl rand -base64 32`). Lo cifrado se guarda como
 * "enc:v1:<iv>:<tag>:<datos>" en base64url.
 *
 * Compatible hacia atrás: lo que no empieza por "enc:v1:" se trata como
 * texto plano (los tokens guardados antes de activar esto siguen
 * funcionando y se cifran la próxima vez que se escriben). Si falta la
 * clave, se guarda en plano y se avisa en los logs, para no romper la app
 * mientras no esté configurada.
 */

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const PREFIX = "enc:v1:";
let warned = false;

function key(): Buffer | null {
  const raw = process.env.TOKEN_ENCRYPTION_KEY;
  if (!raw) {
    if (!warned) {
      console.warn("[crypto] Falta TOKEN_ENCRYPTION_KEY: los tokens se guardan sin cifrar.");
      warned = true;
    }
    return null;
  }
  const buf = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  if (buf.length !== 32) throw new Error("TOKEN_ENCRYPTION_KEY tiene que ser de 32 bytes (openssl rand -base64 32).");
  return buf;
}

export function encryptSecret(value: string | null | undefined): string | null {
  if (value === null || value === undefined || value === "") return value ?? null;
  if (value.startsWith(PREFIX)) return value;
  const k = key();
  if (!k) return value;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", k, iv);
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("base64url")}:${tag.toString("base64url")}:${data.toString("base64url")}`;
}

export function decryptSecret(value: string | null | undefined): string | null {
  if (value === null || value === undefined || value === "") return value ?? null;
  if (!value.startsWith(PREFIX)) return value;
  const k = key();
  if (!k) throw new Error("Hay tokens cifrados pero falta TOKEN_ENCRYPTION_KEY para leerlos.");
  const [ivB64, tagB64, dataB64] = value.slice(PREFIX.length).split(":");
  const decipher = createDecipheriv("aes-256-gcm", k, Buffer.from(ivB64, "base64url"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(dataB64, "base64url")), decipher.final()]).toString("utf8");
}
