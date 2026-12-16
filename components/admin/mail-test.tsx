"use client";

import { useActionState } from "react";
import { probarMail, type MailTestState } from "@/app/admin/actions";
import { SubmitButton } from "@/components/ui/submit-button";

export function MailTest({ keyInfo, from }: { keyInfo: string; from: string }) {
  const [state, action] = useActionState<MailTestState, FormData>(probarMail, {});
  return (
    <div className="rounded-2xl border border-white/8 bg-surface/40 p-5">
      <p className="text-sm font-semibold text-white">Diagnóstico de mails</p>
      <p className="mt-1 text-xs text-slate-400">
        RESEND_API_KEY: <span className="font-mono text-slate-200">{keyInfo}</span> · EMAIL_FROM:{" "}
        <span className="font-mono text-slate-200">{from}</span>
      </p>
      <form action={action} className="mt-3">
        <SubmitButton
          pendingText="Enviando…"
          className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10"
        >
          Enviarme un mail de prueba
        </SubmitButton>
      </form>
      {state.msg && (
        <p
          className={`mt-3 rounded-lg border px-3 py-2 text-sm ${
            state.ok
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
              : "border-red-500/30 bg-red-500/10 text-red-300"
          }`}
        >
          {state.msg}
        </p>
      )}
    </div>
  );
}
