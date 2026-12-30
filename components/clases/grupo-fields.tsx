export const inputClass =
  "w-full rounded-xl border border-white/15 bg-surface px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none";
export const labelClass = "flex flex-col gap-1 text-xs font-medium text-slate-400";

/** Campos del grupo (alta y edición). */
export function GrupoFields({
  g,
}: {
  g?: { name: string; sport: string; instructor: string | null; capacity: number | null; notes: string | null };
}) {
  return (
    <>
      <label className={labelClass + " sm:col-span-2"}>
        Nombre del grupo
        <input name="name" required minLength={2} maxLength={60} defaultValue={g?.name} placeholder="Ej. Adultos 17:30 · Adolescentes" className={inputClass} />
      </label>
      <label className={labelClass}>
        Deporte
        <select name="sport" defaultValue={g?.sport ?? "PADEL"} className={inputClass}>
          <option value="PADEL">Pádel</option>
          <option value="TENIS">Tenis</option>
          <option value="FUTBOL">Fútbol</option>
          <option value="OTRO">Otro</option>
        </select>
      </label>
      <label className={labelClass}>
        Profe (opcional)
        <input name="instructor" maxLength={60} defaultValue={g?.instructor ?? ""} className={inputClass} />
      </label>
      <label className={labelClass}>
        Cupo por clase (opcional)
        <input name="capacity" type="number" min={1} max={100} defaultValue={g?.capacity ?? ""} placeholder="Ej. 8" className={inputClass} />
      </label>
      <label className={labelClass}>
        Notas (opcional)
        <input name="notes" maxLength={500} defaultValue={g?.notes ?? ""} placeholder="Nivel, edades…" className={inputClass} />
      </label>
    </>
  );
}
