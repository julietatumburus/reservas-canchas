// Tarifas por franja horaria. Un turno de 11:30 a 13:00 con tarifas
// 9–12 = $30.000/h y 12–22 = $20.000/h cuesta 30 min × 30.000 + 60 min × 20.000.
//
// Prioridad: una tarifa de un deporte (ej. PADEL) le gana a la general (sport
// null). Lo que no cae en ninguna franja se cobra con el precio por hora base
// del club, proporcional a los minutos ($30/h → 90′ = $45, 120′ = $60).
// Si el club no tiene precio base, se usa el precio "viejo" de la ventana.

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
  /** Precio por hora base del club (0 = no configurado). */
  baseHourlyCents?: number;
  fallbackCents: number; // precio legacy de la ventana para el turno completo
}): number {
  const { sport, dayOfWeek, startMinutes, endMinutes, baseHourlyCents = 0 } = input;
  const total = endMinutes - startMinutes;
  if (total <= 0) return 0;
  // Sin precio base: lo no cubierto se cobra con el precio legacy de la ventana.
  const fallbackCents =
    baseHourlyCents > 0 ? (baseHourlyCents * total) / 60 : input.fallbackCents;
  const round = (c: number) => Math.round(c / 100) * 100;

  const rules = input.rules.filter(
    (r) => r.days.includes(dayOfWeek) && (r.sport === null || r.sport === sport),
  );
  if (rules.length === 0) return round(fallbackCents);

  let cents = 0;
  let uncovered = 0;
  for (let m = startMinutes; m < endMinutes; m++) {
    const covering = rules.filter((r) => r.startMinutes <= m && m < r.endMinutes);
    const rule = covering.find((r) => r.sport !== null) ?? covering[0];
    if (rule) cents += rule.hourlyCents / 60;
    else uncovered++;
  }
  cents += (fallbackCents * uncovered) / total;
  // Redondeo a pesos enteros.
  return round(cents);
}
