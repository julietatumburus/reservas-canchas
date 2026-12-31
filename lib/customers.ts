import { prisma } from "@/lib/prisma";

export type PersonaLite = {
  id: string;
  name: string;
  phone: string | null;
  type: "ALUMNO" | "JUGADOR";
  discountPct?: number | null;
  privatePriceCents?: number | null;
};

export const digits = (s: string | null | undefined) => {
  const d = (s ?? "").replace(/\D/g, "");
  return d.length > 0 ? d : null;
};

/**
 * Devuelve el id del alumno/jugador para una reserva cargada por el club.
 * - Si vino un `customerId` del buscador (y es de este club), se usa ese.
 * - Si no, busca por teléfono o por nombre exacto para no duplicar.
 * - Si no existe, lo da de alta como ALUMNO.
 */
export async function resolveCustomer(input: {
  clubId: string;
  customerId?: string | null;
  name: string;
  phone?: string | null;
}): Promise<string | null> {
  const name = input.name.trim().replace(/\s+/g, " ").slice(0, 80);
  if (name.length < 2) return null;
  const phone = input.phone?.trim().slice(0, 30) || null;
  const phoneDigits = digits(phone);

  if (input.customerId) {
    const c = await prisma.customer.findFirst({
      where: { id: input.customerId, clubId: input.clubId },
      select: { id: true, phone: true },
    });
    if (c) {
      if (phone && !c.phone) {
        await prisma.customer.update({ where: { id: c.id }, data: { phone, phoneDigits } });
      }
      return c.id;
    }
  }

  // Mismo teléfono = misma persona. Por nombre solo si hay un único alumno
  // con ese nombre (no se vincula a un jugador ni se adivina entre dos "Juan").
  let existing: { id: string } | null = null;
  if (phoneDigits) {
    existing = await prisma.customer.findFirst({
      where: { clubId: input.clubId, phoneDigits },
      select: { id: true },
    });
  }
  if (!existing) {
    const porNombre = await prisma.customer.findMany({
      where: { clubId: input.clubId, type: "ALUMNO", name: { equals: name, mode: "insensitive" } },
      select: { id: true, phone: true },
      take: 2,
    });
    // Si cargó otro teléfono, es otra persona con el mismo nombre.
    if (porNombre.length === 1 && (!phoneDigits || !porNombre[0].phone)) existing = porNombre[0];
  }
  if (existing) return existing.id;

  const created = await prisma.customer.create({
    data: { clubId: input.clubId, type: "ALUMNO", name, phone, phoneDigits },
    select: { id: true },
  });
  return created.id;
}

/**
 * Quien se da de alta y entra/reserva en el club queda como JUGADOR (uno por
 * cuenta). Los alumnos son otra cosa: los carga el club para sus clases.
 */
export async function upsertJugador(input: {
  clubId: string;
  userId: string;
  name?: string | null;
  email?: string | null;
}): Promise<string> {
  const { clubId, userId } = input;
  const email = input.email?.trim().toLowerCase() || null;
  const name = (input.name?.trim() || email?.split("@")[0] || "Jugador").slice(0, 80);
  // Si el club ya lo había cargado con ese mail (ej. un alumno), se usa esa
  // ficha en vez de crear otra. Los mails de las cuentas están verificados.
  if (email) {
    const ya = await prisma.customer.findUnique({ where: { clubId_userId: { clubId, userId } }, select: { id: true } });
    if (ya) return ya.id;
    const cargado = await prisma.customer.findFirst({
      where: { clubId, userId: null, email: { equals: email, mode: "insensitive" } },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    if (cargado) {
      const count = await prisma.customer
        .updateMany({ where: { id: cargado.id, userId: null }, data: { userId } })
        .then((r) => r.count, () => 0);
      if (count === 1) return cargado.id;
    }
  }
  const c = await prisma.customer.upsert({
    where: { clubId_userId: { clubId, userId } },
    create: { clubId, userId, type: "JUGADOR", name, email },
    update: {},
    select: { id: true },
  });
  return c.id;
}

/** Búsqueda para el selector (nombre o teléfono). */
export async function searchCustomers(clubId: string, q: string): Promise<PersonaLite[]> {
  const term = q.trim().slice(0, 60);
  const d = digits(term);
  const rows = await prisma.customer.findMany({
    where: {
      clubId,
      ...(term
        ? {
            OR: [
              { name: { contains: term, mode: "insensitive" } },
              ...(d && d.length >= 3 ? [{ phoneDigits: { contains: d } }] : []),
            ],
          }
        : {}),
    },
    select: { id: true, name: true, phone: true, type: true, discountPct: true, privatePriceCents: true },
    orderBy: { updatedAt: "desc" },
    take: 8,
  });
  return rows;
}

/**
 * Une la cuenta con las fichas que los clubes cargaron con su mail (solo en
 * clubes donde todavía no tiene ficha). Así el alumno que se registra solo ve
 * sus clases sin necesidad de la invitación.
 */
export async function vincularPorEmail(userId: string, email: string | null | undefined) {
  const e = email?.trim().toLowerCase();
  if (!e) return;
  const [mias, cargadas] = await Promise.all([
    prisma.customer.findMany({ where: { userId }, select: { clubId: true } }),
    prisma.customer.findMany({
      where: { userId: null, email: { equals: e, mode: "insensitive" } },
      orderBy: { createdAt: "asc" },
      select: { id: true, clubId: true },
    }),
  ]);
  const conFicha = new Set(mias.map((m) => m.clubId));
  for (const c of cargadas) {
    if (conFicha.has(c.clubId)) continue;
    conFicha.add(c.clubId);
    await prisma.customer.updateMany({ where: { id: c.id, userId: null }, data: { userId } }).catch(() => {});
  }
}
