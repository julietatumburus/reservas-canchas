// Tarifas por franja horaria. Un turno de 11:30 a 13:00 con tarifas
// 9–12 = $30.000/h y 12–22 = $20.000/h cuesta 30 min × 30.000 + 60 min × 20.000.
//
// Prioridad: una tarifa de un deporte (ej. PADEL) le gana a la general (sport
// null). Si una parte del turno no cae en ninguna tarifa, esa parte se cobra
// prorrateando el precio de la ventana de la cancha (el precio "viejo" por turno).

export type PriceRuleLite = {
  sport: string | null;
  days: number[];
  startMinutes: number;
  endMinutes: number;
  hourlyCents: number;
};

export function priceForSlot(input: {
  rules: PriceRuleLite[];
  sport: string;
  dayOfWeek: number;
  startMinutes: number;
  endMinutes: number;
  fallbackCents: number; // precio de la ventana para el turno completo
}): number {
  const { sport, dayOfWeek, startMinutes, endMinutes, fallbackCents } = input;
  const total = endMinutes - startMinutes;
  if (total <= 0) return 0;

  const rules = input.rules.filter(
    (r) => r.days.includes(dayOfWeek) && (r.sport === null || r.sport === sport),
  );
  if (rules.length === 0) return fallbackCents;

  let cents = 0;
  let uncovered = 0;
  for (let m = startMinutes; m < endMinutes; m++) {
    const covering = rules.filter((r) => r.startMinutes <= m && m < r.endMinutes);
    const rule = covering.find((r) => r.sport !== null) ?? covering[0];
    if (rule) cents += rule.hourlyCents / 60;
    else uncovered++;
  }
  if (uncovered === total) return fallbackCents;
  cents += (fallbackCents * uncovered) / total;
  // Redondeo a pesos enteros.
  return Math.round(cents / 100) * 100;
}
