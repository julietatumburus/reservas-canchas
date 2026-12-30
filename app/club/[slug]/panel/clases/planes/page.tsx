import { requireClubAccess } from "@/lib/club";
import { prisma } from "@/lib/prisma";
import { formatCents } from "@/lib/slots";
import { ActionForm } from "@/components/ui/action-form";
import { MoneyInput } from "@/components/ui/money-input";
import { SubmitButton } from "@/components/ui/submit-button";
import { inputClass, labelClass } from "@/components/clases/grupo-fields";
import { crearPlan, editarPlan, guardarPreciosClases, togglePlan } from "../actions";

function PlanFields({ p }: { p?: { name: string; classes: number | null; priceCents: number } }) {
  return (
    <>
      <label className={labelClass + " sm:col-span-2"}>
        Nombre
        <input name="name" required minLength={2} maxLength={60} defaultValue={p?.name} placeholder="Ej. Pack 8 clases" className={inputClass} />
      </label>
      <label className={labelClass}>
        Clases por mes
        <input name="classes" type="number" min={1} max={100} defaultValue={p?.classes ?? ""} placeholder="Ej. 8" className={inputClass} />
      </label>
      <label className={labelClass}>
        Precio
        <MoneyInput name="price" defaultValue={p ? p.priceCents / 100 : 0} />
      </label>
      <label className="flex items-center gap-2 text-sm text-slate-300 sm:col-span-2">
        <input type="checkbox" name="libre" value="1" defaultChecked={p ? p.classes === null : false} className="h-4 w-4 accent-brand-400" />
        Libre (sin tope de clases en el mes, ej. 5 días por semana)
      </label>
    </>
  );
}

export default async function PlanesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { club, role, isSuperadmin } = await requireClubAccess(slug);
  const esAdmin = isSuperadmin || role === "OWNER" || role === "ADMIN";
  const planes = await prisma.packPlan.findMany({
    where: { clubId: club.id },
    orderBy: [{ active: "desc" }, { classes: "asc" }, { name: "asc" }],
    include: { _count: { select: { packs: true } } },
  });

  const precios = [
    { k: "p1", label: "Individual", v: club.classPrice1Cents },
    { k: "p2", label: "De a 2 (cada uno)", v: club.classPrice2Cents },
    { k: "p3", label: "De a 3 (cada uno)", v: club.classPrice3Cents },
  ];

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-white/8 bg-surface/40 p-5">
        <h2 className="text-xl font-bold text-white">Clases particulares</h2>
        <p className="text-sm text-slate-400">
          Precio por hora y por persona. Al agendar una particular se calcula solo según la duración y cuántos son (una clase
          de 1 h 30 cobra 1,5 veces). A un alumno le podés hacer precio especial desde su perfil.
        </p>
        {esAdmin ? (
          <ActionForm action={guardarPreciosClases} submitLabel="Guardar precios" className="mt-4 grid gap-3 sm:grid-cols-3" footerClass="sm:col-span-3">
            <input type="hidden" name="slug" value={slug} />
            {precios.map((x) => (
              <label key={x.k} className={labelClass}>
                {x.label}
                <MoneyInput name={x.k} defaultValue={x.v ? x.v / 100 : 0} placeholder="Sin definir" />
              </label>
            ))}
          </ActionForm>
        ) : (
          <ul className="mt-3 space-y-1 text-sm text-slate-300">
            {precios.map((x) => (
              <li key={x.k}>
                {x.label}: {x.v ? `${formatCents(x.v)} / h` : "sin definir"}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">Packs</h2>
        <p className="text-sm text-slate-400">
          Lo que ofrecés a los alumnos: por ejemplo Pack 4 (1 vez por semana), Pack 8 (2 veces) o Libre. Vencen a fin de mes.
          Cambiar el precio no modifica los packs ya vendidos.
        </p>
      </div>

      <ul className="space-y-2">
        {planes.length === 0 && <li className="text-sm text-slate-400">Todavía no hay planes.</li>}
        {planes.map((p) => (
          <li key={p.id} className={`rounded-2xl border border-white/8 bg-surface/50 p-4 ${p.active ? "" : "opacity-60"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-white">
                  {p.name}
                  {!p.active && <span className="ml-2 text-xs font-normal text-slate-400">(pausado)</span>}
                </p>
                <p className="text-sm text-slate-400">
                  {p.classes === null ? "Libre" : `${p.classes} clases`} · {formatCents(p.priceCents)} · {p._count.packs} vendidos
                </p>
              </div>
              {esAdmin && (
                <form action={togglePlan}>
                  <input type="hidden" name="slug" value={slug} />
                  <input type="hidden" name="id" value={p.id} />
                  <SubmitButton pendingText="…" className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/5">
                    {p.active ? "Pausar" : "Activar"}
                  </SubmitButton>
                </form>
              )}
            </div>
            {esAdmin && (
              <details className="mt-2">
                <summary className="cursor-pointer text-sm text-brand-200">Editar</summary>
                <ActionForm action={editarPlan} submitLabel="Guardar" className="mt-3 grid gap-3 sm:grid-cols-2" footerClass="sm:col-span-2">
                  <input type="hidden" name="slug" value={slug} />
                  <input type="hidden" name="id" value={p.id} />
                  <PlanFields p={p} />
                </ActionForm>
              </details>
            )}
          </li>
        ))}
      </ul>

      {esAdmin ? (
        <div className="rounded-2xl border border-white/8 bg-surface/30 p-4">
          <p className="mb-3 text-sm font-semibold text-white">Nuevo plan</p>
          <ActionForm action={crearPlan} submitLabel="Crear plan" reset okText="✓ Plan creado." className="grid gap-3 sm:grid-cols-2" footerClass="sm:col-span-2">
            <input type="hidden" name="slug" value={slug} />
            <PlanFields />
          </ActionForm>
        </div>
      ) : (
        <p className="text-sm text-slate-500">Los planes los configura el dueño o un admin del club.</p>
      )}
      </div>
    </div>
  );
}
