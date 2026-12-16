"use client";

import { useFormStatus } from "react-dom";

/**
 * Botón de submit para forms con server actions: mientras el form se envía
 * muestra un spinner, cambia el texto y se deshabilita (evita doble envío).
 */
export function SubmitButton({
  children,
  pendingText = "Guardando…",
  className = "",
}: {
  children: React.ReactNode;
  pendingText?: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className={`inline-flex items-center justify-center gap-2 disabled:cursor-wait disabled:opacity-70 ${className}`}
    >
      {pending && (
        <span
          aria-hidden
          className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      )}
      {pending ? pendingText : children}
    </button>
  );
}
