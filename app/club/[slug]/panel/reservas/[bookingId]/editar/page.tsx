import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireClubAccess } from "@/lib/club";
import { prisma } from "@/lib/prisma";
import { utcToLocalMinutes } from "@/lib/availability";
import { minutesToTime, formatCents } from "@/lib/slots";
import { editarReserva, agregarAlumno, quitarAlumno, buscarPersonas } from "../../../actions";
import { PersonaPicker } from "@/components/panel/persona-picker";
import { SubmitButton } from "@/components/ui/submit-button";
import { ConfirmForm } from "@/components/ui/confirm-form";

const fmtFecha = (d: Date, tz: string) =>
  new Intl.DateTimeFormat("es-AR", {
    weekday: "short",
    day: "2-digit",
    month: "long",
    timeZone: tz,
  }).format(d);

export default async function EditarReservaPage({
  params,
}: {
  params: Promise<{ slug: string; bookingId: string }>;
}) {
  const { slug, bookingId } = await params;
  const { club, role, isSuperadmin } = await requireClubAccess(slug);
  const canEdit = isSuperadmin || ["OWNER", "ADMIN", "STAFF"].includes(role);
  if (!canEdit) redirect(`/club/${slug}/panel/reservas`);

  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, clubId: club.id },
    include: {
      court: { select: { name: true } },
      payment: { select: { status: true, amountCents: true, mpPaymentId: true } },
      attendees: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!booking) notFound();
  const esClase = booking.kind === "CLASS";
  const grupal = esClase && booking.capacity !== null;
  const lleno = grupal && booking.attendees.length >= (booking.capacity ?? 0);

  const sm = utcToLocalMinutes(booking.startTime, club.timezone);
  const em = utcToLocalMinutes(booking.endTime, club.timezone);

  async function actualizar(formData: FormData) {
    "use server";
    await editarReserva(formData);
    redirect(`/club/${slug}/panel/reservas`);
  }

  return (
    <div>
      <Link
        href={`/club/${slug}/panel/reservas`}
        className="text-sm text-slate-400 hover:text-white"
      >
        ← Reservas
      </Link>
      <h1 className="mt-2 text-2xl font-bold tracking-tight text-white">
        {grupal ? "Clase grupal" : esClase ? "Editar clase" : "Editar reserva"}
      </h1>
      <p className="mt-1 text-sm text-slate-400">
        {booking.court.name} ·{" "}
        <span className="capitalize">{fmtFecha(booking.startTime, club.timezone)}</span>{" "}
        · {minutesToTime(sm)}–{minutesToTime(em)}{" "}
        {booking.payment?.status === "APPROVED" && (
          <span className="ml-1 rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-emerald-200">
            ✓ seña cobrada {formatCents(booking.payment.amountCents)}
            {booking.payment.mpPaymentId ? " · MercadoPago" : ""}
          </span>
        )}
        {booking.status === "PENDING" && (
          <span className="ml-1 rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-amber-200">
            pendiente
          </span>
        )}
      </p>

      <form
        action={actualizar}
        className="mt-6 max-w-md space-y-4 rounded-2xl border border-white/8 bg-surface/50 p-5"
      >
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="bookingId" value={bookingId} />

        {esClase && (
          <label className="block text-xs text-slate-400">
            Profesor
            <input
              name="instructor"
              defaultValue={booking.instructor ?? ""}
              placeholder="Nombre del profe"
              className={inputClass + " mt-1"}
            />
          </label>
        )}

        {grupal || booking.userId ? (
          <>
        <label className="block text-xs text-slate-400">
          {grupal ? "Nombre de la clase" : esClase ? "Alumno" : "Nombre del cliente"}
          <input
            name="customerName"
            required
            defaultValue={booking.customerName ?? ""}
            className={inputClass + " mt-1"}
          />
        </label>

        <label className="block text-xs text-slate-400">
          Teléfono (opcional)
          <input
            name="customerPhone"
            defaultValue={booking.customerPhone ?? ""}
            placeholder="11 5555 5555"
            className={inputClass + " mt-1"}
          />
        </label>
          </>
        ) : (
          <PersonaPicker
            slug={slug}
            search={buscarPersonas}
            label={esClase ? "Alumno" : "Alumno o jugador"}
            defaultName={booking.customerName ?? ""}
            defaultPhone={booking.customerPhone ?? ""}
            defaultId={booking.customerId ?? ""}
            inputClass={inputClass}
            labelClass="flex flex-col gap-1 text-xs text-slate-400"
          />
        )}
        {booking.customerId && (
          <Link
            href={`/club/${slug}/panel/clientes/${booking.customerId}`}
            className="inline-block text-xs text-brand-300 hover:underline"
          >
            Ver ficha de {booking.customerName ?? "la persona"} →
          </Link>
        )}

        {grupal ? (
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs text-slate-400">
              Cupos
              <input
                type="number"
                name="capacity"
                min={Math.max(2, booking.attendees.length)}
                max={50}
                defaultValue={booking.capacity ?? 4}
                className={inputClass + " mt-1"}
              />
            </label>
            <label className="block text-xs text-slate-400">
              Precio por alumno ($)
              <input
                type="number"
                name="unitPrice"
                min={0}
                step={1}
                defaultValue={Math.round((booking.unitPriceCents ?? 0) / 100)}
                className={inputClass + " mt-1"}
              />
            </label>
            <p className="col-span-2 text-[11px] text-slate-500">
              Total de la clase: {formatCents(booking.priceCents)} (suma de los alumnos).
            </p>
          </div>
        ) : (
        <label className="block text-xs text-slate-400">
          {esClase ? "Precio de la clase ($)" : "Precio ($)"}
          <input
            type="number"
            name="price"
            min={0}
            step={1}
            defaultValue={Math.round((booking.priceCents || 0) / 100)}
            className={inputClass + " mt-1"}
          />
          <span className="mt-1 block text-[11px] text-slate-500">
            Actual: {formatCents(booking.priceCents)}
          </span>
        </label>
        )}

        <label className="block text-xs text-slate-400">
          Notas internas
          <textarea
            name="notes"
            rows={3}
            defaultValue={booking.notes ?? ""}
            placeholder="Alergias, pelotas que pidió, observaciones…"
            className={inputClass + " mt-1 resize-none"}
          />
        </label>

        <div className="flex gap-2 pt-1">
          <Link
            href={`/club/${slug}/panel/reservas`}
            className="rounded-xl border border-white/15 px-4 py-2.5 text-sm text-slate-200 hover:bg-white/5"
          >
            Cancelar
          </Link>
          <SubmitButton
            pendingText="Guardando…"
            className="rounded-xl bg-gradient-to-r from-brand-400 to-accent-400 px-5 py-2.5 text-sm font-semibold text-[#06121f]"
            >
            Guardar
          </SubmitButton>
        </div>
      </form>

      {grupal && (
        <div className="mt-6 max-w-md rounded-2xl border border-white/8 bg-surface/50 p-5">
          <p className="text-sm font-semibold text-white">
            Alumnos{" "}
            <span className="font-normal text-slate-400">
              ({booking.attendees.length}/{booking.capacity})
            </span>
          </p>

          <div className="mt-3 space-y-2">
            {booking.attendees.length === 0 && (
              <p className="text-sm text-slate-500">Todavía no hay alumnos anotados.</p>
            )}
            {booking.attendees.map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/8 bg-white/[0.02] px-3 py-2 text-sm"
              >
                <span className="min-w-0 truncate text-slate-200">
                  {a.name}
                  {a.phone && <span className="ml-2 text-xs text-slate-500">{a.phone}</span>}
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="tabular-nums text-white">{formatCents(a.priceCents)}</span>
                  <ConfirmForm action={quitarAlumno} message="¿Quitar a este alumno de la clase?">
                    <input type="hidden" name="slug" value={slug} />
                    <input type="hidden" name="bookingId" value={bookingId} />
                    <input type="hidden" name="id" value={a.id} />
                    <SubmitButton
                      pendingText="Quitando…"
                      className="rounded-md border border-red-500/20 px-2 py-1 text-[11px] text-red-300 hover:bg-red-500/10"
                      >
                      Quitar
                    </SubmitButton>
                  </ConfirmForm>
                </span>
              </div>
            ))}
          </div>

          {!lleno ? (
            <form action={agregarAlumno} className="mt-4 grid grid-cols-2 gap-2">
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="bookingId" value={bookingId} />
              <PersonaPicker
                key={booking.attendees.length}
                slug={slug}
                search={buscarPersonas}
                label="Alumno"
                nameField="name"
                phoneField="phone"
                inputClass={inputClass}
                labelClass="col-span-2 flex flex-col gap-1 text-xs text-slate-400"
              />
              <input
                type="number"
                name="price"
                min={0}
                step={1}
                defaultValue={Math.round((booking.unitPriceCents ?? 0) / 100)}
                className={inputClass + " col-span-2"}
                aria-label="Precio que paga ($)"
              />
              <SubmitButton
                pendingText="Anotando…"
                className="col-span-2 rounded-xl border border-white/15 px-4 py-2.5 text-sm font-medium text-white hover:bg-white/5"
                >
                Anotar alumno
              </SubmitButton>
            </form>
          ) : (
            <p className="mt-4 text-xs text-amber-200">Clase completa.</p>
          )}
        </div>
      )}
    </div>
  );
}

const inputClass =
  "w-full rounded-xl border border-white/15 bg-surface px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none";
