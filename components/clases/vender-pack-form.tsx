"use client";

import { useState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { MoneyInput } from "@/components/ui/money-input";
import { PersonaPicker } from "@/components/panel/persona-picker";

import { precioPackConDescuento } from "@/lib/clases-precios";

type Persona = {
  id: string;
  name: string;
  phone: string | null;
  type: "ALUMNO" | "JUGADOR";
  discountPct?: number | null;
  privatePriceCents?: number | null;
};
export type PlanLite = { id: string; name: string; classes: number | null; pricePesos: number };

const inputClass =
  "w-full rounded-xl border border-white/15 bg-surface px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none";
const labelClass = "flex flex-col gap-1 text-xs font-medium text-slate-400";

export function VenderPackForm({
  slug,
  month,
  monthLabel,
  planes,
  today,
  action,
  buscar,
  persona,
}: {
  slug: string;
  month: string;
  monthLabel: string;
  planes: PlanLite[];
  today: string;
  action: (fd: FormData) => Promise<{ error?: string }>;
  buscar?: (slug: string, q: string) => Promise<Persona[]>;
  /** Si viene, el pack es para esta persona (perfil del alumno). */
  persona?: { id: string; name: string; phone: string; discountPct?: number | null };
}) {
  const [planId, setPlanId] = useState(planes[0]?.id ?? "");
  const [desc, setDesc] = useState<number>(persona?.discountPct ?? 0);
  const plan = planes.find((p) => p.id === planId);
  const precio = plan ? precioPackConDescuento(Math.round(plan.pricePesos * 100), desc) / 100 : 0;

  if (planes.length === 0) {
    return <p className="text-sm text-slate-400">Primero creá los packs que ofrecés en la pestaña Precios.</p>;
  }

  return (
    <ActionForm action={action} onOk={() => !persona && setDesc(0)} submitLabel="Registrar pack" reset okText="✓ Pack registrado." className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="month" value={month} />
      {persona ? (
        <>
          <input type="hidden" name="customerId" value={persona.id} />
          <input type="hidden" name="customerName" value={persona.name} />
          <input type="hidden" name="customerPhone" value={persona.phone} />
        </>
      ) : (
        buscar && <div className="sm:col-span-2">
          <PersonaPicker
            slug={slug}
            search={buscar}
            label="Alumno"
            inputClass={inputClass}
            labelClass={labelClass}
            onSelect={(p) => setDesc(p?.discountPct ?? 0)}
          />
        </div>
      )}
      <label className={labelClass}>
        Pack de {monthLabel}
        <select name="planId" value={planId} onChange={(e) => setPlanId(e.target.value)} className={inputClass}>
          {planes.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · {p.classes === null ? "libre" : `${p.classes} clases`}
            </option>
          ))}
        </select>
      </label>
      <label className={labelClass}>
        Precio
        <MoneyInput key={`${planId}-${desc}`} name="price" defaultValue={precio} />
        {desc > 0 && <span className="text-[11px] font-normal text-emerald-300">Con su {desc}% de descuento</span>}
      </label>
      <label className={labelClass}>
        Pagó ahora (opcional)
        <MoneyInput name="amount" placeholder="0 = todavía no pagó" />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className={labelClass}>
          Medio
          <select name="method" className={inputClass}>
            <option value="EFECTIVO">Efectivo</option>
            <option value="TRANSFERENCIA">Transferencia</option>
            <option value="OTRO">Otro</option>
          </select>
        </label>
        <label className={labelClass}>
          Fecha del pago
          <input type="date" name="paidAt" defaultValue={today} className={inputClass} />
        </label>
      </div>
      <p className="text-xs text-slate-500 sm:col-span-2">Vence el último día de {monthLabel}.</p>
    </ActionForm>
  );
}

/** Registrar un pago (parcial o total) de un pack. */
export function PagoForm({
  slug,
  packId,
  saldoPesos,
  today,
  action,
}: {
  slug: string;
  packId: string;
  saldoPesos: number;
  today: string;
  action: (fd: FormData) => Promise<{ error?: string }>;
}) {
  return (
    <ActionForm
      action={action}
      submitLabel="Guardar pago"
      reset
      okText="✓ Pago registrado."
      className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end"
      buttonClass="rounded-lg bg-brand-500/20 px-4 py-2.5 text-sm font-semibold text-brand-100 hover:bg-brand-500/30 disabled:opacity-60"
    >
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="packId" value={packId} />
      <label className={labelClass}>
        Monto
        <MoneyInput name="amount" defaultValue={saldoPesos} />
      </label>
      <label className={labelClass}>
        Medio
        <select name="method" className={inputClass}>
          <option value="EFECTIVO">Efectivo</option>
          <option value="TRANSFERENCIA">Transferencia</option>
          <option value="OTRO">Otro</option>
        </select>
      </label>
      <label className={labelClass}>
        Fecha
        <input type="date" name="paidAt" defaultValue={today} className={inputClass} />
      </label>
    </ActionForm>
  );
}
