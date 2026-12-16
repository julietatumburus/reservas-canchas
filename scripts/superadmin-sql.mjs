// Genera la query SQL para crear (o actualizar) un SUPERADMIN con contraseña.
// La contraseña se pide por consola y solo sale su hash (scrypt, mismo formato
// que lib/password.ts). Uso:
//
//   node scripts/superadmin-sql.mjs tu@email.com
//
// Después pegá la query en la base (psql / terminal de Coolify).
import crypto from "node:crypto";
import readline from "node:readline";

const email = (process.argv[2] ?? "").trim().toLowerCase();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
  console.error("Uso: node scripts/superadmin-sql.mjs tu@email.com");
  process.exit(1);
}

// Una sola interfaz para todas las preguntas (si no, con stdin en pipe la
// primera se come todo). Lo que se escribe no se muestra en pantalla.
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
let hidden = false;
const origWrite = rl._writeToOutput?.bind(rl);
rl._writeToOutput = (str) => {
  if (!hidden) origWrite?.(str);
};
// Cola de líneas: funciona tanto tipeando como con stdin en pipe.
const lines = [];
const waiting = [];
rl.on("line", (l) => (waiting.length ? waiting.shift()(l) : lines.push(l)));
function ask(q) {
  process.stdout.write(q);
  hidden = true;
  return new Promise((resolve) => {
    const done = (a) => {
      hidden = false;
      process.stdout.write("\n");
      resolve(a);
    };
    if (lines.length) done(lines.shift());
    else waiting.push(done);
  });
}

const pwd = await ask("Contraseña (mín. 8): ");
const pwd2 = await ask("Repetila: ");
rl.close();
if (pwd !== pwd2) {
  console.error("No coinciden.");
  process.exit(1);
}
if (pwd.length < 8) {
  console.error("Tiene que tener al menos 8 caracteres.");
  process.exit(1);
}

const salt = crypto.randomBytes(16);
const hash = crypto.scryptSync(pwd, salt, 64);
const stored = `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
const id = "c" + crypto.randomBytes(12).toString("hex");
const q = (s) => `'${s.replace(/'/g, "''")}'`;

console.log(`
-- Crea el usuario o, si ya existe, le pone la contraseña y lo hace SUPERADMIN.
INSERT INTO "User" ("id", "email", "name", "role", "passwordHash", "emailVerified", "createdAt", "updatedAt")
VALUES (${q(id)}, ${q(email)}, ${q(email.split("@")[0])}, 'SUPERADMIN', ${q(stored)}, NOW(), NOW(), NOW())
ON CONFLICT ("email") DO UPDATE SET
  "passwordHash"   = EXCLUDED."passwordHash",
  "role"           = 'SUPERADMIN',
  "blockedAt"      = NULL,
  "emailVerified"  = COALESCE("User"."emailVerified", NOW()),
  "sessionVersion" = "User"."sessionVersion" + 1,
  "updatedAt"      = NOW();
`);
