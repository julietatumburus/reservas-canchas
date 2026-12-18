"use client";

import { useActionState, useEffect, useRef } from "react";
import { solicitarInformacion } from "@/app/(marketing)/contacto/actions";
import { waLink, mailLink, SALUDO_WHATSAPP, type ContactInfo } from "@/lib/contact";

const input =
  "w-full rounded-xl border border-white/15 bg-surface px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-slate-400">{label}</span>
      {children}
    </label>
  );
}

export function ContactForm({ contact }: { contact?: ContactInfo }) {
  const [state, action, pending] = useActionState(solicitarInformacion, {});
  // Anti-bots: cuánto tardó en completar (los robots envían al instante y sin JS).
  const mountedAt = useRef(0);
  useEffect(() => {
    mountedAt.current = Date.now();
  }, []);

  // Enviado: lo llevamos directo a nuestro WhatsApp con la consulta ya escrita.
  const waUrl =
    state.ok && contact?.whatsapp
      ? waLink(contact.whatsapp, state.resumen ?? SALUDO_WHATSAPP)
      : null;
  useEffect(() => {
    if (!waUrl) return;
    const t = setTimeout(() => {
      window.location.href = waUrl;
    }, 1200);
    return () => clearTimeout(t);
  }, [waUrl]);

  if (state.ok) {
    const texto = state.resumen ?? SALUDO_WHATSAPP;
    return (
      <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-6 text-center">
        <p className="text-lg font-semibold text-white">¡Gracias! 🎾</p>
        <p className="mt-2 text-sm text-slate-300">
          Recibimos tu consulta.{" "}
          {waUrl
            ? "Te estamos llevando a WhatsApp para seguir la charla…"
            : "Te vamos a contactar a la brevedad."}
        </p>
        {(contact?.whatsapp || contact?.email) && (
          <div className="mt-5 flex flex-col justify-center gap-2 sm:flex-row">
            {contact.whatsapp && (
              <a
                href={waLink(contact.whatsapp, texto)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#25D366] px-5 py-3 text-sm font-semibold text-[#06121f] hover:brightness-105"
              >
                <WhatsappIcon /> Seguir por WhatsApp
              </a>
            )}
            {contact.email && (
              <a
                href={mailLink(contact.email, "Quiero sumar mi club a MiCancha", texto)}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 px-5 py-3 text-sm font-semibold text-white hover:bg-white/5"
              >
                ✉️ Mandar mail
              </a>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <form
      action={action}
      className="space-y-3"
      onSubmit={(e) => {
        const el = e.currentTarget.elements.namedItem("elapsed") as HTMLInputElement | null;
        if (el && mountedAt.current) el.value = String(Date.now() - mountedAt.current);
      }}
    >
      {/* Honeypot: invisible para personas. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      <input type="hidden" name="elapsed" defaultValue="" />

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Tu nombre">
          <input name="name" required autoComplete="name" placeholder="Juan Pérez" className={input} />
        </Field>
        <Field label="Nombre del club">
          <input name="club" required placeholder="Club La Quinta" className={input} />
        </Field>
        <Field label="Ciudad">
          <input name="city" autoComplete="address-level2" placeholder="Córdoba" className={input} />
        </Field>
        <Field label="Cantidad de canchas">
          <input name="courts" type="number" min={1} max={200} placeholder="4" className={input} />
        </Field>
        <Field label="WhatsApp / teléfono">
          <input name="phone" type="tel" required autoComplete="tel" placeholder="11 5555 5555" className={input} />
        </Field>
        <Field label="Email">
          <input name="email" type="email" required autoComplete="email" placeholder="tu@email.com" className={input} />
        </Field>
      </div>
      <Field label="¿Qué te interesa? (opcional)">
        <textarea
          name="message"
          rows={3}
          placeholder="Ej.: quiero cobrar señas online y manejar turnos fijos"
          className={input + " resize-none"}
        />
      </Field>

      {state.error && (
        <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {state.error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-400 to-accent-400 px-4 py-3 text-sm font-semibold text-[#06121f] disabled:cursor-wait disabled:opacity-70"
      >
        {pending && (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
        )}
        {pending ? "Enviando…" : contact?.whatsapp ? "Enviar por WhatsApp" : "Solicitar información"}
      </button>
    </form>
  );
}

export function WhatsappIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M17.47 14.38c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.67.15-.2.3-.77.96-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.25-.46-2.38-1.47-.88-.79-1.47-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.6-.92-2.2-.24-.58-.48-.5-.67-.5h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.22 3.08.15.2 2.1 3.2 5.08 4.49.71.3 1.27.49 1.7.63.72.23 1.37.2 1.88.12.57-.09 1.75-.72 2-1.4.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35M12.05 21.5h-.01a9.4 9.4 0 0 1-4.8-1.32l-.34-.2-3.57.94.95-3.48-.22-.36a9.43 9.43 0 0 1-1.45-5.03c0-5.2 4.24-9.44 9.45-9.44 2.52 0 4.9.99 6.68 2.77a9.38 9.38 0 0 1 2.76 6.68c0 5.21-4.24 9.44-9.45 9.44m8.04-17.48A11.3 11.3 0 0 0 12.05.7C5.78.7.68 5.8.68 12.06c0 2 .52 3.96 1.52 5.68L.58 23.7l6.1-1.6a11.33 11.33 0 0 0 5.37 1.37h.01c6.26 0 11.36-5.1 11.36-11.37 0-3.03-1.18-5.89-3.33-8.03" />
    </svg>
  );
}
