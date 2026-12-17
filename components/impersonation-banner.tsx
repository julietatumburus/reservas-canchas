"use client";

import { useSyncExternalStore } from "react";
import { dejarDeSuplantar } from "@/app/admin/user-actions";

// Banner fijo mientras el superadmin está "entrando como" otro usuario. Lee una
// cookie no sensible (solo el email suplantado); la autorización real vive en
// el JWT. Así no hace falta leer la sesión en el layout raíz (queda estático).

function leerCookie(): string {
  const m = document.cookie.match(/(?:^|;\s*)mc_imp=([^;]*)/);
  return m ? decodeURIComponent(m[1]!) : "";
}

export function ImpersonationBanner() {
  const email = useSyncExternalStore(
    () => () => {},
    leerCookie,
    () => "",
  );
  if (!email) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-[100] border-t border-amber-400/40 bg-amber-400 px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)] text-[#1a1d24] shadow-2xl">
      <form
        action={dejarDeSuplantar}
        className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 text-sm"
      >
        <span>
          👀 Estás viendo MiCancha como <strong>{email}</strong>. Todo lo que hagas queda a su nombre.
        </span>
        <button className="rounded-lg bg-[#1a1d24] px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-black">
          Volver a mi cuenta
        </button>
      </form>
    </div>
  );
}
