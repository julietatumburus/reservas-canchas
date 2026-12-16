// Datos de contacto de MiCancha (los del dueño de la plataforma) para la
// landing. Se leen al compilar (la landing es estática): en Coolify marcarlas
// también como "Build Variable".
//   CONTACT_WHATSAPP="5493511234567"   (formato internacional, sin + ni espacios)
//   CONTACT_EMAIL="hola@micancha.website"

export type ContactInfo = { whatsapp: string | null; email: string | null };

export function contactInfo(): ContactInfo {
  const wa = (process.env.CONTACT_WHATSAPP ?? "").replace(/\D/g, "");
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
