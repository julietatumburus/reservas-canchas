"use client";

import { useActionState, useState } from "react";
import { subirLogo, borrarLogo, type LogoState } from "@/app/club/[slug]/panel/actions";
import { SubmitButton } from "@/components/ui/submit-button";
import { ConfirmForm } from "@/components/ui/confirm-form";

export function LogoForm({ slug, logoUrl, clubName }: { slug: string; logoUrl: string | null; clubName: string }) {
  const [state, action] = useActionState<LogoState, FormData>(subirLogo, {});
  const [preview, setPreview] = useState<string | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);
  const shown = preview ?? logoUrl;

  return (
    <div className="max-w-md rounded-2xl border border-white/8 bg-surface/50 p-5">
      <p className="text-sm font-semibold text-white">Logo del club</p>
      <p className="mt-1 text-xs text-slate-400">
        Se muestra en tu página de reservas. PNG, JPG o WEBP de hasta 2 MB; ideal cuadrado.
      </p>

      <div className="mt-4 flex items-center gap-4">
        <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-2xl border border-white/10 bg-white/5">
          {shown ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shown} alt={`Logo de ${clubName}`} className="h-full w-full object-cover" />
          ) : (
            <span className="text-2xl font-bold text-slate-500">{clubName.charAt(0).toUpperCase()}</span>
          )}
        </div>

        <form action={action} className="flex flex-1 flex-col gap-2">
          <input type="hidden" name="slug" value={slug} />
          <input
            type="file"
            name="logo"
            required
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              setClientError(null);
              const f = e.target.files?.[0];
              if (!f) return setPreview(null);
              if (f.size > 2 * 1024 * 1024) {
                setClientError("La imagen pesa más de 2 MB.");
                e.target.value = "";
                return setPreview(null);
              }
              setPreview(URL.createObjectURL(f));
            }}
            className="block w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-xs file:font-medium file:text-white hover:file:bg-white/15"
          />
          <SubmitButton
            pendingText="Subiendo…"
            className="self-start rounded-lg bg-gradient-to-r from-brand-400 to-accent-400 px-4 py-2 text-xs font-semibold text-[#06121f]"
          >
            Guardar logo
          </SubmitButton>
        </form>
      </div>

      {(clientError || state.error) && (
        <p className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {clientError ?? state.error}
        </p>
      )}
      {state.ok && !preview && (
        <p className="mt-3 text-xs text-emerald-300">✓ Logo actualizado.</p>
      )}

      {logoUrl && (
        <ConfirmForm action={borrarLogo} message="¿Quitar el logo del club?" className="mt-3">
          <input type="hidden" name="slug" value={slug} />
          <SubmitButton pendingText="Quitando…" className="text-xs text-red-300 hover:underline">
            Quitar logo
          </SubmitButton>
        </ConfirmForm>
      )}
    </div>
  );
}
