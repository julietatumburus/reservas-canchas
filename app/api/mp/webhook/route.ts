import { NextResponse, after } from "next/server";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { refundMpPayment, fetchMpPayment, mapMpStatus } from "@/lib/payments";
import { getClubMpToken } from "@/lib/mercadopago";
import { sendBookingConfirmedEmails } from "@/lib/email";

// Webhook público de MercadoPago. Recibe notificaciones de cambios de pago,
// consulta el detalle del pago contra la API de MP (con el token del club dueño
// del pago, identificado por ?pid=<Payment.id> en la notification_url) y
// actualiza Payment + Booking en nuestra DB. Nunca confía en el body: el estado
// sale siempre de la API de MP. Si MP_WEBHOOK_SECRET está configurado, verifica la firma HMAC
// (recomendado para producción).

/**
 * Verifica la firma del webhook según el esquema de MercadoPago:
 *   x-signature: ts=<timestamp>,v1=<hex>
 *   x-request-id: <uuid>
 * manifest = `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`
 * v1 = HMAC-SHA256(manifest, secret)
 */
function verifySignature(
  request: Request,
  mpPaymentId: string,
  secret: string,
): boolean {
  const sigHeader = request.headers.get("x-signature");
  const reqIdHeader = request.headers.get("x-request-id");
  if (!sigHeader || !reqIdHeader) return false;

  const parts: Record<string, string> = {};
  for (const piece of sigHeader.split(",")) {
    const [k, v] = piece.split("=").map((s) => s.trim());
    if (k && v) parts[k] = v;
  }
  const ts = parts["ts"];
  const v1 = parts["v1"];
  if (!ts || !v1) return false;

  const manifest = `id:${mpPaymentId};request-id:${reqIdHeader};ts:${ts};`;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(manifest)
    .digest("hex");
  try {
    return crypto.timingSafeEqual(
      Buffer.from(expected, "hex"),
      Buffer.from(v1, "hex"),
    );
  } catch {
    return false;
  }
}

async function handle(ourPaymentId: string | null, mpPaymentId: string | null) {
  if (!ourPaymentId || !mpPaymentId) return;

  const ours = await prisma.payment.findUnique({
    where: { id: ourPaymentId },
    select: { id: true, clubId: true, amountCents: true, currency: true },
  });
  if (!ours) return;

  const token = await getClubMpToken(ours.clubId);
  if (!token) return;

  const pay = await fetchMpPayment(token, mpPaymentId);
  // El pago tiene que ser de esta Payment (evita que alguien "apruebe" una
  // reserva con un pago ajeno).
  if (!pay || pay.externalReference !== ours.id) return;

  const status = mapMpStatus(pay.status);
  // El monto y la moneda tienen que coincidir con lo que cobramos.
  if (status === "APPROVED") {
    const cents = pay.amount === null ? null : Math.round(pay.amount * 100);
    if (cents === null || cents < ours.amountCents || (pay.currency && pay.currency !== ours.currency)) {
      console.warn("MP: pago aprobado con monto/moneda distintos, no se confirma", {
        paymentId: ours.id,
        mpPaymentId,
        esperado: ours.amountCents,
        recibido: cents,
        currency: pay.currency,
      });
      return;
    }
  }

  await prisma.payment.update({
    where: { id: ours.id },
    data: { status, mpPaymentId },
  });

  if (status === "APPROVED") {
    const pendiente = await prisma.booking.findFirst({
      where: { paymentId: ours.id, status: "PENDING" },
      select: { id: true },
    });
    const res = await prisma.booking.updateMany({
      where: { paymentId: ours.id, status: "PENDING" },
      data: { status: "CONFIRMED", proofDeadline: null },
    });
    // Solo en la transición PENDING -> CONFIRMED (MP avisa varias veces).
    if (res.count > 0 && pendiente) {
      after(() => sendBookingConfirmedEmails(pendiente.id));
    }
    if (res.count === 0) {
      const existe = await prisma.booking.count({ where: { paymentId: ours.id } });
      if (existe === 0) {
        // Pagó después de que la reserva venció (o la canceló): se le
        // devuelve la seña automáticamente (idempotente por Payment).
        const r = await refundMpPayment(token, mpPaymentId, `refund-${ours.id}`);
        if (r.ok) {
          await prisma.payment.update({ where: { id: ours.id }, data: { status: "REFUNDED" } });
        }
        console.warn("MP: pago aprobado sin reserva → devolución", {
          paymentId: ours.id,
          mpPaymentId,
          devuelto: r.ok,
        });
      }
    }
  } else if (status === "REJECTED" || status === "CANCELLED") {
    await prisma.booking.deleteMany({
      where: { paymentId: ours.id, status: "PENDING" },
    });
  }
}

export async function POST(request: Request) {
  const pid = new URL(request.url).searchParams.get("pid");
  let mpPaymentId: string | null = null;
  try {
    const body = (await request.json()) as unknown;
    if (body && typeof body === "object") {
      const b = body as {
        type?: string;
        data?: { id?: string | number };
        id?: string | number;
      };
      if (b.type === "payment" && b.data?.id !== undefined)
        mpPaymentId = String(b.data.id);
      else if (b.id !== undefined) mpPaymentId = String(b.id);
    }
  } catch {
    // body inválido -> ignorar
  }

  if (!mpPaymentId) return NextResponse.json({ ok: true });
  const secret = process.env.MP_WEBHOOK_SECRET;
  if (secret && !verifySignature(request, mpPaymentId, secret)) {
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }

  await handle(pid, mpPaymentId);
  return NextResponse.json({ ok: true });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const topic = url.searchParams.get("topic") ?? url.searchParams.get("type");
  const id = url.searchParams.get("id") ?? url.searchParams.get("data.id");
  if (topic !== "payment") return NextResponse.json({ ok: true });

  if (!id) return NextResponse.json({ ok: true });
  const secret = process.env.MP_WEBHOOK_SECRET;
  if (secret && !verifySignature(request, id, secret)) {
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }

  await handle(url.searchParams.get("pid"), id);
  return NextResponse.json({ ok: true });
}
