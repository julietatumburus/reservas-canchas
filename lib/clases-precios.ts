// Cálculo del precio sugerido de una clase particular (sirve en el server y en
// el navegador: no importa nada de la base).

export type PreciosClub = { p1: number | null; p2: number | null; p3: number | null }; // centavos por hora y por persona
export type PrecioPersona = { discountPct?: number | null; privatePriceCents?: number | null };

/** Redondea a pesos enteros. */
const aPesos = (cents: number) => Math.round(cents / 100) * 100;

/**
 * Precio sugerido: por persona = precio por hora según cuántos son (o el
 * precio especial del alumno si va solo), menos su % de descuento, por la
 * duración. Devuelve el total y lo de cada uno (null si falta el precio base).
 */
export function precioParticular(precios: PreciosClub, personas: PrecioPersona[], minutes: number) {
  const n = Math.min(3, Math.max(1, personas.length));
  const base = n === 1 ? precios.p1 : n === 2 ? (precios.p2 ?? precios.p1) : (precios.p3 ?? precios.p2 ?? precios.p1);
  const porPersona = personas.slice(0, 3).map((p) => {
    const hora = n === 1 && p.privatePriceCents ? p.privatePriceCents : base;
    if (hora === null || hora === undefined) return null;
    const desc = Math.min(100, Math.max(0, p.discountPct ?? 0));
    return aPesos(((hora * (100 - desc)) / 100) * (minutes / 60));
  });
  const ok = porPersona.every((x) => x !== null);
  return { porPersona, total: ok ? porPersona.reduce((s: number, x) => s + (x ?? 0), 0) : null };
}

/** Precio de un pack con el descuento del alumno. */
export const precioPackConDescuento = (priceCents: number, discountPct?: number | null) =>
  aPesos((priceCents * (100 - Math.min(100, Math.max(0, discountPct ?? 0)))) / 100);
