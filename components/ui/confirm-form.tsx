"use client";

import type { ReactNode } from "react";

/** <form> que pide confirmación antes de ejecutar una acción destructiva. */
export function ConfirmForm({
  action,
  message,
  className,
  children,
}: {
  action: (fd: FormData) => void | Promise<void>;
  message: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <form
      action={action}
      className={className}
      onSubmit={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </form>
  );
}
