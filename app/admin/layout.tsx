import Link from "next/link";
import { Logo } from "@/components/logo";
import { requireSuperadmin, signOut } from "@/lib/auth";
import { SubmitButton } from "@/components/ui/submit-button";

const LINKS = [
  { href: "/admin", label: "Clubes" },
  { href: "/admin/usuarios", label: "Usuarios" },
  { href: "/admin/invitaciones", label: "Invitaciones" },
  { href: "/admin/consultas", label: "Consultas" },
];

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireSuperadmin();

  async function cerrarSesion() {
    "use server";
    await signOut({ redirectTo: "/" });
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-white/8 bg-bg-soft/60">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-5">
          <div className="flex items-center gap-3">
            <Logo />
            <span className="rounded-full bg-brand-500/15 px-2.5 py-1 text-xs font-medium text-brand-200">
              Superadmin
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-slate-500 md:block">{user.email}</span>
            <nav className="hidden items-center gap-3 sm:flex">
              {LINKS.map((l) => (
                <Link key={l.href} href={l.href} className="text-sm font-medium text-slate-200 hover:text-white">
                  {l.label}
                </Link>
              ))}
            </nav>
            <form action={cerrarSesion}>
              <SubmitButton
                pendingText="Saliendo…"
                className="rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/5"
              >
                Salir
              </SubmitButton>
            </form>
          </div>
        </div>
        {/* Celular: secciones en una fila deslizable debajo del encabezado */}
        <nav className="flex gap-1 overflow-x-auto border-t border-white/5 px-3 py-2 sm:hidden">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="shrink-0 rounded-full bg-white/5 px-3.5 py-1.5 text-sm font-medium text-slate-200"
            >
              {l.label}
            </Link>
          ))}
        </nav>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-5 sm:py-8">{children}</main>
    </div>
  );
}
