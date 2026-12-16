import { setVapidDetails, sendNotification } from "web-push";
import { prisma } from "@/lib/prisma";

// Web Push (VAPID). Claves: `npx web-push generate-vapid-keys`.
//   NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:...)
// Sin claves, no se envía nada.

let configured: boolean | null = null;
function configure(): boolean {
  if (configured !== null) return configured;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return (configured = false);
  setVapidDetails(process.env.VAPID_SUBJECT || "mailto:notificaciones@example.com", pub, priv);
  return (configured = true);
}

export type PushPayload = { title: string; body: string; url?: string; tag?: string };

/** Envía una notificación a todos los dispositivos de esos usuarios. Nunca tira. */
export async function sendPushToUsers(userIds: string[], payload: PushPayload): Promise<void> {
  if (userIds.length === 0 || !configure()) return;
  const subs = await prisma.pushSubscription.findMany({ where: { userId: { in: userIds } } });
  await Promise.all(
    subs.map(async (s) => {
      try {
        await sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(payload),
          { TTL: 60 * 60 * 24 },
        );
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        // 404/410: el dispositivo se dio de baja → borrar la suscripción.
        if (code === 404 || code === 410) {
          await prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
        } else {
          console.error("[push] error", code, e);
        }
      }
    }),
  );
}
