"use client";

import { useState, useTransition } from "react";

type Res = { error?: string; url?: string; emailEnviado?: boolean };

/** Tarjeta "Invitar a la app" del perfil del alumno: email y/o link para WhatsApp. */
export function InvitarAlumno({
  slug,
  id,
  name,
  email,
  phoneDigits,
  invitadoEl,
  action,
}: {
  slug: string;
  id: string;
  name: string;
  email: string;
  phoneDigits: string | null;
  invitadoEl: string | null;
  action: (fd: FormData) => Promise<Res>;
}) {
  const [mail, setMail] = useState(email);
  const [res, setRes] = useState<Res | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [pending, start] = useTransition();

  function invitar(enviarEmail: boolean) {
    const fd = new FormData();
    fd.set("slug", slug);
    fd.set("id", id);
    fd.set("email", mail);
    fd.set("enviarEmail", enviarEmail ? "1" : "0");
    setCopiado(false);
    start(async () => setRes(await action(fd)));
  }

  const texto = res?.url
    ? `Hola ${name.split(" ")[0]}! Te invito a MiCancha para que veas tu pack y tus clases: ${res.url}`
    : "";

  return (
    <div>
      <p className="text-sm text-slate-400">
        Le llega un link para entrar (con Google o creando su cuenta) y ver su pack del mes, las clases que le quedan, sus
        pagos y su asistencia.
      </p>
      {invitadoEl && !res && <p className="mt-1 text-xs text-slate-500">Última invitación: {invitadoEl}. Si generás otra, la anterior deja de andar.</p>}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          type="email"
          value={mail}
          onChange={(e) => setMail(e.target.value)}
          placeholder="Email del alumno (opcional)"
          className="w-full rounded-xl border border-white/15 bg-surface px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none"
        />
        <button
          type="button"
          disabled={pending || !mail}
          onClick={() => invitar(true)}
          className="shrink-0 rounded-xl bg-gradient-to-r from-brand-400 to-accent-400 px-4 py-2.5 text-sm font-semibold text-[#06121f] disabled:opacity-50"
        >
          {pending ? "Generando…" : "Enviar por email"}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => invitar(false)}
          className="shrink-0 rounded-xl border border-white/15 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/5 disabled:opacity-50"
        >
          Solo generar link
        </button>
      </div>

      {res?.error && <p className="mt-2 text-sm text-red-300">{res.error}</p>}
      {res?.url && (
        <div className="mt-3 rounded-xl border border-emerald-400/20 bg-emerald-500/5 p-3">
          <p className="text-sm text-emerald-200">
            {res.emailEnviado ? "✓ Invitación enviada por email." : "✓ Link listo."} También podés mandárselo:
          </p>
          <p className="mt-2 break-all rounded-lg bg-black/20 px-3 py-2 font-mono text-xs text-slate-300">{res.url}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(res.url!);
                setCopiado(true);
              }}
              className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/5"
            >
              {copiado ? "✓ Copiado" : "Copiar link"}
            </button>
            <a
              href={`https://wa.me/${phoneDigits ?? ""}?text=${encodeURIComponent(texto)}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-emerald-400/30 px-3 py-1.5 text-xs text-emerald-200 hover:bg-emerald-500/10"
            >
              Mandar por WhatsApp
            </a>
          </div>
          <p className="mt-2 text-xs text-slate-500">Vence en 30 días y sirve una sola vez.</p>
        </div>
      )}
    </div>
  );
}
