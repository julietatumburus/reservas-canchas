import Link from "next/link";
import { AuthShell, safeDest } from "@/components/auth/auth-shell";
import { ResetRequestForm, ResetForm } from "@/components/auth/forms";

export default async function RecuperarPage({
  searchParams,
}: {
  searchParams: Promise<{ paso?: string; email?: string; dest?: string }>;
}) {
  const sp = await searchParams;
  const dest = safeDest(sp.dest);
  const email = (sp.email ?? "").trim().toLowerCase();
  const enCodigo = sp.paso === "codigo" && !!email;

  return (
    <AuthShell
      title={enCodigo ? "Elegí una contraseña nueva" : "Recuperar contraseña"}
      subtitle={
        enCodigo ? (
          <>
            Si <strong className="text-white">{email}</strong> tiene cuenta, le mandamos un código de
            6 dígitos.
          </>
        ) : (
          "Te mandamos un código por mail para crear una contraseña nueva."
        )
      }
    >
      {enCodigo ? <ResetForm email={email} dest={dest} /> : <ResetRequestForm dest={dest} />}
      <p className="mt-8 text-center text-sm text-slate-400">
        <Link href={`/ingresar?callbackUrl=${encodeURIComponent(dest)}`} className="text-brand-300 hover:underline">
          Volver a ingresar
        </Link>
      </p>
    </AuthShell>
  );
}
