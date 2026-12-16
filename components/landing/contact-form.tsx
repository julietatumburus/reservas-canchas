"use client";

import { useActionState } from "react";
import { solicitarInformacion } from "@/app/(marketing)/contacto/actions";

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

export function ContactForm() {
  const [state, action, pending] = useActionState(solicitarInformacion, {});

  if (state.ok) {
    return (
      <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-6 text-center">
        <p className="text-lg font-semibold text-white">¡Gracias! 🎾</p>
        <p className="mt-2 text-sm text-slate-300">
          Recibimos tu consulta. Te vamos a contactar a la brevedad por WhatsApp o mail.
        </p>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-3">
      {/* Honeypot: invisible para personas. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />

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
        {pending ? "Enviando…" : "Solicitar información"}
      </button>
    </form>
  );
}
