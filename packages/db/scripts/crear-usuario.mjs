// Crea un usuario del panel: cuenta en Supabase Auth + fila en usuario_panel.
// Uso: node --env-file=apps/web/.env.local packages/db/scripts/crear-usuario.mjs <correo> "<Nombre>" <admin|asesor> [--google]
// Con --google no se pide contraseña: se genera una aleatoria que nadie conoce (la persona entra con su cuenta de Google,
// que debe usar ESTE MISMO correo; aun así tendrá que configurar su autenticador la primera vez).
// La contraseña se pide por teclado (oculta); no se acepta como argumento para que no quede en el historial.
import postgres from "postgres";
import readline from "node:readline";
import { randomBytes } from "node:crypto";

const argumentos = process.argv.slice(2);
const soloGoogle = argumentos.includes("--google");
const [correo, nombre, rol] = argumentos.filter((a) => a !== "--google");
if (!correo || !nombre || !["admin", "asesor"].includes(rol ?? "")) {
  console.error('Uso: crear-usuario.mjs <correo> "<Nombre>" <admin|asesor> [--google]');
  process.exit(1);
}
const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DIRECT_URL } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !DIRECT_URL) throw new Error("Faltan variables de entorno (usa --env-file)");

function pedirOculto(pregunta) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(pregunta)) process.stdout.write(s); };
    rl.question(pregunta, (r) => { rl.close(); process.stdout.write("\n"); resolve(r); });
  });
}

let contrasena;
if (soloGoogle) {
  contrasena = randomBytes(32).toString("base64url"); // nadie la ve ni la necesita
} else {
  contrasena = await pedirOculto("Contraseña (mínimo 12 caracteres): ");
  const repetir = await pedirOculto("Repite la contraseña: ");
  if (contrasena !== repetir) { console.error("No coinciden."); process.exit(1); }
  if (contrasena.length < 12) { console.error("Mínimo 12 caracteres."); process.exit(1); }
}

const r = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
  method: "POST",
  headers: { Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`, apikey: SUPABASE_SERVICE_ROLE_KEY, "Content-Type": "application/json" },
  body: JSON.stringify({ email: correo.toLowerCase(), password: contrasena, email_confirm: true }),
});
const cuerpo = await r.json();
if (!r.ok) { console.error("Supabase Auth rechazó la alta:", cuerpo.msg ?? cuerpo.message ?? r.status); process.exit(1); }

const sql = postgres(DIRECT_URL, { max: 1, prepare: false });
try {
  await sql`insert into usuario_panel (id, nombre, rol) values (${cuerpo.id}, ${nombre}, ${rol})`;
  console.log(`Creado: ${correo} (${rol}).${soloGoogle ? " Entra con «Continuar con Google» usando este mismo correo." : ""} Al entrar por primera vez deberá configurar su autenticador.`);
} catch (e) {
  console.error("La cuenta de Auth se creó pero falló usuario_panel:", e.message, "\nid:", cuerpo.id);
  process.exitCode = 1;
} finally {
  await sql.end();
}
