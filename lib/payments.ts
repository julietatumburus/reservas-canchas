import { MercadoPagoConfig, Preference, Payment } from "mercadopago";

type ClubDepositCfg = {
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

export type CreatePreferenceArgs = {
  accessToken: string; // token del club (OAuth) — la plata cae en su cuenta
  paymentId: string; // nuestra Payment.id (external_reference)
  amountCents: number;
  description: string;
  successUrl: string;
  failureUrl: string;
  notificationUrl: string;
  expiresAt: Date; // después de esto el checkout ya no acepta pagos
  allowCredit: boolean; // tarjeta de crédito (la más cara)
  marketplaceFeeCents: number; // comisión de la plataforma (0 = nada)
};

export async function createMpPreference(
  args: CreatePreferenceArgs,
): Promise<{ initPoint: string; preferenceId: string } | null> {
  const client = new MercadoPagoConfig({ accessToken: args.accessToken });
  const pref = new Preference(client);

  // Medios que tardan días en acreditarse (Rapipago, Pago Fácil, cajero) no
  // sirven para una seña con vencimiento de minutos.
  const excluded = [{ id: "ticket" }, { id: "atm" }];
  if (!args.allowCredit) excluded.push({ id: "credit_card" });

  try {
    const result = await pref.create({
      body: {
        items: [
          {
            id: args.paymentId,
            title: args.description,
            quantity: 1,
            currency_id: "ARS",
            unit_price: args.amountCents / 100,
          },
        ],
        external_reference: args.paymentId,
        back_urls: {
          success: args.successUrl,
          failure: args.failureUrl,
          pending: args.successUrl,
        },
        auto_return: "approved",
        notification_url: args.notificationUrl,
        payment_methods: { excluded_payment_types: excluded, installments: 1 },
        expires: true,
        expiration_date_from: new Date().toISOString(),
        expiration_date_to: args.expiresAt.toISOString(),
        ...(args.marketplaceFeeCents > 0
          ? { marketplace_fee: args.marketplaceFeeCents / 100 }
          : {}),
      },
    });
    if (!result.init_point || !result.id) return null;
    return { initPoint: result.init_point, preferenceId: String(result.id) };
  } catch (e) {
    console.error("MercadoPago: no se pudo crear la preferencia", e);
    return null;
  }
}

export async function fetchMpPayment(
  accessToken: string,
  mpPaymentId: string,
): Promise<{
  status: string;
  externalReference: string | null;
} | null> {
  const client = new MercadoPagoConfig({ accessToken });
  const pay = new Payment(client);
  try {
    const result = await pay.get({ id: mpPaymentId });
    return {
      status: result.status ?? "unknown",
      externalReference: result.external_reference ?? null,
    };
  } catch (e) {
    console.error("MercadoPago: no se pudo leer el pago", mpPaymentId, e);
    return null;
  }
}

/** Construye el link de wa.me con un mensaje prearmado. */
export function buildWhatsappLink(phone: string, message: string): string {
  const digits = phone.replace(/[^\d]/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

/** Mapeo del status de MP a nuestro enum PaymentStatus. */
export function mapMpStatus(
  mp: string,
): "APPROVED" | "REJECTED" | "REFUNDED" | "CANCELLED" | "PENDING" {
  switch (mp) {
    case "approved":
      return "APPROVED";
    case "rejected":
      return "REJECTED";
    case "refunded":
    case "charged_back":
      return "REFUNDED";
    case "cancelled":
      return "CANCELLED";
    default:
      return "PENDING";
  }
}
