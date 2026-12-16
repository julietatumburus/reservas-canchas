/** Solo destinos internos del mismo sitio (evita open redirect). */
export function safeDest(raw: string | undefined | null): string {
  const d = String(raw ?? "");
  // Debe ser un path absoluto simple: sin "//", sin "\\" ni caracteres de
  // control (los browsers tratan "/\\evil.com" como "//evil.com").
  if (!d.startsWith("/") || d.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(d)) {
    return "/post-login";
  }
  try {
    const u = new URL(d, "http://x.invalid");
    const out = u.pathname + u.search + u.hash;
    // Re-chequear después de normalizar ("/..//evil.com" → "//evil.com").
    if (u.origin !== "http://x.invalid" || out.startsWith("//")) return "/post-login";
    return out;
  } catch {
    return "/post-login";
  }
}
