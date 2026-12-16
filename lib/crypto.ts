import crypto from "node:crypto";

// Encriptación simétrica (AES-256-GCM) para secretos guardados en la DB, como
// los tokens de MercadoPago de cada club. La clave sale de TOKEN_ENCRYPTION_KEY
// (o, si no está, de AUTH_SECRET). Cambiar la clave invalida lo ya guardado:
// los clubes tendrían que reconectar MercadoPago.

function key(): Buffer {
  const secret = process.env.TOKEN_ENCRYPTION_KEY || process.env.AUTH_SECRET;
  if (!secret) {
    throw new Error("Falta TOKEN_ENCRYPTION_KEY (o AUTH_SECRET) para encriptar tokens.");
  }
  return crypto.createHash("sha256").update(secret).digest();
}

/** Devuelve "v1:<iv>:<tag>:<ciphertext>" en base64url. */
export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv, tag, enc].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(":");
}

export function decryptSecret(stored: string): string | null {
  const parts = stored.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") return null;
  try {
    const [, iv, tag, enc] = parts.map((p) => Buffer.from(p, "base64url"));
    const decipher = crypto.createDecipheriv("aes-256-gcm", key(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
