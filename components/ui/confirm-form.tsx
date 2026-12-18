"use client";

import { useRef, useState, type ReactNode } from "react";

/**
 * <form> que, antes de ejecutar una acción destructiva, abre un modal de
 * confirmación con el estilo de la app (en lugar del confirm() del navegador).
 * `message`: "¿Pregunta? Detalle opcional." — lo que va hasta el "?" es el título.
 */
export function ConfirmForm({
  action,
  message,
  confirmLabel = "Sí, confirmar",
  className,
  children,
}: {
  action: (fd: FormData) => void | Promise<void>;
  message: string;
  confirmLabel?: string;
  className?: string;
  children: ReactNode;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const confirmed = useRef(false);
  const [open, setOpen] = useState(false);

  const q = message.indexOf("?");
  const title = q >= 0 ? message.slice(0, q + 1) : message;
  const detail = q >= 0 ? message.slice(q + 1).trim() : "";

  function confirmar() {
    confirmed.current = true;
    setOpen(false);
    formRef.current?.requestSubmit();
  }

  return (
    <>
      <form
        ref={formRef}
        action={action}
        className={className}
        onSubmit={(e) => {
          if (confirmed.current) {
            confirmed.current = false;
            return;
          }
          e.preventDefault();
          setOpen(true);
        }}
      >
        {children}
      </form>
      {open && (
        <ConfirmModal
          title={title}
          detail={detail}
          confirmLabel={confirmLabel}
          onConfirm={confirmar}
          onCancel={() => setOpen(false)}
        />
      )}
    </>
  );
}

export function ConfirmModal({
  title,
  detail,
  confirmLabel = "Sí, confirmar",
  cancelLabel = "No, volver",
  onConfirm,
  onCancel,
}: {
  title: string;
  detail?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/60 p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] backdrop-blur-[2px] sm:items-center"
      onClick={onCancel}
      onKeyDown={(e) => e.key === "Escape" && onCancel()}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-white/10 bg-bg-soft p-5 text-left shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-500/15 text-lg text-red-300">
            !
          </span>
          <div className="min-w-0">
            <p className="text-base font-semibold text-white">{title}</p>
            {detail && <p className="mt-1 text-sm text-slate-400">{detail}</p>}
          </div>
        </div>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            autoFocus
            onClick={onCancel}
            className="rounded-xl border border-white/15 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/5"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-xl bg-red-500/90 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-500"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
