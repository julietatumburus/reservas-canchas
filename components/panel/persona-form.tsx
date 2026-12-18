"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

type Result = { error?: string };

const inputClass =
  "w-full rounded-xl border border-white/15 bg-surface px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none";
const labelClass = "flex flex-col gap-1 text-xs font-medium text-slate-400";

/** Alta o edición de un alumno/jugador. */
export function PersonaForm({
  slug,
  action,
  persona,
  submitLabel,
  onDone,
}: {
  slug: string;
  action: (fd: FormData) => Promise<Result>;
  persona?: { id: string; name: string; phone: string; email: string; notes: string };
  submitLabel: string;
  onDone?: () => void;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [pending, start] = useTransition();

  function onSubmit(fd: FormData) {
    setError(null);
    setOk(false);
    start(async () => {
      const res = await action(fd);
      if (res?.error) return setError(res.error);
      setOk(true);
      if (!persona) formRef.current?.reset();
      router.refresh();
      onDone?.();
    });
  }

  return (
    <form ref={formRef} action={onSubmit} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="slug" value={slug} />
      {persona && <input type="hidden" name="id" value={persona.id} />}
      <label className={labelClass + " sm:col-span-2"}>
        Nombre y apellido
        <input name="name" required minLength={2} maxLength={80} defaultValue={persona?.name} className={inputClass} />
      </label>
      <label className={labelClass}>
        Teléfono (opcional)
        <input name="phone" type="tel" inputMode="tel" maxLength={30} defaultValue={persona?.phone} placeholder="381 555 5555" className={inputClass} />
      </label>
      <label className={labelClass}>
        Email (opcional)
        <input name="email" type="email" maxLength={120} defaultValue={persona?.email} className={inputClass} />
      </label>
      <label className={labelClass + " sm:col-span-2"}>
        Notas (opcional)
        <textarea
          name="notes"
          rows={2}
          maxLength={500}
          defaultValue={persona?.notes}
          placeholder="Nivel, horarios que prefiere, mano hábil…"
          className={inputClass + " resize-none"}
        />
      </label>
      {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300 sm:col-span-2">{error}</p>}
      {ok && <p className="rounded-lg bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300 sm:col-span-2">✓ Guardado.</p>}
      <div className="sm:col-span-2">
        <button
          type="submit"
          disabled={pending}
          className="w-full rounded-xl bg-gradient-to-r from-brand-400 to-accent-400 px-5 py-2.5 text-sm font-semibold text-[#06121f] disabled:opacity-60 sm:w-auto"
        >
          {pending ? "Guardando…" : submitLabel}
        </button>
      </div>
    </form>
  );
}
