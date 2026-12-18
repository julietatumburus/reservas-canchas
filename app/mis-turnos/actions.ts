"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { getClubMpToken } from "@/lib/mercadopago";
import { refundMpPayment } from "@/lib/payments";
import { audit } from "@/lib/audit";
import { formatCents } from "@/lib/slots";
import { hit, HOUR } from "@/lib/rate-limit";
import { CANCEL_LIMIT_HOURS, jugadorPuedeCancelar } from "@/lib/cancel-policy";

export type CancelarResult = { error?: string; aviso?: string };

/**
 * El jugador cancela un turno propio. Solo hasta CANCEL_LIMIT_HOURS antes:
 * si pagó seña por Mercado Pago se le devuelve automáticamente. Más tarde,
 * solo el club puede liberar el turno (y la seña no se devuelve).
 */
export async function cancelarMiTurno(formData: FormData): Promise<CancelarResult> {
  const session = await auth();
  if (!session?.user) return { error: "Iniciá sesión de nuevo." };
  if (!hit(`cancel:${session.user.id}`, 20, HOUR)) {
    return { error: "Demasiados intentos. Probá en un rato." };
  }

  const id = String(formData.get("id") ?? "");
  const booking = await prisma.booking.findFirst({
    where: { id, userId: session.user.id },
    select: {
      id: true,
      clubId: true,
      startTime: true,
      payment: { select: { id: true, status: true, amountCents: true, mpPaymentId: true } },
    },
  });
  if (!booking) return { error: "No encontramos el turno." };
  if (!jugadorPuedeCancelar(booking.startTime)) {
    return {
      error: `Faltan menos de ${CANCEL_LIMIT_HOURS} horas: ya no se puede cancelar desde la app. Escribile al club.`,
    };
  }

  let aviso: string | undefined;
  const pago = booking.payment;
  if (pago?.status === "APPROVED") {
    // Seña confirmada a mano (transferencia, efectivo): la devuelve el club.
    if (!pago.mpPaymentId) {
      return { error: "Tu seña la registró el club a mano: escribile al club para cancelar." };
    }
    const token = await getClubMpToken(booking.clubId);
    const r = token
      ? await refundMpPayment(token, pago.mpPaymentId, `refund-${pago.id}`)
      : { ok: false as const, error: "sin token" };
    if (!r.ok) {
      return {
        error: "No pudimos devolver la seña automáticamente. El turno sigue reservado: escribile al club.",
      };
    }
    await prisma.payment.update({ where: { id: pago.id }, data: { status: "REFUNDED" } });
    aviso = `Turno cancelado. Te devolvimos ${formatCents(pago.amountCents)} a tu Mercado Pago (puede tardar unos días en verse).`;
    after(() =>
      audit(session.user, "DEPOSIT_REFUND", null, {
        clubId: booking.clubId,
        bookingId: booking.id,
        paymentId: pago.id,
        amountCents: pago.amountCents,
        via: "mp",
        by: "player",
      }),
    );
  }

  // deleteMany: si el club lo liberó en el mismo momento, no falla.
  await prisma.booking.deleteMany({ where: { id: booking.id, userId: session.user.id } });
  revalidatePath("/mis-turnos");
  return { aviso: aviso ?? "Turno cancelado." };
}
