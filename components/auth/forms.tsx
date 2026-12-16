"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import {
  ingresarConPassword,
  registrarse,
  verificarEmail,
  reenviarCodigoRegistro,
  pedirCodigoReset,
  cambiarPassword,
  type FormState,
} from "@/app/auth-actions";

const input =
  "w-full rounded-xl border border-white/15 bg-surface px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none";
const primary =
  "inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-400 to-accent-400 px-4 py-3 text-sm font-semibold text-[#06121f] disabled:cursor-wait disabled:opacity-70";

function Spinner() {
  return (
    <span
      aria-hidden
      className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
    />
  );
}

function Mensajes({ state }: { state: FormState }) {
  return (
    <>
      {state.error && (
        <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {state.error}
        </p>
      )}
      {state.info && (
        <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">
          {state.info}
        </p>
      )}
    </>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <span className="mb-1.5 block text-xs font-medium text-slate-400">{children}</span>;
}

function PasswordInput({ name, autoComplete }: { name: string; autoComplete: string }) {
  const [ver, setVer] = useState(false);
  return (
    <div className="relative">
      <input
        name={name}
        type={ver ? "text" : "password"}
        required
        minLength={8}
        autoComplete={autoComplete}
        placeholder="Mínimo 8 caracteres"
        className={input + " pr-16"}
      />
      <button
        type="button"
        onClick={() => setVer((v) => !v)}
        className="absolute inset-y-0 right-3 text-xs text-slate-400 hover:text-white"
      >
        {ver ? "Ocultar" : "Ver"}
      </button>
    </div>
  );
}

export function LoginForm({ dest }: { dest: string }) {
  const [state, action, pending] = useActionState(ingresarConPassword, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="dest" value={dest} />
      <label className="block">
        <Label>Email</Label>
        <input name="email" type="email" required autoComplete="email" placeholder="tu@email.com" className={input} />
      </label>
      <label className="block">
        <span className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-400">
          Contraseña
          <Link href={`/recuperar?dest=${encodeURIComponent(dest)}`} className="text-brand-300 hover:underline">
            ¿La olvidaste?
          </Link>
        </span>
        <PasswordInput name="password" autoComplete="current-password" />
      </label>
      <Mensajes state={state} />
      <button type="submit" disabled={pending} className={primary}>
        {pending && <Spinner />}
        {pending ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}

export function RegisterForm({ dest, defaultEmail }: { dest: string; defaultEmail?: string }) {
  const [state, action, pending] = useActionState(registrarse, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="dest" value={dest} />
      <label className="block">
        <Label>Nombre y apellido</Label>
        <input name="name" required autoComplete="name" placeholder="Juan Pérez" className={input} />
      </label>
      <label className="block">
        <Label>Email</Label>
        <input name="email" type="email" required autoComplete="email" placeholder="tu@email.com" defaultValue={defaultEmail} className={input} />
      </label>
      <label className="block">
        <Label>Teléfono (opcional)</Label>
        <input name="phone" type="tel" autoComplete="tel" placeholder="11 5555 5555" className={input} />
      </label>
      <label className="block">
        <Label>Contraseña</Label>
        <PasswordInput name="password" autoComplete="new-password" />
      </label>
      <Mensajes state={state} />
      <button type="submit" disabled={pending} className={primary}>
        {pending && <Spinner />}
        {pending ? "Enviando código…" : "Crear cuenta"}
      </button>
      <p className="text-center text-xs text-slate-500">
        Te vamos a mandar un código por mail para confirmar tu email.
      </p>
    </form>
  );
}

function CodeInput() {
  return (
    <input
      name="code"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="\d{6}"
      maxLength={6}
      required
      autoFocus
      placeholder="••••••"
      className={input + " text-center text-2xl tracking-[0.5em]"}
    />
  );
}

export function VerifyForm({ email, dest }: { email: string; dest: string }) {
  const [state, action, pending] = useActionState(verificarEmail, {});
  const [reState, reenviar, reenviando] = useActionState(reenviarCodigoRegistro, {});
  return (
    <div className="space-y-4">
      <form action={action} className="space-y-3">
        <input type="hidden" name="email" value={email} />
        <input type="hidden" name="dest" value={dest} />
        <CodeInput />
        <Mensajes state={state} />
        <button type="submit" disabled={pending} className={primary}>
          {pending && <Spinner />}
          {pending ? "Verificando…" : "Confirmar"}
        </button>
      </form>
      <form action={reenviar} className="text-center">
        <input type="hidden" name="email" value={email} />
        <Mensajes state={reState} />
        <button
          type="submit"
          disabled={reenviando}
          className="mt-2 text-sm text-brand-300 hover:underline disabled:opacity-60"
        >
          {reenviando ? "Enviando…" : "No me llegó, reenviar código"}
        </button>
      </form>
    </div>
  );
}

export function ResetRequestForm({ dest }: { dest: string }) {
  const [state, action, pending] = useActionState(pedirCodigoReset, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="dest" value={dest} />
      <label className="block">
        <Label>Email de tu cuenta</Label>
        <input name="email" type="email" required autoComplete="email" placeholder="tu@email.com" className={input} />
      </label>
      <Mensajes state={state} />
      <button type="submit" disabled={pending} className={primary}>
        {pending && <Spinner />}
        {pending ? "Enviando…" : "Enviarme un código"}
      </button>
    </form>
  );
}

export function ResetForm({ email, dest }: { email: string; dest: string }) {
  const [state, action, pending] = useActionState(cambiarPassword, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="email" value={email} />
      <input type="hidden" name="dest" value={dest} />
      <label className="block">
        <Label>Código que te llegó por mail</Label>
        <CodeInput />
      </label>
      <label className="block">
        <Label>Contraseña nueva</Label>
        <PasswordInput name="password" autoComplete="new-password" />
      </label>
      <Mensajes state={state} />
      <button type="submit" disabled={pending} className={primary}>
        {pending && <Spinner />}
        {pending ? "Guardando…" : "Cambiar contraseña y entrar"}
      </button>
    </form>
  );
}
