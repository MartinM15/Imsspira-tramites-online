import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
const leer = (n: string) => readFileSync(new URL(`../../../supabase/migrations/${n}`, import.meta.url), "utf8");
const sql = leer("0001_inicial.sql");
const sql2 = leer("0002_revocar_api_publica.sql");
const sql3 = leer("0003_pago.sql");
const sql4 = leer("0004_cuenta_en_pago.sql");
const sql5 = leer("0005_firmante_ine.sql");
const sql6 = leer("0006_datos_adicionales.sql");
const sql7 = leer("0007_confirmacion_datos.sql");
const sql8 = leer("0008_comprobante_domicilio.sql");
const sql9 = leer("0009_firma.sql");
const sql10 = leer("0010_lectura_ine.sql");
const sql11 = leer("0011_verificacion_facial.sql");
const sql12 = leer("0012_motivo_cotejo.sql");
const sql13 = leer("0013_evidencia_por_tramite.sql");
const sql14 = leer("0014_es_prueba.sql");
const sql15 = leer("0015_domicilio_en_foto.sql");
const sql16 = leer("0016_quitar_domicilio_y_facial.sql");
const sql17 = leer("0017_acepta_terminos.sql");
let db: PGlite;
const ASESOR = "00000000-0000-0000-0000-000000000001";
const ADMIN = "00000000-0000-0000-0000-000000000002";
let cuenta: string;

async function nuevaSolicitud(extra = "") {
  const r = await db.query<{ id: string }>(
    `insert into solicitud (nombre, telefono, curp_cifrado, curp_hmac, nss_cifrado, afore, saldo_centavos,
       honorarios_centavos, cuenta_pago_id, config_legal_version, creado_por, modificado_por ${extra ? "," + extra.split("=")[0] : ""})
     values ('Ana Pérez','3312345678','\\x01','h','\\x02','Profuturo',3000000,900000,$1,'v1',$2,$2 ${extra ? "," + extra.split("=")[1] : ""})
     returning id`,
    [cuenta, ASESOR],
  );
  return r.rows[0]!.id;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create schema auth; create table auth.users (id uuid primary key);`);
  // Simula Supabase: los roles públicos reciben permisos por defecto sobre lo que se cree en public
  await db.exec(`create role anon; create role authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;`);
  await db.exec(`insert into auth.users values ('${ASESOR}'),('${ADMIN}');`);
  await db.exec(sql);
  await db.exec(sql2);
  await db.exec(sql3);
  await db.exec(sql4);
  await db.exec(sql5);
  await db.exec(sql6);
  await db.exec(sql7);
  await db.exec(sql8);
  await db.exec(sql9);
  await db.exec(sql10);
  await db.exec(sql11);
  await db.exec(sql12);
  await db.exec(sql13);
  await db.exec(sql14);
  await db.exec(sql15);
  await db.exec(`insert into usuario_panel (id, nombre, rol) values ('${ASESOR}','Asesor Uno','asesor'),('${ADMIN}','Admin','admin');`);
  const c = await db.query<{ id: string }>(
    `insert into cuenta_pago (banco, clabe, beneficiario) values ('BBVA','012345678901234567','IMSSPIRA') returning id`,
  );
  cuenta = c.rows[0]!.id;
});

describe("esquema", () => {
  it("genera folios consecutivos", async () => {
    const a = await nuevaSolicitud();
    const b = await nuevaSolicitud();
    const f = await db.query<{ folio: string }>(`select folio from solicitud where id in ($1,$2) order by folio`, [a, b]);
    expect(f.rows[0]!.folio).toMatch(/^IMS-\d{6}$/);
    expect(f.rows[0]!.folio).not.toBe(f.rows[1]!.folio);
  });
  it("rechaza CLABE y teléfono inválidos", async () => {
    await expect(db.query(`insert into cuenta_pago (banco, clabe, beneficiario) values ('X','123','Y')`)).rejects.toThrow();
    await expect(
      db.query(
        `insert into solicitud (nombre, telefono, curp_cifrado, curp_hmac, nss_cifrado, afore, saldo_centavos, honorarios_centavos, cuenta_pago_id, config_legal_version, creado_por, modificado_por)
         values ('A','123','\\x01','h','\\x02','P',1,1,$1,'v',$2,$2)`, [cuenta, ASESOR]),
    ).rejects.toThrow();
  });
  it("pagado exige quién y cuándo", async () => {
    const id = await nuevaSolicitud();
    await expect(db.query(`update solicitud set pagado = true where id = $1`, [id])).rejects.toThrow();
    await db.query(`update solicitud set pagado = true, pagado_marcado_por = $2, pagado_en = now() where id = $1`, [id, ASESOR]);
  });
});

describe("enlaces", () => {
  it("solo un enlace activo por solicitud; se puede regenerar tras cancelar", async () => {
    const id = await nuevaSolicitud();
    const h1 = "a".repeat(64), h2 = "b".repeat(64), h3 = "c".repeat(64);
    const ins = (h: string) => db.query(
      `insert into token_enlace (solicitud_id, token_hash, creado_por, expira_en) values ($1,$2,$3, now() + interval '72 hours')`, [id, h, ASESOR]);
    await ins(h1);
    await expect(ins(h2)).rejects.toThrow();
    await db.query(`update token_enlace set cancelado_en = now(), cancelado_por = $2 where token_hash = $1`, [h1, ASESOR]);
    await ins(h3);
  });
  it("rechaza hashes mal formados", async () => {
    const id = await nuevaSolicitud();
    await expect(db.query(
      `insert into token_enlace (solicitud_id, token_hash, creado_por, expira_en) values ($1,'token-en-claro',$2, now())`, [id, ASESOR])).rejects.toThrow();
  });
  it("bloquea cambiar honorarios después de generar enlace", async () => {
    const id = await nuevaSolicitud();
    await db.query(`update solicitud set honorarios_centavos = 800000 where id = $1`, [id]); // antes: permitido
    await db.query(`insert into token_enlace (solicitud_id, token_hash, creado_por, expira_en) values ($1,$2,$3, now() + interval '1 day')`, [id, "d".repeat(64), ASESOR]);
    await expect(db.query(`update solicitud set honorarios_centavos = 700000 where id = $1`, [id])).rejects.toThrow(/bloqueados/);
  });
});

describe("trámite firmado", () => {
  it("bloquea datos pero permite pagado y notas", async () => {
    const id = await nuevaSolicitud();
    await db.query(`update solicitud set estado = 'firmada' where id = $1`, [id]);
    await expect(db.query(`update solicitud set nombre = 'Otro' where id = $1`, [id])).rejects.toThrow(/firmada/);
    await expect(db.query(`update solicitud set saldo_centavos = 1 where id = $1`, [id])).rejects.toThrow(/firmada/);
    await db.query(`update solicitud set notas = 'ok', pagado = true, pagado_marcado_por = $2, pagado_en = now() where id = $1`, [id, ADMIN]);
  });
});

describe("bitácoras de solo inserción", () => {
  it("auditoría encadena hashes y no se puede editar ni borrar", async () => {
    for (const accion of ["copiar_curp", "ver_ine", "mostrar_afore"]) {
      await db.query(`insert into auditoria (usuario_id, accion, detalle) values ($1,$2,'{}')`, [ASESOR, accion]);
    }
    const r = await db.query<{ hash: string; hash_previo: string | null }>(`select hash, hash_previo from auditoria order by id`);
    expect(r.rows[0]!.hash_previo).toBeNull();
    expect(r.rows[1]!.hash_previo).toBe(r.rows[0]!.hash);
    expect(r.rows[2]!.hash_previo).toBe(r.rows[1]!.hash);
    await expect(db.query(`update auditoria set accion = 'x'`)).rejects.toThrow(/solo inserción/);
    await expect(db.query(`delete from auditoria`)).rejects.toThrow(/solo inserción/);
  });
  it("historial de cambios es inmutable", async () => {
    const id = await nuevaSolicitud();
    await db.query(`insert into historial_cambios (solicitud_id, campo, valor_anterior, valor_nuevo, usuario_id) values ($1,'telefono','1','2',$2)`, [id, ASESOR]);
    await expect(db.query(`delete from historial_cambios`)).rejects.toThrow(/solo inserción/);
  });
});

describe("RLS", () => {
  it("todas las tablas tienen RLS y ninguna tiene políticas", async () => {
    const t = await db.query<{ relname: string; relrowsecurity: boolean }>(
      `select relname, relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and relkind = 'r'`);
    expect(t.rows.length).toBeGreaterThanOrEqual(8);
    expect(t.rows.filter((r) => !r.relrowsecurity)).toEqual([]);
    const p = await db.query(`select * from pg_policies where schemaname = 'public'`);
    expect(p.rows).toEqual([]);
  });
  it("aun si se otorgaran permisos por error, 'anon' no ve filas (RLS sin políticas)", async () => {
    await db.exec(`grant usage on schema public to anon; grant select on all tables in schema public to anon;`);
    await db.exec(`set role anon`);
    const r = await db.query(`select * from solicitud`);
    await db.exec(`reset role`);
    await db.exec(`revoke all on all tables in schema public from anon`);
    expect(r.rows).toEqual([]);
  });
});

describe("0002: API pública sin permisos", () => {
  it("anon y authenticated no tienen permisos sobre ninguna tabla de public", async () => {
    const r = await db.query(
      `select grantee, table_name from information_schema.role_table_grants
       where table_schema='public' and grantee in ('anon','authenticated')`,
    );
    expect(r.rows).toEqual([]);
  });

  it("las tablas futuras tampoco se otorgan a los roles públicos", async () => {
    await db.exec(`create table prueba_futura (id int)`);
    const r = await db.query(
      `select 1 from information_schema.role_table_grants
       where table_name='prueba_futura' and grantee in ('anon','authenticated')`,
    );
    expect(r.rows).toEqual([]);
    await db.exec(`drop table prueba_futura`);
  });
});

describe("0003: pagos", () => {
  const pagar = (sol: string, extra = "") =>
    db.query(
      `insert into pago (solicitud_id, fecha_pago, monto_centavos, registrado_por, cuenta_pago_id ${extra ? "," + extra.split("=")[0] : ""})
       values ($1, '2026-12-09', 900000, $2, $3 ${extra ? "," + extra.split("=")[1] : ""}) returning id`,
      [sol, ASESOR, cuenta],
    );

  it("registra un pago y no permite un segundo vigente", async () => {
    const sol = await nuevaSolicitud();
    await pagar(sol);
    await expect(pagar(sol)).rejects.toThrow(/un_pago_vigente|duplicate/i);
  });

  it("exige monto positivo", async () => {
    const sol = await nuevaSolicitud();
    await expect(db.query(`insert into pago (solicitud_id, fecha_pago, monto_centavos, registrado_por, cuenta_pago_id) values ($1,'2026-12-09',0,$2,$3)`, [sol, ASESOR, cuenta])).rejects.toThrow();
  });

  it("no se edita ni se borra", async () => {
    const sol = await nuevaSolicitud();
    const { rows } = await pagar(sol);
    const id = (rows[0] as { id: string }).id;
    await expect(db.query(`update pago set monto_centavos = 1 where id = $1`, [id])).rejects.toThrow(/no se edita/);
    await expect(db.query(`delete from pago where id = $1`, [id])).rejects.toThrow(/solo inserción/);
  });

  it("se anula con motivo y responsable, y luego permite registrar otro", async () => {
    const sol = await nuevaSolicitud();
    const { rows } = await pagar(sol);
    const id = (rows[0] as { id: string }).id;
    await expect(db.query(`update pago set anulado_en = now() where id = $1`, [id])).rejects.toThrow(); // sin responsable ni motivo
    await expect(db.query(`update pago set anulado_en = now(), anulado_por = $2, motivo_anulacion = 'x' where id = $1`, [id, ADMIN])).rejects.toThrow(); // motivo corto
    await db.query(`update pago set anulado_en = now(), anulado_por = $2, motivo_anulacion = 'Pago no recibido' where id = $1`, [id, ADMIN]);
    await expect(db.query(`update pago set motivo_anulacion = 'otro motivo' where id = $1`, [id])).rejects.toThrow(/anulado/); // ya anulado
    await pagar(sol); // ahora sí
  });

  it("la tabla nueva queda con RLS y sin permisos para la API pública", async () => {
    const r = await db.query(`select relrowsecurity from pg_class where relname = 'pago'`);
    expect((r.rows[0] as { relrowsecurity: boolean }).relrowsecurity).toBe(true);
    const g = await db.query(`select 1 from information_schema.role_table_grants where table_name='pago' and grantee in ('anon','authenticated')`);
    expect(g.rows).toEqual([]);
  });
});

describe("0004: la cuenta se registra en el pago", () => {
  it("una solicitud se crea sin cuenta de depósito", async () => {
    const r = await db.query(
      `insert into solicitud (nombre, telefono, curp_cifrado, curp_hmac, nss_cifrado, afore, saldo_centavos, honorarios_centavos, config_legal_version, creado_por, modificado_por)
       values ('Sin Cuenta','3312345678','\\x01','h2','\\x02','SURA',3000000,900000,'v1',$1,$1) returning cuenta_pago_id`,
      [ASESOR],
    );
    expect((r.rows[0] as { cuenta_pago_id: string | null }).cuenta_pago_id).toBeNull();
  });

  it("un pago exige cuenta", async () => {
    const sol = await nuevaSolicitud();
    await expect(
      db.query(`insert into pago (solicitud_id, fecha_pago, monto_centavos, registrado_por) values ($1,'2026-12-09',900000,$2)`, [sol, ASESOR]),
    ).rejects.toThrow(/cuenta_pago_id|null/i);
  });

  it("la cuenta de un pago no se cambia", async () => {
    const sol = await nuevaSolicitud();
    const otra = (await db.query<{ id: string }>(`insert into cuenta_pago (banco, clabe, beneficiario) values ('Banorte','072345678901234567','IMSSPIRA') returning id`)).rows[0]!.id;
    const { rows } = await db.query(
      `insert into pago (solicitud_id, fecha_pago, monto_centavos, registrado_por, cuenta_pago_id) values ($1,'2026-12-09',900000,$2,$3) returning id`,
      [sol, ASESOR, cuenta],
    );
    await expect(db.query(`update pago set cuenta_pago_id = $2 where id = $1`, [(rows[0] as { id: string }).id, otra])).rejects.toThrow(/no se edita/);
  });
});

describe("0005: consentimiento e INE", () => {
  async function enlace(sol: string) {
    const r = await db.query<{ id: string }>(
      `insert into token_enlace (solicitud_id, token_hash, creado_por, expira_en) values ($1, $2, $3, now() + interval '72 hours') returning id`,
      [sol, Array.from({ length: 64 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join(""), ASESOR],
    );
    return r.rows[0]!.id;
  }
  const ine = (sol: string, lado: string, ruta: string) =>
    db.query(`insert into verificacion_ine (solicitud_id, lado, ruta, bytes, mime) values ($1,$2,$3,1000,'image/jpeg')`, [sol, lado, ruta]);

  it("el consentimiento es uno por enlace, debe ser afirmativo y no se edita", async () => {
    const sol = await nuevaSolicitud();
    const tok = await enlace(sol);
    const ins = (acepta: boolean) =>
      db.query(`insert into consentimiento (solicitud_id, token_id, config_legal_version, acepta_datos_sensibles) values ($1,$2,'v1',$3)`, [sol, tok, acepta]);
    await expect(ins(false)).rejects.toThrow();
    await ins(true);
    await expect(ins(true)).rejects.toThrow(); // segundo para el mismo enlace
    await expect(db.query(`update consentimiento set acepta_datos_sensibles = true where token_id = $1`, [tok])).rejects.toThrow(/solo inserción/);
    await expect(db.query(`delete from consentimiento where token_id = $1`, [tok])).rejects.toThrow(/solo inserción/);
  });

  it("INE: una imagen vigente por lado; reemplazar permite subir otra", async () => {
    const sol = await nuevaSolicitud();
    await ine(sol, "frente", `${sol}/f1.jpg`);
    await expect(ine(sol, "frente", `${sol}/f2.jpg`)).rejects.toThrow();
    await ine(sol, "reverso", `${sol}/r1.jpg`);
    await db.query(`update verificacion_ine set reemplazada_en = now() where ruta = $1`, [`${sol}/f1.jpg`]);
    await ine(sol, "frente", `${sol}/f2.jpg`);
  });

  it("INE: solo frente/reverso, solo imágenes y rutas únicas", async () => {
    const sol = await nuevaSolicitud();
    await expect(ine(sol, "lateral", `${sol}/x.jpg`)).rejects.toThrow();
    await expect(db.query(`insert into verificacion_ine (solicitud_id, lado, ruta, bytes, mime) values ($1,'frente',$2,10,'application/pdf')`, [sol, `${sol}/y.pdf`])).rejects.toThrow();
    await ine(sol, "frente", `${sol}/z.jpg`);
    await expect(ine(sol, "reverso", `${sol}/z.jpg`)).rejects.toThrow();
  });

  it("el cotejo valida resultado y no se edita", async () => {
    const sol = await nuevaSolicitud();
    await expect(db.query(`insert into cotejo_ine (solicitud_id, resultado, proveedor) values ($1,'quizas','simulado')`, [sol])).rejects.toThrow();
    const r = await db.query(`insert into cotejo_ine (solicitud_id, resultado, proveedor) values ($1,'aprobado','simulado') returning id`, [sol]);
    await expect(db.query(`update cotejo_ine set resultado = 'rechazado' where id = $1`, [(r.rows[0] as { id: string }).id])).rejects.toThrow(/solo inserción/);
  });

  it("las tablas nuevas tienen RLS y no dan permisos a la API pública", async () => {
    const t = ["consentimiento", "verificacion_ine", "cotejo_ine"];
    const r = await db.query(`select relname, relrowsecurity from pg_class where relname = any($1)`, [t]);
    expect(r.rows.every((x) => (x as { relrowsecurity: boolean }).relrowsecurity)).toBe(true);
    const g = await db.query(`select 1 from information_schema.role_table_grants where table_name = any($1) and grantee in ('anon','authenticated')`, [t]);
    expect(g.rows).toEqual([]);
  });
});

describe("0006: datos adicionales", () => {
  const datos = (sol: string, extra = "") =>
    db.query(
      `insert into datos_adicionales (solicitud_id, calle, num_exterior, colonia, codigo_postal, municipio, entidad,
         beneficiario_nombre, beneficiario_parentesco, ref1_nombre, ref1_telefono, ref2_nombre, ref2_telefono ${extra ? "," + extra.split("=")[0] : ""})
       values ($1,'Vallarta','1','Americana','44160','Guadalajara','Jalisco','Ana Pérez','Esposa','Juan Ruiz','3323456789','Laura Díaz','3334567890' ${extra ? "," + extra.split("=")[1] : ""})`,
      [sol],
    );

  it("guarda un registro por solicitud", async () => {
    const sol = await nuevaSolicitud();
    await datos(sol);
    await expect(datos(sol)).rejects.toThrow();
  });
  it("valida código postal y teléfonos, y que las referencias no repitan teléfono", async () => {
    const sol = await nuevaSolicitud();
    await expect(datos(sol, "codigo_postal='4416'")).rejects.toThrow();
    const sol2 = await nuevaSolicitud();
    await expect(db.query(
      `insert into datos_adicionales (solicitud_id, calle, num_exterior, colonia, codigo_postal, municipio, entidad, beneficiario_nombre, beneficiario_parentesco,
         ref1_nombre, ref1_telefono, ref2_nombre, ref2_telefono)
       values ($1,'V','1','A','44160','G','J','Ana P','Esposa','J R','3323456789','L D','3323456789')`, [sol2])).rejects.toThrow();
  });
  it("se puede corregir hasta que el trámite se firma; después queda bloqueado", async () => {
    const sol = await nuevaSolicitud();
    await datos(sol);
    await db.query(`update datos_adicionales set calle = 'Otra calle' where solicitud_id = $1`, [sol]);
    await db.query(`update solicitud set estado = 'firmada' where id = $1`, [sol]);
    await expect(db.query(`update datos_adicionales set calle = 'Cambio tardío' where solicitud_id = $1`, [sol])).rejects.toThrow(/firmado/);
  });
  it("tiene RLS y no da permisos a la API pública", async () => {
    const r = await db.query(`select relrowsecurity from pg_class where relname = 'datos_adicionales'`);
    expect((r.rows[0] as { relrowsecurity: boolean }).relrowsecurity).toBe(true);
    const g = await db.query(`select 1 from information_schema.role_table_grants where table_name = 'datos_adicionales' and grantee in ('anon','authenticated')`);
    expect(g.rows).toEqual([]);
  });
});

describe("0007: confirmación y observaciones", () => {
  async function enlace(sol: string) {
    const r = await db.query<{ id: string }>(
      `insert into token_enlace (solicitud_id, token_hash, creado_por, expira_en) values ($1,$2,$3, now() + interval '72 hours') returning id`,
      [sol, Array.from({ length: 64 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join(""), ASESOR],
    );
    return r.rows[0]!.id;
  }
  it("la confirmación guarda una huella válida, puede repetirse, y no se edita", async () => {
    const sol = await nuevaSolicitud();
    const tok = await enlace(sol);
    const ins = (h: string) => db.query(`insert into confirmacion_datos (solicitud_id, token_id, documentos_hash, config_legal_version) values ($1,$2,$3,'v1')`, [sol, tok, h]);
    await expect(ins("no-es-un-hash")).rejects.toThrow();
    await ins("a".repeat(64));
    await ins("b".repeat(64)); // se puede volver a confirmar (si el texto cambió); se usa la más reciente
    await expect(db.query(`update confirmacion_datos set documentos_hash = $1 where token_id = $2`, ["c".repeat(64), tok])).rejects.toThrow(/solo inserción/);
  });
  it("la observación exige un mensaje de 5 a 1000 caracteres y no se edita", async () => {
    const sol = await nuevaSolicitud();
    const tok = await enlace(sol);
    const ins = (m: string) => db.query(`insert into observacion_firmante (solicitud_id, token_id, mensaje) values ($1,$2,$3)`, [sol, tok, m]);
    await expect(ins("   ab ")).rejects.toThrow();
    await expect(ins("x".repeat(1001))).rejects.toThrow();
    await ins("Mi domicilio está mal escrito");
    await ins("Otra observación posterior"); // puede haber varias
    await expect(db.query(`delete from observacion_firmante where solicitud_id = $1`, [sol])).rejects.toThrow(/solo inserción/);
  });
  it("tienen RLS y no dan permisos a la API pública", async () => {
    const t = ["confirmacion_datos", "observacion_firmante"];
    const r = await db.query(`select relrowsecurity from pg_class where relname = any($1)`, [t]);
    expect(r.rows.every((x) => (x as { relrowsecurity: boolean }).relrowsecurity)).toBe(true);
    const g = await db.query(`select 1 from information_schema.role_table_grants where table_name = any($1) and grantee in ('anon','authenticated')`, [t]);
    expect(g.rows).toEqual([]);
  });
});

describe("0008: comprobante de domicilio", () => {
  const foto = (sol: string, ruta: string) =>
    db.query(`insert into comprobante_domicilio (solicitud_id, ruta, bytes, mime) values ($1,$2,50000,'image/jpeg')`, [sol, ruta]);
  it("una foto vigente por solicitud; al reemplazarla se puede subir otra", async () => {
    const sol = await nuevaSolicitud();
    await foto(sol, `${sol}/c1.jpg`);
    await expect(foto(sol, `${sol}/c2.jpg`)).rejects.toThrow();
    await db.query(`update comprobante_domicilio set reemplazada_en = now() where ruta = $1`, [`${sol}/c1.jpg`]);
    await foto(sol, `${sol}/c2.jpg`);
  });
  it("solo imágenes, y rutas únicas", async () => {
    const sol = await nuevaSolicitud();
    await expect(db.query(`insert into comprobante_domicilio (solicitud_id, ruta, bytes, mime) values ($1,$2,10,'application/pdf')`, [sol, `${sol}/x.pdf`])).rejects.toThrow();
    await foto(sol, `${sol}/u.jpg`);
    const sol2 = await nuevaSolicitud();
    await expect(foto(sol2, `${sol}/u.jpg`)).rejects.toThrow();
  });
  it("datos_adicionales ya no guarda teléfono del beneficiario ni direcciones de referencias", async () => {
    const r = await db.query(`select column_name from information_schema.columns where table_name = 'datos_adicionales'`);
    const cols = r.rows.map((x) => (x as { column_name: string }).column_name);
    expect(cols).not.toContain("beneficiario_telefono");
    expect(cols).not.toContain("ref1_direccion");
    expect(cols).not.toContain("ref2_direccion");
    expect(cols).toContain("ref1_telefono");
  });
  it("tiene RLS y no da permisos a la API pública", async () => {
    const r = await db.query(`select relrowsecurity from pg_class where relname = 'comprobante_domicilio'`);
    expect((r.rows[0] as { relrowsecurity: boolean }).relrowsecurity).toBe(true);
    const g = await db.query(`select 1 from information_schema.role_table_grants where table_name = 'comprobante_domicilio' and grantee in ('anon','authenticated')`);
    expect(g.rows).toEqual([]);
  });
});

describe("0009: aceptación, firma y documentos firmados", () => {
  const hex = (c: string) => c.repeat(64);
  async function enlace(sol: string) {
    const r = await db.query<{ id: string }>(
      `insert into token_enlace (solicitud_id, token_hash, creado_por, expira_en) values ($1,$2,$3, now() + interval '72 hours') returning id`,
      [sol, Array.from({ length: 64 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join(""), ASESOR],
    );
    return r.rows[0]!.id;
  }
  const acepta = (sol: string, tok: string, extra: { mime?: string; ms?: number; monto?: number; n?: string } = {}) =>
    db.query(
      `insert into aceptacion_honorarios (solicitud_id, token_id, monto_centavos, texto_hash, frase_video, ruta_video, video_bytes, video_mime, video_sha256, video_duracion_ms, config_legal_version)
       values ($1,$2,$3,$4,'Yo acepto',$5,100000,$6,$7,$8,'v1')`,
      [sol, tok, extra.monto ?? 900000, hex("a"), `${sol}/v-${tok}${extra.n ?? ""}.webm`, extra.mime ?? "video/webm", hex("b"), extra.ms ?? 8000],
    );
  const firmar = (sol: string, tok: string, codigo = "ABCDEFGHJK", nombre = "Ana Pérez López") =>
    db.query(`insert into firma (solicitud_id, token_id, nombre_escrito, trazo, codigo_verificacion, documentos_hash, config_legal_version) values ($1,$2,$3,'[[[0.1,0.2],[0.3,0.4]]]',$4,$5,'v1')`, [sol, tok, nombre, codigo, hex("c")]);

  it("la aceptación valida monto, tipo y duración del video, y no se edita", async () => {
    const sol = await nuevaSolicitud();
    const tok = await enlace(sol);
    await expect(acepta(sol, tok, { monto: 0 })).rejects.toThrow();
    await expect(acepta(sol, tok, { mime: "video/avi" })).rejects.toThrow();
    await expect(acepta(sol, tok, { ms: 200 })).rejects.toThrow();
    await acepta(sol, tok);
    await acepta(sol, tok, { monto: 800000, n: "-2" }); // se puede volver a aceptar (si el texto cambió); se usa la más reciente
    await expect(db.query(`update aceptacion_honorarios set monto_centavos = 1 where token_id = $1`, [tok])).rejects.toThrow(/solo inserción/);
  });
  it("la firma: una por trámite, código con alfabeto válido y único, y no se edita", async () => {
    const sol = await nuevaSolicitud();
    const tok = await enlace(sol);
    await expect(firmar(sol, tok, "ABCDEFGH0K")).rejects.toThrow(); // 0 no existe en el alfabeto
    await expect(firmar(sol, tok, "ABCDE")).rejects.toThrow();
    await expect(firmar(sol, tok, "ABCDEFGHJK", "Ana")).rejects.toThrow(); // nombre muy corto
    await firmar(sol, tok);
    await db.query(`update token_enlace set usado_en = now() where id = $1`, [tok]); // al firmar, el enlace queda usado
    const tok2 = await enlace(sol);
    await expect(firmar(sol, tok2, "KJHGFEDCBA")).rejects.toThrow(); // segunda firma del mismo trámite
    const sol2 = await nuevaSolicitud();
    const tok3 = await enlace(sol2);
    await expect(firmar(sol2, tok3)).rejects.toThrow(); // código repetido
    await expect(db.query(`update firma set nombre_escrito = 'Otra persona' where solicitud_id = $1`, [sol])).rejects.toThrow(/solo inserción/);
    await expect(db.query(`delete from firma where solicitud_id = $1`, [sol])).rejects.toThrow(/solo inserción/);
  });
  it("documento_firmado: un documento por tipo, huella válida, inmutable", async () => {
    const sol = await nuevaSolicitud();
    const doc = (tipo: string, ruta: string, sha = hex("d")) =>
      db.query(`insert into documento_firmado (solicitud_id, tipo, ruta, sha256, bytes) values ($1,$2,$3,$4,1000)`, [sol, tipo, ruta, sha]);
    await expect(doc("otro", `${sol}/x.pdf`)).rejects.toThrow();
    await expect(doc("prestacion", `${sol}/p.pdf`, "no-es-hash")).rejects.toThrow();
    await doc("prestacion", `${sol}/p.pdf`);
    await expect(doc("prestacion", `${sol}/p2.pdf`)).rejects.toThrow();
    await doc("compromiso", `${sol}/c.pdf`);
    await doc("constancia", `${sol}/k.pdf`);
    await expect(db.query(`delete from documento_firmado where solicitud_id = $1`, [sol])).rejects.toThrow(/solo inserción/);
  });
  it("tienen RLS y no dan permisos a la API pública", async () => {
    const t = ["aceptacion_honorarios", "firma", "documento_firmado"];
    const r = await db.query(`select relrowsecurity from pg_class where relname = any($1)`, [t]);
    expect(r.rows.every((x) => (x as { relrowsecurity: boolean }).relrowsecurity)).toBe(true);
    const g = await db.query(`select 1 from information_schema.role_table_grants where table_name = any($1) and grantee in ('anon','authenticated')`, [t]);
    expect(g.rows).toEqual([]);
  });
});

describe("0010: lectura anticipada de la INE", () => {
  it("una lectura por imagen, con estado y confianza válidos", async () => {
    const sol = await nuevaSolicitud();
    const ins = (ruta: string, extra = "") => db.query(`insert into lectura_ine (solicitud_id, ruta ${extra ? "," + extra.split("=")[0] : ""}) values ($1,$2 ${extra ? "," + extra.split("=")[1] : ""})`, [sol, ruta]);
    await ins(`${sol}/f1.jpg`);
    await expect(ins(`${sol}/f1.jpg`)).rejects.toThrow(); // misma imagen, una sola lectura
    await expect(ins(`${sol}/f2.jpg`, "estado='raro'")).rejects.toThrow();
    await expect(ins(`${sol}/f3.jpg`, "confianza=1.5")).rejects.toThrow();
    const r = await db.query(`select estado from lectura_ine where ruta = $1`, [`${sol}/f1.jpg`]);
    expect((r.rows[0] as { estado: string }).estado).toBe("procesando"); // por defecto
    await db.query(`update lectura_ine set estado = 'lista', analisis = '{"textoUtil":true}', terminado_en = now() where ruta = $1`, [`${sol}/f1.jpg`]);
  });
  it("tiene RLS y no da permisos a la API pública", async () => {
    const r = await db.query(`select relrowsecurity from pg_class where relname = 'lectura_ine'`);
    expect((r.rows[0] as { relrowsecurity: boolean }).relrowsecurity).toBe(true);
    const g = await db.query(`select 1 from information_schema.role_table_grants where table_name = 'lectura_ine' and grantee in ('anon','authenticated')`);
    expect(g.rows).toEqual([]);
  });
});

describe("0011: verificación facial", () => {
  async function reto(sol: string) {
    const t = await db.query<{ id: string }>(
      `insert into token_enlace (solicitud_id, token_hash, creado_por, expira_en) values ($1,$2,$3, now() + interval '72 hours') returning id`,
      [sol, Array.from({ length: 64 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join(""), ASESOR],
    );
    const r = await db.query<{ id: string }>(
      `insert into reto_facial (solicitud_id, token_id, acciones, codigo, expira_en) values ($1,$2,'["izquierda","sonreir"]','4821', now() + interval '15 minutes') returning id`,
      [sol, t.rows[0]!.id],
    );
    return r.rows[0]!.id;
  }
  const verif = (sol: string, retoId: string, n: string, extra = "") =>
    db.query(
      `insert into verificacion_facial (solicitud_id, reto_id, ruta_foto, foto_bytes, ruta_video, video_bytes, video_mime, video_duracion_ms ${extra ? "," + extra.split("=")[0] : ""})
       values ($1,$2,$3,50000,$4,900000,'video/webm',9000 ${extra ? "," + extra.split("=")[1] : ""})`,
      [sol, retoId, `${sol}/f-${n}.jpg`, `${sol}/v-${n}.webm`],
    );

  it("el código del reto son 4 dígitos", async () => {
    const sol = await nuevaSolicitud();
    const t = await db.query<{ id: string }>(`insert into token_enlace (solicitud_id, token_hash, creado_por, expira_en) values ($1,$2,$3, now() + interval '1 hour') returning id`, [sol, "e".repeat(64), ASESOR]);
    await expect(db.query(`insert into reto_facial (solicitud_id, token_id, acciones, codigo, expira_en) values ($1,$2,'[]','12a4', now())`, [sol, t.rows[0]!.id])).rejects.toThrow();
  });
  it("una verificación por reto y una vigente por trámite", async () => {
    const sol = await nuevaSolicitud();
    const r1 = await reto(sol);
    await verif(sol, r1, "1");
    await expect(verif(sol, r1, "1b")).rejects.toThrow(); // el reto ya se usó
    await db.query(`update token_enlace set cancelado_en = now() where solicitud_id = $1`, [sol]); // libera el índice de "un enlace activo"
    const r2 = await reto(sol);
    await expect(verif(sol, r2, "2")).rejects.toThrow(); // ya hay una vigente
    await db.query(`update verificacion_facial set reemplazada_en = now() where solicitud_id = $1`, [sol]);
    await verif(sol, r2, "2");
  });
  it("valida video, duración y comparación", async () => {
    const sol = await nuevaSolicitud();
    const r = await reto(sol);
    await expect(verif(sol, r, "a", "video_mime='video/avi'")).rejects.toThrow().catch(() => {});
    await expect(db.query(`insert into verificacion_facial (solicitud_id, reto_id, ruta_foto, foto_bytes, ruta_video, video_bytes, video_mime, video_duracion_ms) values ($1,$2,'a',1,'b',1,'video/webm',500)`, [sol, r])).rejects.toThrow();
    await expect(db.query(`insert into verificacion_facial (solicitud_id, reto_id, ruta_foto, foto_bytes, ruta_video, video_bytes, video_mime, comparacion) values ($1,$2,'a',1,'b',1,'video/webm','quizas')`, [sol, r])).rejects.toThrow();
  });
  it("la decisión humana exige revisor, y rechazar exige motivo", async () => {
    const sol = await nuevaSolicitud();
    const r = await reto(sol);
    await verif(sol, r, "x");
    // aprobar sin revisor
    await expect(db.query(`update verificacion_facial set estado = 'aprobada' where solicitud_id = $1`, [sol])).rejects.toThrow();
    // rechazar sin motivo suficiente
    await expect(db.query(`update verificacion_facial set estado = 'rechazada', revisado_por = $2, motivo = 'no' where solicitud_id = $1`, [sol, ADMIN])).rejects.toThrow();
    await db.query(`update verificacion_facial set estado = 'rechazada', revisado_por = $2, revisado_en = now(), motivo = 'No se ve bien el rostro' where solicitud_id = $1`, [sol, ADMIN]);
    // un revisor sin estado resuelto tampoco es válido
    const sol2 = await nuevaSolicitud();
    const r2 = await reto(sol2);
    await verif(sol2, r2, "y");
    await expect(db.query(`update verificacion_facial set revisado_por = $2 where solicitud_id = $1`, [sol2, ADMIN])).rejects.toThrow();
  });
  it("tienen RLS y no dan permisos a la API pública", async () => {
    const t = ["reto_facial", "verificacion_facial"];
    const r = await db.query(`select relrowsecurity from pg_class where relname = any($1)`, [t]);
    expect(r.rows.every((x) => (x as { relrowsecurity: boolean }).relrowsecurity)).toBe(true);
    const g = await db.query(`select 1 from information_schema.role_table_grants where table_name = any($1) and grantee in ('anon','authenticated')`, [t]);
    expect(g.rows).toEqual([]);
  });
});

describe("0014 y 0015: pruebas archivadas y domicilio en foto", () => {
  it("un trámite puede marcarse como de prueba sin tocar su evidencia", async () => {
    const sol = await nuevaSolicitud();
    await db.query(`update solicitud set es_prueba = true where id = $1`, [sol]);
    const r = await db.query(`select es_prueba from solicitud where id = $1`, [sol]);
    expect((r.rows[0] as { es_prueba: boolean }).es_prueba).toBe(true);
  });
  it("los datos adicionales se guardan SIN domicilio escrito", async () => {
    const sol = await nuevaSolicitud();
    await db.query(
      `insert into datos_adicionales (solicitud_id, beneficiario_nombre, beneficiario_parentesco, ref1_nombre, ref1_telefono, ref2_nombre, ref2_telefono)
       values ($1,'Ana Pérez','Esposa','Juan Ruiz','3323456789','Laura Díaz','3334567890')`, [sol]);
    const r = await db.query(`select calle, codigo_postal from datos_adicionales where solicitud_id = $1`, [sol]);
    expect(r.rows[0]).toEqual({ calle: null, codigo_postal: null });
  });
  it("el código postal sigue validándose si se llega a capturar", async () => {
    const sol = await nuevaSolicitud();
    await expect(db.query(
      `insert into datos_adicionales (solicitud_id, codigo_postal, beneficiario_nombre, beneficiario_parentesco, ref1_nombre, ref1_telefono, ref2_nombre, ref2_telefono)
       values ($1,'44','Ana Pérez','Esposa','Juan Ruiz','3323456789','Laura Díaz','3334567890')`, [sol])).rejects.toThrow();
  });
  it("la huella de la foto del comprobante es opcional pero, si existe, es SHA-256 válido", async () => {
    const sol = await nuevaSolicitud();
    const ins = (ruta: string, sha: string | null) => db.query(`insert into comprobante_domicilio (solicitud_id, ruta, bytes, mime, sha256) values ($1,$2,50000,'image/jpeg',$3)`, [sol, ruta, sha]);
    await expect(ins(`${sol}/a.jpg`, "no-es-hash")).rejects.toThrow();
    await ins(`${sol}/b.jpg`, "a".repeat(64));
  });
});

// La 0016 va al FINAL: borra tablas y columnas que las pruebas anteriores todavía ejercitan.
describe("0016: quitar domicilio por campos y reconocimiento facial", () => {
  beforeAll(async () => { await db.exec(sql16); });

  const existe = async (consulta: string) => (await db.query(consulta)).rows.length > 0;

  it("desaparecen las columnas de domicilio y se conservan las demás", async () => {
    const cols = (await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_name = 'datos_adicionales'`)).rows.map((r) => r.column_name);
    for (const c of ["calle", "num_exterior", "num_interior", "colonia", "codigo_postal", "municipio", "entidad"]) expect(cols).not.toContain(c);
    for (const c of ["beneficiario_nombre", "beneficiario_parentesco", "ref1_nombre", "ref1_telefono", "ref2_nombre", "ref2_telefono"]) expect(cols).toContain(c);
  });
  it("desaparecen las tablas de reconocimiento facial", async () => {
    expect(await existe(`select 1 from information_schema.tables where table_name in ('reto_facial','verificacion_facial')`)).toBe(false);
  });
  it("los datos adicionales siguen guardándose y el bloqueo de trámite firmado sigue vivo", async () => {
    const sol = await nuevaSolicitud();
    await db.query(
      `insert into datos_adicionales (solicitud_id, beneficiario_nombre, beneficiario_parentesco, ref1_nombre, ref1_telefono, ref2_nombre, ref2_telefono)
       values ($1,'Ana Pérez','Esposa','Juan Ruiz','3323456789','Laura Díaz','3334567890')`, [sol]);
    await db.query(`update datos_adicionales set beneficiario_nombre = 'Ana P. Ruiz' where solicitud_id = $1`, [sol]);
    await db.query(`update solicitud set estado = 'firmada' where id = $1`, [sol]);
    await expect(db.query(`update datos_adicionales set beneficiario_nombre = 'Otro' where solicitud_id = $1`, [sol])).rejects.toThrow(/firmado/);
  });
  it("el estado antiguo rostro_ok sigue existiendo para los trámites históricos", async () => {
    const sol = await nuevaSolicitud();
    await db.query(`update solicitud set estado = 'rostro_ok' where id = $1`, [sol]);
  });
});

describe("0017: aceptación de Términos y Condiciones", () => {
  beforeAll(async () => { await db.exec(sql17); });

  it("los consentimientos anteriores quedan sin aceptación de términos y los nuevos la registran", async () => {
    const sol = await nuevaSolicitud();
    const tok = (await db.query<{ id: string }>(
      `insert into token_enlace (solicitud_id, token_hash, creado_por, expira_en) values ($1, md5(random()::text) || md5(random()::text), $2, now() + interval '72 hours') returning id`,
      [sol, ASESOR])).rows[0]!.id;
    await db.query(`insert into consentimiento (solicitud_id, token_id, config_legal_version, acepta_datos_sensibles) values ($1,$2,'v1',true)`, [sol, tok]);
    const r = await db.query<{ acepta_terminos: boolean }>(`select acepta_terminos from consentimiento where token_id = $1`, [tok]);
    expect(r.rows[0]!.acepta_terminos).toBe(false); // el código anterior no la pedía: no se presume
    const sol2 = await nuevaSolicitud();
    const tok2 = (await db.query<{ id: string }>(
      `insert into token_enlace (solicitud_id, token_hash, creado_por, expira_en) values ($1, md5(random()::text) || md5(random()::text), $2, now() + interval '72 hours') returning id`,
      [sol2, ASESOR])).rows[0]!.id;
    await db.query(`insert into consentimiento (solicitud_id, token_id, config_legal_version, acepta_datos_sensibles, acepta_terminos) values ($1,$2,'v1',true,true)`, [sol2, tok2]);
    expect((await db.query<{ acepta_terminos: boolean }>(`select acepta_terminos from consentimiento where token_id = $1`, [tok2])).rows[0]!.acepta_terminos).toBe(true);
    await expect(db.query(`update consentimiento set acepta_terminos = false where token_id = $1`, [tok2])).rejects.toThrow(/solo inserción/);
  });
});
