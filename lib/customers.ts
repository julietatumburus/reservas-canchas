import { prisma } from "@/lib/prisma";

export type PersonaLite = {
  id: string;
  name: string;
  phone: string | null;
  type: "ALUMNO" | "JUGADOR";
  usaApp?: boolean;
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

  const existing =
    (phoneDigits &&
      (await prisma.customer.findFirst({
        where: { clubId: input.clubId, phoneDigits },
        select: { id: true },
      }))) ||
    (await prisma.customer.findFirst({
      where: { clubId: input.clubId, name: { equals: name, mode: "insensitive" } },
      select: { id: true, phone: true },
      orderBy: { updatedAt: "desc" },
    }));
  if (existing) return existing.id;

  const created = await prisma.customer.create({
    data: { clubId: input.clubId, type: "ALUMNO", name, phone, phoneDigits },
    select: { id: true },
  });
  return created.id;
}

/**
 * El jugador que entra o reserva online queda en la base del club (uno por
 * cuenta). Si ya estaba cargado como alumno (mismo email, o un único alumno
 * con el mismo nombre) se une a esa ficha en lugar de duplicarlo.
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

  const mine = await prisma.customer.findUnique({
    where: { clubId_userId: { clubId, userId } },
    select: { id: true },
  });
  if (mine) return mine.id;

  // ¿Ya era alumno del club? Unir por email; si no, por nombre (solo si hay uno).
  let alumno =
    email &&
    (await prisma.customer.findFirst({
      where: { clubId, userId: null, email: { equals: email, mode: "insensitive" } },
      select: { id: true },
    }));
  if (!alumno && input.name?.trim()) {
    const porNombre = await prisma.customer.findMany({
      where: { clubId, userId: null, name: { equals: input.name.trim(), mode: "insensitive" } },
      select: { id: true },
      take: 2,
    });
    if (porNombre.length === 1) alumno = porNombre[0];
  }
  if (alumno) {
    const linked = await prisma.customer.updateMany({
      where: { id: alumno.id, userId: null },
      data: { userId, ...(email ? { email } : {}) },
    });
    if (linked.count === 1) return alumno.id;
  }

  try {
    const c = await prisma.customer.create({
      data: { clubId, userId, type: "JUGADOR", name, email },
      select: { id: true },
    });
    return c.id;
  } catch {
    // Carrera: otra request lo creó recién.
    const again = await prisma.customer.findUnique({
      where: { clubId_userId: { clubId, userId } },
      select: { id: true },
    });
    if (!again) throw new Error("No se pudo registrar el jugador");
    return again.id;
  }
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
    select: { id: true, name: true, phone: true, type: true, userId: true },
    orderBy: { updatedAt: "desc" },
    take: 8,
  });
  return rows.map(({ userId, ...r }) => ({ ...r, usaApp: !!userId }));
}
