import Link from "next/link";
import { requireClubAccess } from "@/lib/club";
import { prisma } from "@/lib/prisma";
import { todayInTz, isValidDateStr } from "@/lib/availability";
import { sportOf } from "@/lib/sports";
import { NuevaClaseForm } from "@/components/clases/nueva-clase-form";
import { buscarPersonas } from "../../actions";
import { crearClase } from "../actions";

/** Crear una clase: particular o grupo, un solo formulario. */
export default async function NuevaClasePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ fecha?: string; hora?: string; tipo?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { club } = await requireClubAccess(slug);
  const today = todayInTz(club.timezone);
  const fecha = sp.fecha && isValidDateStr(sp.fecha) && sp.fecha >= today ? sp.fecha : today;
  const hora = sp.hora && /^\d{2}:\d{2}$/.test(sp.hora) ? sp.hora : "18:00";
  const base = `/club/${slug}/panel/clases`;

  const [courts, fijos, grupos] = await Promise.all([
    prisma.court.findMany({ where: { clubId: club.id, active: true }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, sport: true } }),
    prisma.recurringBooking.findMany({ where: { clubId: club.id, kind: "CLASS", active: true, instructor: { not: null } }, select: { instructor: true }, distinct: ["instructor"] }),
    prisma.classGroup.findMany({ where: { clubId: club.id, active: true, instructor: { not: null } }, select: { instructor: true }, distinct: ["instructor"] }),
  ]);
  const profes = [...new Set([...fijos, ...grupos].map((x) => x.instructor!).filter(Boolean))].sort();

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Link href={`${base}?fecha=${fecha}`} className="text-sm text-slate-400 hover:text-white">
        ← Calendario
      </Link>
      <h2 className="text-xl font-bold text-white">Nueva clase</h2>
      {courts.length === 0 ? (
        <p className="rounded-2xl border border-amber-400/30 bg-amber-500/10 px-4 py-4 text-sm text-amber-200">
          Primero cargá tus canchas en la sección <Link href={`/club/${slug}/panel/canchas`} className="underline">Canchas</Link>.
        </p>
      ) : (
        <NuevaClaseForm
          slug={slug}
          fecha={fecha}
          hora={hora}
          tipoInicial={sp.tipo === "grupo" ? "grupo" : "particular"}
          courts={courts.map((c) => ({ ...c, sport: sportOf(c.sport) }))}
          profes={profes}
          precios={{ p1: club.classPrice1Cents, p2: club.classPrice2Cents, p3: club.classPrice3Cents }}
          action={crearClase}
          buscar={buscarPersonas}
        />
      )}
    </div>
  );
}
