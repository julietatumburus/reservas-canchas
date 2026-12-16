import { headers } from "next/headers";

// Rate limit simple en memoria (ventana fija). Alcanza para una sola instancia
// (Coolify corre un contenedor); si se escala a varias, pasar a Redis/DB.

type Bucket = { count: number; reset: number };
const buckets = new Map<string, Bucket>();
let lastSweep = Date.now();

function sweep(now: number) {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [k, b] of buckets) if (b.reset <= now) buckets.delete(k);
}

/**
 * Cuenta un intento para `key`. Devuelve false si se pasó de `limit` dentro
 * de la ventana `windowMs`.
 */
export function hit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  sweep(now);
  const b = buckets.get(key);
  if (!b || b.reset <= now) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return true;
  }
  b.count++;
  return b.count <= limit;
}

/** Limpia el contador (ej. después de un login correcto). */
export function clearHits(key: string) {
  buckets.delete(key);
}

/** IP del cliente detrás del proxy (Traefik/Coolify agrega x-forwarded-for). */
export async function clientIp(): Promise<string> {
  const h = await headers();
  const xff = h.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]!.trim();
  return h.get("x-real-ip") ?? "local";
}

export const MIN = 60_000;
export const HOUR = 60 * MIN;
