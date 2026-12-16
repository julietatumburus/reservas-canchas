"use server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendPushToUsers } from "@/lib/push";

type SubJSON = { endpoint?: string; keys?: { p256dh?: string; auth?: string } };

/** Guarda la suscripción push de este dispositivo para el usuario logueado. */
export async function guardarSuscripcionPush(sub: SubJSON, userAgent?: string) {
  const session = await auth();
  if (!session?.user) return { error: "Sin sesión." };
  const endpoint = sub.endpoint;
  const p256dh = sub.keys?.p256dh;
  const authKey = sub.keys?.auth;
  if (!endpoint || !p256dh || !authKey || !endpoint.startsWith("https://")) {
    return { error: "Suscripción inválida." };
  }
  await prisma.pushSubscription.upsert({
    where: { endpoint },
    update: { userId: session.user.id, p256dh, auth: authKey, userAgent: userAgent?.slice(0, 300) },
    create: { userId: session.user.id, endpoint, p256dh, auth: authKey, userAgent: userAgent?.slice(0, 300) },
  });
  return {};
}

export async function borrarSuscripcionPush(endpoint: string) {
  const session = await auth();
  if (!session?.user) return;
  await prisma.pushSubscription.deleteMany({ where: { endpoint, userId: session.user.id } });
}

export async function enviarPushDePrueba() {
  const session = await auth();
  if (!session?.user) return;
  await sendPushToUsers([session.user.id], {
    title: "¡Notificaciones activadas! 🎾",
    body: "Te vamos a avisar acá cada vez que entre una reserva.",
    url: "/",
  });
}
