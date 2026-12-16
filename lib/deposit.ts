// Cálculo de la seña (sin dependencias de server: se usa también en el cliente
// para mostrarle al jugador cuánto va a pagar antes de confirmar).

export type ClubDepositCfg = {
  depositMode: "NONE" | "FIXED" | "PERCENT";
  depositAmountCents: number;
  depositPercent: number;
};

/** Calcula el monto de la seña según la config del club. */
export function computeDeposit(priceCents: number, club: ClubDepositCfg): number {
  if (club.depositMode === "FIXED") {
    const fixed = Math.max(0, club.depositAmountCents);
    // Nunca más que el turno, salvo que el turno no tenga precio cargado:
    // ahí se cobra la seña fija igual (si no, la seña daría $0).
    return priceCents > 0 ? Math.min(fixed, priceCents) : fixed;
  }
  if (club.depositMode === "PERCENT") {
    const pct = Math.max(0, Math.min(100, club.depositPercent));
    return Math.round((priceCents * pct) / 100);
  }
  return 0;
}
