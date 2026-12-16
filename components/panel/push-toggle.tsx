"use client";

import { useEffect, useState, useTransition } from "react";
import {
  guardarSuscripcionPush,
  borrarSuscripcionPush,
  enviarPushDePrueba,
} from "@/app/push-actions";

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; ++i) out[i] = raw.charCodeAt(i);
  return out;
}

type Estado = "cargando" | "no-soportado" | "ios-instalar" | "bloqueado" | "inactivo" | "activo";

/** Activa/desactiva las notificaciones push de nuevas reservas en ESTE dispositivo. */
export function PushToggle() {
  const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const [estado, setEstado] = useState<Estado>("cargando");
  const [sub, setSub] = useState<PushSubscription | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    (async () => {
      const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
      const standalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true;
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        setEstado(ios && !standalone ? "ios-instalar" : "no-soportado");
        return;
      }
      if (ios && !standalone) {
        setEstado("ios-instalar");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js", {
        scope: "/",
        updateViaCache: "none",
      });
      const actual = await reg.pushManager.getSubscription();
      setSub(actual);
      if (Notification.permission === "denied") setEstado("bloqueado");
      else setEstado(actual ? "activo" : "inactivo");
    })().catch(() => setEstado("no-soportado"));
  }, []);

  function activar() {
    setMsg(null);
    start(async () => {
      try {
        const perm = await Notification.requestPermission();
        if (perm !== "granted") {
          setEstado(perm === "denied" ? "bloqueado" : "inactivo");
          return;
        }
        const reg = await navigator.serviceWorker.ready;
        const nueva = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapid!),
        });
        const res = await guardarSuscripcionPush(JSON.parse(JSON.stringify(nueva)), navigator.userAgent);
        if (res?.error) {
          setMsg(res.error);
          return;
        }
        setSub(nueva);
        setEstado("activo");
        await enviarPushDePrueba();
        setMsg("Listo. Te mandamos una notificación de prueba.");
      } catch {
        setMsg("No se pudieron activar las notificaciones en este dispositivo.");
      }
    });
  }

  function desactivar() {
    setMsg(null);
    start(async () => {
      if (sub) {
        await borrarSuscripcionPush(sub.endpoint);
        await sub.unsubscribe().catch(() => {});
      }
      setSub(null);
      setEstado("inactivo");
    });
  }

  if (!vapid) {
    return (
      <p className="text-xs text-amber-200">
        Las notificaciones push todavía no están configuradas en la plataforma (claves VAPID).
      </p>
    );
  }

  return (
    <div className="space-y-2 text-sm">
      {estado === "cargando" && <p className="text-slate-400">Revisando este dispositivo…</p>}
      {estado === "no-soportado" && (
        <p className="text-slate-400">Este navegador no soporta notificaciones push.</p>
      )}
      {estado === "ios-instalar" && (
        <p className="text-slate-300">
          En iPhone primero instalá la app: tocá <strong>Compartir</strong> (el cuadrado con la
          flecha) → <strong>Agregar a inicio</strong>, abrila desde el ícono y volvé a esta
          pantalla para activarlas.
        </p>
      )}
      {estado === "bloqueado" && (
        <p className="text-amber-200">
          Bloqueaste las notificaciones para este sitio. Habilitalas desde la configuración del
          navegador (candado junto a la dirección) y recargá.
        </p>
      )}
      {estado === "inactivo" && (
        <button
          type="button"
          onClick={activar}
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-brand-400 to-accent-400 px-4 py-2.5 text-sm font-semibold text-[#06121f] disabled:opacity-60"
        >
          {pending && (
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
          )}
          {pending ? "Activando…" : "🔔 Activar notificaciones en este dispositivo"}
        </button>
      )}
      {estado === "activo" && (
        <div className="flex flex-wrap items-center gap-3">
          <span className="rounded-lg bg-emerald-500/15 px-3 py-1.5 text-emerald-200">
            🔔 Activadas en este dispositivo
          </span>
          <button
            type="button"
            onClick={desactivar}
            disabled={pending}
            className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/5 disabled:opacity-60"
          >
            {pending ? "Desactivando…" : "Desactivar"}
          </button>
        </div>
      )}
      {msg && <p className="text-xs text-slate-300">{msg}</p>}
    </div>
  );
}
