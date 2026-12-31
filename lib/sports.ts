// Deportes: nombre, ícono y colores (para distinguir tenis y pádel de un vistazo).

export type Sport = "PADEL" | "TENIS" | "FUTBOL" | "OTRO";

export const SPORT: Record<Sport, { label: string; icon: string; chip: string; block: string; dot: string }> = {
  PADEL: {
    label: "Pádel",
    icon: "🏓",
    chip: "bg-sky-500/15 text-sky-200 border-sky-400/30",
    block: "border-sky-400/40 bg-sky-500/15",
    dot: "bg-sky-400",
  },
  TENIS: {
    label: "Tenis",
    icon: "🎾",
    chip: "bg-orange-500/15 text-orange-200 border-orange-400/30",
    block: "border-orange-400/40 bg-orange-500/15",
    dot: "bg-orange-400",
  },
  FUTBOL: {
    label: "Fútbol",
    icon: "⚽",
    chip: "bg-emerald-500/15 text-emerald-200 border-emerald-400/30",
    block: "border-emerald-400/40 bg-emerald-500/15",
    dot: "bg-emerald-400",
  },
  OTRO: {
    label: "Otro",
    icon: "•",
    chip: "bg-white/10 text-slate-200 border-white/15",
    block: "border-white/20 bg-white/10",
    dot: "bg-slate-400",
  },
};

export const sportOf = (s: string | null | undefined): Sport =>
  s === "PADEL" || s === "TENIS" || s === "FUTBOL" ? s : "OTRO";

/** Lee ?deporte= (padel|tenis|futbol|otro) y lo valida contra los del club. */
export function parseSportParam(v: string | undefined, available: Sport[]): Sport | null {
  const up = (v ?? "").toUpperCase() as Sport;
  return available.includes(up) ? up : null;
}
