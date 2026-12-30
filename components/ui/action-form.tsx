"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";

/**
 * Form para server actions que devuelven `{ error? }`: muestra el error o un
 * "Guardado", refresca la página y (si `reset`) vuelve a montar los campos.
 */
export function ActionForm({
  action,
  children,
  submitLabel,
  pendingLabel = "Guardando…",
  okText = "✓ Guardado.",
  reset = false,
  className = "",
  buttonClass = "w-full rounded-xl bg-gradient-to-r from-brand-400 to-accent-400 px-5 py-3 text-sm font-semibold text-[#06121f] disabled:opacity-60 sm:w-auto sm:py-2.5",
  footerClass = "",
  onOk,
}: {
  action: (fd: FormData) => Promise<{ error?: string } | void>;
  children: ReactNode;
  submitLabel: string;
  pendingLabel?: string;
  okText?: string;
  reset?: boolean;
  className?: string;
  buttonClass?: string;
  footerClass?: string;
  onOk?: () => void;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [key, setKey] = useState(0);
  const [pending, start] = useTransition();

  function onSubmit(fd: FormData) {
    setError(null);
    setOk(false);
    start(async () => {
      const res = await action(fd);
      if (res && res.error) return setError(res.error);
      setOk(true);
      if (reset) setKey((k) => k + 1);
      onOk?.();
      router.refresh();
    });
  }

  return (
    <form action={onSubmit} className={className}>
      <div key={key} className="contents">
        {children}
      </div>
      <div className={`flex flex-wrap items-center gap-3 ${footerClass}`}>
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? pendingLabel : submitLabel}
        </button>
        {error && <p className="text-sm text-red-300">{error}</p>}
        {ok && !error && <p className="text-sm text-emerald-300">{okText}</p>}
      </div>
    </form>
  );
}
