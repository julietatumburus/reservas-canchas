import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireClubAccess } from "@/lib/club";
import { prisma } from "@/lib/prisma";
import { DAYS, minutesToTime } from "@/lib/slots";
import { editarTurnoFijo, borrarTurnoFijo, buscarPersonas } from "../../../actions";
import { EditarFijoForm } from "@/components/panel/editar-fijo-form";
import { ConfirmForm } from "@/components/ui/confirm-form";
import { SubmitButton } from "@/components/ui/submit-button";

const isoDate = (d: Date) => d.toISOString().slice(0, 10);
const fmtFecha = (d: Date) =>
  new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(d);

export default async function EditarTurnoFijoPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  searchParams: Promise<{ cambiado?: string }>;
}) {
  const { slug, id } = await params;
  const { cambiado } = await searchParams;
  const { club, role, isSuperadmin } = await requireClubAccess(slug);
  const canEdit = isSuperadmin || ["OWNER", "ADMIN", "STAFF"].includes(role);
  if (!canEdit) redirect(`/club/${slug}/panel/reservas`);

  const [fijo, courts] = await Promise.all([
    prisma.recurringBooking.findFirst({
      where: { id, clubId: club.id },
      include: { court: { select: { name: true } } },
    }),
    prisma.court.findMany({
      where: { clubId: club.id, active: true },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true },
    }),
  ]);
  if (!fijo) notFound();
  // Los horarios de grupos de clases se manejan desde el grupo.
  if (fijo.groupId) redirect(`/club/${slug}/panel/clases/grupos/${fijo.groupId}`);
  if (!courts.some((c) => c.id === fijo.courtId)) {
    courts.push({ id: fijo.courtId, name: fijo.court.name });
  }

  async function darDeBaja(fd: FormData) {
    "use server";
    await borrarTurnoFijo(fd);
    redirect(`/club/${slug}/panel/reservas/fijos`);
  }

  return (
    <div className="max-w-lg">
      <Link href={`/club/${slug}/panel/reservas`} className="text-sm text-slate-400 hover:text-white">
        ← Reservas
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-bold tracking-tight text-white">
          {fijo.kind === "CLASS" ? "Clase fija" : "Turno fijo"}
        </h1>
        <span className="rounded-md bg-violet-500/20 px-2 py-0.5 text-xs font-medium text-violet-200">
          todos los {DAYS[fijo.dayOfWeek].toLowerCase()}
        </span>
      </div>
      <p className="mt-1 text-sm text-slate-400">
        {fijo.court.name} · {minutesToTime(fijo.startMinutes)}–{minutesToTime(fijo.endMinutes)} · desde{" "}
        {fmtFecha(fijo.validFrom)}
        {fijo.validUntil ? ` hasta ${fmtFecha(fijo.validUntil)}` : " · sin fecha de fin"}
      </p>

      {cambiado && (
        <p className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-100">
          ✓ Cambios guardados desde hoy. Lo anterior queda como estaba en la recaudación.
        </p>
      )}

      <div className="mt-6">
        <EditarFijoForm
          slug={slug}
          courts={courts}
          action={editarTurnoFijo}
          buscarAction={buscarPersonas}
          fijo={{
            id: fijo.id,
            kind: fijo.kind,
            courtId: fijo.courtId,
            dayOfWeek: fijo.dayOfWeek,
            start: minutesToTime(fijo.startMinutes),
            duration: fijo.endMinutes - fijo.startMinutes,
            customerName: fijo.customerName,
            customerPhone: fijo.customerPhone ?? "",
            customerId: fijo.customerId ?? "",
            instructor: fijo.instructor ?? "",
            notes: fijo.notes ?? "",
            pricePesos: Math.round(fijo.priceCents / 100),
            validUntil: fijo.validUntil ? isoDate(fijo.validUntil) : "",
          }}
        />
      </div>

      <div className="mt-6 rounded-2xl border border-red-500/15 bg-red-500/5 p-5">
        <p className="text-sm font-semibold text-white">Dar de baja</p>
        <p className="mt-1 text-xs text-slate-400">
          Deja de repetirse desde hoy. Los turnos pasados quedan en la recaudación.
        </p>
        <ConfirmForm action={darDeBaja} message="¿Dar de baja este turno fijo? Deja de repetirse desde hoy." className="mt-3">
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="id" value={fijo.id} />
          <SubmitButton
            pendingText="Dando de baja…"
            className="rounded-lg border border-red-500/30 px-4 py-2 text-sm font-medium text-red-300 hover:bg-red-500/10"
          >
            Dar de baja el turno fijo
          </SubmitButton>
        </ConfirmForm>
      </div>
    </div>
  );
}
