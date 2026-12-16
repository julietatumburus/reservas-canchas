// Template de mail con la marca MiCancha. HTML con tablas + estilos inline
// (lo que soportan Gmail, Outlook, Apple Mail). Todo texto que venga del
// usuario tiene que pasar por esc() antes de entrar acá.

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const C = {
  bg: "#eef1f5",
  dark: "#1a1d24",
  card: "#ffffff",
  text: "#0f172a",
  muted: "#64748b",
  line: "#e2e8f0",
  brand: "#1f7ad4",
  accent: "#c2e636",
  accentSoft: "#dcf06b",
};

const FONT = "'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export function appUrl(): string {
  return (process.env.AUTH_URL ?? "").replace(/\/$/, "");
}

type Layout = {
  /** Texto de vista previa (lo que se ve en la bandeja de entrada). */
  preheader: string;
  /** Etiqueta chica arriba del título, ej. "Reserva confirmada". */
  eyebrow?: string;
  title: string;
  /** HTML ya escapado. */
  body: string;
  cta?: { label: string; url: string };
  /** Nota chica al pie de la tarjeta (HTML ya escapado). */
  footnote?: string;
};

export function emailLayout({ preheader, eyebrow, title, body, cta, footnote }: Layout): string {
  const base = appUrl();
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:${C.bg};font-family:${FONT};color:${C.text}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg}">
<tr><td align="center" style="padding:28px 14px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
    <tr><td style="background:${C.dark};border-radius:18px 18px 0 0;padding:22px 28px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td style="font-size:22px;font-weight:800;letter-spacing:-0.5px;color:#ffffff">
          <span style="display:inline-block;width:30px;height:30px;line-height:30px;text-align:center;border-radius:9px;background:${C.accent};color:${C.dark};font-size:17px;margin-right:8px;vertical-align:middle">M</span><span style="vertical-align:middle">Mi<span style="color:${C.accentSoft}">Cancha</span></span>
        </td>
        <td align="right" style="font-size:12px;color:#94a3b8">Padel · Tenis</td>
      </tr></table>
    </td></tr>
    <tr><td style="height:4px;background:${C.brand};background-image:linear-gradient(90deg,${C.brand},${C.accent});font-size:0;line-height:0">&nbsp;</td></tr>
    <tr><td style="background:${C.card};padding:30px 28px 26px;border-radius:0 0 18px 18px">
      ${eyebrow ? `<div style="font-size:12px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:${C.brand};margin:0 0 8px">${esc(eyebrow)}</div>` : ""}
      <h1 style="margin:0 0 18px;font-size:24px;line-height:1.25;font-weight:800;color:${C.text}">${esc(title)}</h1>
      <div style="font-size:15px;line-height:1.6;color:${C.text}">${body}</div>
      ${cta ? button(cta.label, cta.url) : ""}
      ${footnote ? `<p style="margin:26px 0 0;padding-top:16px;border-top:1px solid ${C.line};font-size:12.5px;line-height:1.5;color:${C.muted}">${footnote}</p>` : ""}
    </td></tr>
    <tr><td align="center" style="padding:20px 10px 0;font-size:12px;line-height:1.6;color:${C.muted}">
      Enviado por <strong style="color:${C.text}">MiCancha</strong> · reservas de padel y tenis online<br>
      ${base ? `<a href="${base}" style="color:${C.muted}">${esc(base.replace(/^https?:\/\//, ""))}</a>` : ""}
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
}

export function button(label: string, url: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:26px 0 0"><tr>
    <td style="border-radius:12px;background:${C.accent}">
      <a href="${esc(url)}" style="display:inline-block;padding:13px 24px;font-size:15px;font-weight:700;color:${C.dark};text-decoration:none;border-radius:12px">${esc(label)} →</a>
    </td></tr></table>`;
}

/** Tabla de datos (label → valor). Los valores tienen que venir escapados. */
export function details(rows: [string, string | null | undefined | false][]): string {
  const visibles = rows.filter((r): r is [string, string] => !!r[1]);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 0;background:#f8fafc;border:1px solid ${C.line};border-radius:14px">
    ${visibles
      .map(
        ([l, v], i) => `<tr>
      <td style="padding:11px 16px;font-size:13px;color:${C.muted};width:38%;${i ? `border-top:1px solid ${C.line};` : ""}">${esc(l)}</td>
      <td style="padding:11px 16px;font-size:14px;font-weight:700;color:${C.text};${i ? `border-top:1px solid ${C.line};` : ""}">${v}</td>
    </tr>`,
      )
      .join("")}
  </table>`;
}

/** Código OTP grande, fácil de copiar. */
export function codeBox(code: string): string {
  return `<div style="margin:22px 0 6px;text-align:center">
    <div style="display:inline-block;padding:16px 26px;border-radius:14px;background:${C.dark};color:${C.accentSoft};font-family:'SFMono-Regular',Consolas,Menlo,monospace;font-size:34px;font-weight:800;letter-spacing:10px">${esc(code)}</div>
  </div>`;
}

export function p(html: string): string {
  return `<p style="margin:0 0 14px">${html}</p>`;
}

export function badge(text: string): string {
  return `<span style="display:inline-block;padding:3px 9px;border-radius:999px;background:#ecfccb;color:#3f6212;font-size:12px;font-weight:700">${esc(text)}</span>`;
}
