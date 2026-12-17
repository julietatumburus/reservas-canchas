// Política de cancelación del jugador: puede cancelar él mismo hasta
// CANCEL_LIMIT_HOURS antes del turno (y se le devuelve la seña). Pasado ese
// límite solo el club puede liberar el turno y la seña no se devuelve.
export const CANCEL_LIMIT_HOURS = 2;

export function jugadorPuedeCancelar(startTime: Date, now = new Date()): boolean {
  return startTime.getTime() - now.getTime() >= CANCEL_LIMIT_HOURS * 60 * 60 * 1000;
}
