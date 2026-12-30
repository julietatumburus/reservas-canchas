import Link from "next/link";

/** Pestañas del área del jugador/alumno: Mis turnos · Mis clases. */
export function PlayerTabs({ active }: { active: "turnos" | "clases" }) {
  const cls = (on: boolean) =>
    `rounded-full border px-4 py-1.5 text-sm font-medium ${
      on ? "border-brand-400/40 bg-brand-500/15 text-brand-200" : "border-white/10 text-slate-300 hover:bg-white/5"
    }`;
  return (
    <div className="mb-5 flex gap-2">
      <Link href="/mis-turnos" className={cls(active === "turnos")}>
        Mis turnos
      </Link>
      <Link href="/mis-clases" className={cls(active === "clases")}>
        Mis clases
      </Link>
    </div>
  );
}
