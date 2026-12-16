import type { Metadata } from "next";
import { Navbar } from "@/components/landing/navbar";
import { Footer } from "@/components/landing/footer";
import { ContactForm } from "@/components/landing/contact-form";
import { CheckIcon } from "@/components/icons";
import { contactInfo } from "@/lib/contact";

export const metadata: Metadata = {
  title: "Solicitar información — MiCancha",
  description: "Contanos de tu club y te mostramos cómo MiCancha te ayuda a llenar la grilla y cobrar señas online.",
};

const puntos = [
  "Reservas online 24/7 desde el celular",
  "Señas por MercadoPago directo a tu cuenta",
  "Turnos fijos, clases y tarifas por horario",
  "Recaudación mensual y avisos de cada reserva",
];

export default function ContactoPage() {
  return (
    <div className="bg-grid min-h-screen">
      <Navbar />
      <main className="mx-auto grid max-w-5xl gap-10 px-5 pb-20 pt-28 sm:px-8 lg:grid-cols-[1fr_1.2fr]">
        <div>
          <span className="text-xs font-semibold uppercase tracking-widest text-brand-300">
            Para clubes
          </span>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Sumá tu club a MiCancha
          </h1>
          <p className="mt-4 text-slate-300">
            Dejanos tus datos y te contactamos para mostrarte la plataforma y dejar tu club
            funcionando.
          </p>
          <ul className="mt-6 space-y-3">
            {puntos.map((p) => (
              <li key={p} className="flex items-center gap-2.5 text-sm text-slate-300">
                <CheckIcon width={16} height={16} className="text-brand-300" />
                {p}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-3xl border border-white/8 bg-surface/60 p-6 sm:p-8">
          <ContactForm contact={contactInfo()} />
        </div>
      </main>
      <Footer />
    </div>
  );
}
