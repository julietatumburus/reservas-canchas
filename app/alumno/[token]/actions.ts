"use server";

import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { aceptarInvitacionAlumno } from "@/lib/alumno-invite";
import { hit, HOUR } from "@/lib/rate-limit";

export async function aceptarInvitacion(fd: FormData) {
  const token = String(fd.get("token") ?? "");
  const session = await auth();
  if (!session?.user) redirect(`/ingresar?callbackUrl=${encodeURIComponent(`/alumno/${token}`)}`);
  if (!hit(`alumno-accept:${session.user.id}`, 20, HOUR)) redirect(`/alumno/${token}?error=1`);
  let ok = false;
  try {
    const r = await aceptarInvitacionAlumno(token, { id: session.user.id, email: session.user.email });
    ok = "ok" in r;
  } catch {
    ok = false;
  }
  redirect(ok ? "/mis-clases?bienvenido=1" : `/alumno/${token}?error=1`);
}
