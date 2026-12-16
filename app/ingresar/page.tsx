import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import Link from "next/link";
import { signIn, auth, devLoginEnabled } from "@/lib/auth";
import { SubmitButton } from "@/components/ui/submit-button";
import { AuthShell, safeDest } from "@/components/auth/auth-shell";
import { GoogleButton } from "@/components/auth/google-button";
import { LoginForm } from "@/components/auth/forms";

export default async function IngresarPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; error?: string }>;
}) {
  const { callbackUrl, error } = await searchParams;
  const dest = safeDest(callbackUrl);

  const session = await auth();
  if (session?.user) redirect(dest);

  async function devSignIn(formData: FormData) {
    "use server";
    const email = String(formData.get("email") ?? "");
    try {
      await signIn("dev", { email, redirectTo: dest });
    } catch (err) {
      if (err instanceof AuthError) redirect(`/ingresar?error=denied`);
      throw err; // re-lanzar el redirect de éxito (NEXT_REDIRECT)
    }
  }

  return (
    <AuthShell title="Ingresar" subtitle="Accedé para reservar o para gestionar tu club.">
      {error && (
        <p className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          No pudimos iniciar sesión. Probá de nuevo.
        </p>
      )}

      <GoogleButton dest={dest} />
      <LoginForm dest={dest} />

      <p className="mt-6 text-center text-sm text-slate-400">
        ¿No tenés cuenta?{" "}
        <Link
          href={`/registrarse?callbackUrl=${encodeURIComponent(dest)}`}
          className="font-semibold text-brand-300 hover:underline"
        >
          Registrate
        </Link>
      </p>

      {devLoginEnabled && (
        <details className="mt-8 rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3 text-sm text-slate-400">
          <summary className="cursor-pointer">Acceso de prueba (solo emails autorizados)</summary>
          <form action={devSignIn} className="mt-3 space-y-2">
            <input
              name="email"
              type="email"
              required
              placeholder="tu@email.com"
              className="w-full rounded-xl border border-white/15 bg-surface px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none"
            />
            <SubmitButton
              pendingText="Entrando…"
              className="w-full rounded-xl border border-white/15 px-4 py-2.5 text-sm text-white hover:bg-white/5"
            >
              Entrar sin contraseña
            </SubmitButton>
          </form>
        </details>
      )}

      <p className="mt-8 text-center text-sm text-slate-400">
        ¿Tenés un club?{" "}
        <Link href="/contacto" className="text-brand-300 hover:underline">
          Sumalo a MiCancha
        </Link>
      </p>
    </AuthShell>
  );
}
