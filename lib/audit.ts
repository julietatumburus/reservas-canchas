import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";

/** Registra una acción sensible de plataforma (ver /admin/usuarios). */
export async function audit(
  actor: { id?: string | null; email?: string | null },
  action: string,
  target?: { id?: string | null; email?: string | null } | null,
  meta?: Prisma.InputJsonValue,
) {
  await prisma.auditLog.create({
    data: {
      actorId: actor.id ?? null,
      actorEmail: actor.email ?? "?",
      action,
      targetId: target?.id ?? null,
      targetEmail: target?.email ?? null,
      meta: meta ?? undefined,
    },
  });
}
