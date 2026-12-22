// Restablece la contraseña de un usuario del panel (para quien la olvidó). Lo corre quien administra el sistema.
// Uso: node --env-file=apps/web/.env.local packages/db/scripts/restablecer-contrasena.mjs <correo> [--quitar-mfa]
// --quitar-mfa borra también su autenticador (TOTP) por si perdió el teléfono: en su próximo ingreso lo configura de nuevo.
// La contraseña se pide por teclado (oculta); no se acepta como argumento para que no quede en el historial.
import postgres from "postgres";
import readline from "node:readline";

const argumentos = process.argv.slice(2);
const quitarMfa = argumentos.includes("--quitar-mfa");
const [correo] = argumentos.filter((a) => a !== "--quitar-mfa");
if (!correo) { console.error("Uso: restablecer-contrasena.mjs <correo> [--quitar-mfa]"); process.exit(1); }
const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DIRECT_URL } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !DIRECT_URL) throw new Error("Faltan variables de entorno (usa --env-file)");
const cab = { Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`, apikey: SUPABASE_SERVICE_ROLE_KEY, "Content-Type": "application/json" };

function pedirOculto(pregunta) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(pregunta)) process.stdout.write(s); };
    rl.question(pregunta, (r) => { rl.close(); process.stdout.write("\n"); resolve(r); });
  });
}

const sql = postgres(DIRECT_URL, { max: 1, prepare: false });
try {
  // Solo usuarios que existen en el panel (no cualquier cuenta de Auth).
  const [u] = await sql`select u.id, p.nombre, p.activo from auth.users u join usuario_panel p on p.id = u.id where lower(u.email) = ${correo.toLowerCase()}`;
  if (!u) { console.error("No hay un usuario del panel con ese correo."); process.exit(1); }
  if (!u.activo) console.warn("Aviso: ese usuario está DESACTIVADO en el panel; aunque cambie la contraseña no podrá entrar.");

  const nueva = await pedirOculto(`Nueva contraseña para ${u.nombre} (mínimo 12 caracteres): `);
  const repetir = await pedirOculto("Repite la contraseña: ");
  if (nueva !== repetir) { console.error("No coinciden."); process.exit(1); }
  if (nueva.length < 12) { console.error("Mínimo 12 caracteres."); process.exit(1); }

  const r = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${u.id}`, { method: "PUT", headers: cab, body: JSON.stringify({ password: nueva }) });
  if (!r.ok) { const c = await r.json().catch(() => ({})); console.error("Supabase Auth rechazó el cambio:", c.msg ?? c.message ?? r.status); process.exit(1); }

  let factoresQuitados = 0;
  if (quitarMfa) {
    const factores = await sql`select id from auth.mfa_factors where user_id = ${u.id}`;
    for (const f of factores) {
      const d = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${u.id}/factors/${f.id}`, { method: "DELETE", headers: cab });
      if (d.ok) factoresQuitados++; else console.error("No se pudo quitar un autenticador:", d.status);
    }
  }
  await sql`insert into auditoria (usuario_id, accion, detalle) values (null, 'contrasena_restablecida', ${sql.json({ usuarioId: u.id, mfaRestablecido: quitarMfa, factoresQuitados })})`;
  console.log(`Contraseña actualizada para ${correo}.${quitarMfa ? ` Autenticadores quitados: ${factoresQuitados}.` : ""}`);
} finally {
  await sql.end();
}
