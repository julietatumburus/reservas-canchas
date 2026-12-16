// Datos de contacto de MiCancha (los del dueño de la plataforma) para la
// landing. Se leen al compilar (la landing es estática): en Coolify marcarlas
// también como "Build Variable".
//   CONTACT_WHATSAPP="5493511234567"   (formato internacional, sin + ni espacios)
//   CONTACT_EMAIL="hola@micancha.website"

export type ContactInfo = { whatsapp: string | null; email: string | null };

export function contactInfo(): ContactInfo {
  // Por defecto, el WhatsApp de MiCancha (se puede pisar con CONTACT_WHATSAPP).
  const wa = (process.env.CONTACT_WHATSAPP || "5493815791046").replace(/\D/g, "");
  const email = (process.env.CONTACT_EMAIL ?? "").trim();
  return {
    whatsapp: wa.length >= 8 ? wa : null,
    email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? email : null,
  };
}

export function waLink(number: string, text: string): string {
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

export function mailLink(email: string, subject: string, body: string): string {
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** Mensaje con el que se abre el WhatsApp desde la landing. */
export const SALUDO_WHATSAPP = "Hola! Quiero saber más de MiCancha 🎾";

/** Link directo a nuestro WhatsApp con el saludo ya escrito. */
export function whatsappUrl(text: string = SALUDO_WHATSAPP): string {
  const { whatsapp } = contactInfo();
  return whatsapp ? waLink(whatsapp, text) : "/contacto";
}
