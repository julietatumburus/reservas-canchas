import sharp from "sharp";

// Validación y re-procesado de imágenes subidas (logo del club).
//
// Seguridad:
// - Se mira el CONTENIDO (magic bytes), no la extensión ni el type del browser.
// - Solo PNG / JPEG / WEBP. Nada de SVG (puede llevar <script>) ni GIF/HTML.
// - Se decodifica y se vuelve a codificar desde cero con sharp: el archivo que
//   guardamos es una imagen nueva (sin metadata EXIF ni bytes "colados" de un
//   archivo políglota).
// - Límite de tamaño y de píxeles (evita "bombas" de descompresión).

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_INPUT_PIXELS = 25_000_000; // ~5000×5000
const OUT_SIZE = 512;

type Kind = "png" | "jpeg" | "webp";

function sniff(buf: Buffer): Kind | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "png";
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

export type ProcessedImage = { data: Buffer; mime: "image/webp" };

export async function processLogo(
  file: File | null,
): Promise<{ ok: true; image: ProcessedImage } | { ok: false; error: string }> {
  if (!file || typeof file === "string" || file.size === 0) {
    return { ok: false, error: "Elegí una imagen." };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, error: "La imagen pesa más de 2 MB." };
  }
  const buf = Buffer.from(await file.arrayBuffer());
  const kind = sniff(buf);
  if (!kind) {
    return { ok: false, error: "Formato no permitido. Subí un PNG, JPG o WEBP." };
  }

  try {
    const img = sharp(buf, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error", animated: false });
    const meta = await img.metadata();
    // El formato decodificado tiene que coincidir con lo que dicen los bytes.
    if (meta.format !== kind) {
      return { ok: false, error: "La imagen no es válida." };
    }
    const data = await img
      .rotate() // respeta la orientación EXIF y después la descarta
      .resize(OUT_SIZE, OUT_SIZE, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 86 })
      .toBuffer(); // sharp no copia metadata salvo que se pida
    return { ok: true, image: { data, mime: "image/webp" } };
  } catch {
    return { ok: false, error: "No pudimos leer la imagen. Probá con otro archivo." };
  }
}
