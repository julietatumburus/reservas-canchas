import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";

// Invitaciones de un solo uso para dar de alta un club. El link lleva el token
// en claro; en la DB solo queda su hash.

const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

export async function createClubInvite(createdBy: string, note: string | null, days = 14) {
  const token = crypto.randomBytes(24).toString("base64url");
  const invite = await prisma.clubInvite.create({
    data: {
      tokenHash: sha(token),
      note,
      createdBy,
      expires: new Date(Date.now() + days * 24 * 60 * 60 * 1000),
    },
  });
  return { token, invite };
}

/** Invitación vigente (sin usar y sin vencer) para ese token, o null. */
export async function findValidInvite(token: string | undefined | null) {
  if (!token || token.length > 100) return null;
  return prisma.clubInvite.findFirst({
    where: { tokenHash: sha(token), usedAt: null, expires: { gt: new Date() } },
  });
}

/** Marca la invitación como usada; false si ya se usó / venció (carrera). */
export async function consumeInvite(token: string, userEmail: string): Promise<boolean> {
  const { count } = await prisma.clubInvite.updateMany({
    where: { tokenHash: sha(token), usedAt: null, expires: { gt: new Date() } },
    data: { usedAt: new Date(), usedBy: userEmail },
  });
  return count === 1;
}
