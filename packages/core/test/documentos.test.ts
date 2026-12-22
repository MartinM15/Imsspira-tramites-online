import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  cargarConfigLegal, construirDocumentos, describirInteres, describirMomentoPago, describirPenalizacion, fechaLargaMx,
  hashDocumentos, placeholdersDesconocidos, renderizarPlantilla, validarDatosAdicionales, PLACEHOLDERS, type DatosDocumento,
} from "../src";

const json = JSON.parse(readFileSync(new URL("../../../config/legal.json", import.meta.url), "utf8"));
const cfg = () => cargarConfigLegal(structuredClone(json));

const adicionales = validarDatosAdicionales({
    beneficiarioNombre: "María Pérez López", beneficiarioParentesco: "Esposa",
  ref1Nombre: "Juan Hernández Ruiz", ref1Telefono: "3323456789",
  ref2Nombre: "Laura Gómez Díaz", ref2Telefono: "3334567890",
}, { telefonoCliente: "3312345678" }).datos!;

const datos: DatosDocumento = {
  nombre: "JESUS MARTIN MURILLO JASSO", curp: "MUJJ930113HJCRSS01", nss: "04089322996", telefono: "3312345678", afore: "SURA",
  saldoCentavos: 45_000_00, honorariosCentavos: 9_000_00, contrasenaAforeRegistrada: true, adicionales, comprobanteSha256: "c".repeat(64), fechaFirma: null,
};
const todoTexto = (d: ReturnType<typeof construirDocumentos>["prestacion"]) => [d.preambulo, d.cierre, ...d.clausulas.map((c) => `${c.titulo} ${c.texto}`)].join("\n");

describe("plantillas", () => {
  it("sustituye marcadores y limpia espacios y signos", () => {
    const v = Object.fromEntries(PLACEHOLDERS.map((p) => [p, p])) as never;
    expect(renderizarPlantilla("Hola {{NOMBRE}} , bien", v)).toBe("Hola NOMBRE, bien");
  });
  it("un marcador desconocido es un error (no se publica '{{NOMBER}}')", () => {
    expect(() => renderizarPlantilla("Hola {{NOMBER}}", {} as never)).toThrow(/NOMBER/);
    expect(placeholdersDesconocidos("{{NOMBRE}} {{X_Y}}")).toEqual(["X_Y"]);
  });
  it("el JSON legal no puede traer marcadores inventados", () => {
    const mal = structuredClone(json);
    mal.documentos.prestacion.clausulas[0].texto += " {{MARCADOR_QUE_NO_EXISTE}}";
    expect(() => cargarConfigLegal(mal)).toThrow(/MARCADOR_QUE_NO_EXISTE/);
  });
});

describe("textos derivados del JSON", () => {
  it("interés, penalización y plazo reflejan la configuración", () => {
    const c = cfg();
    expect(describirInteres(c)).toBe("10% diario, con un tope anual de [por definir]");
    expect(describirPenalizacion(c)).toBe("$3,000.00 M.N.");
    expect(describirMomentoPago(c)).toBe("el mismo día en que se reciban los recursos del retiro y, a más tardar, dentro de 1 día hábil siguiente");
    c.interes_moratorio.tope_porcentaje_anual = 36;
    expect(describirInteres(c)).toBe("10% diario, con un tope anual de 36%");
    c.penalizacion_cancelacion.tipo = "porcentaje_honorarios";
    c.penalizacion_cancelacion.valor = 15;
    expect(describirPenalizacion(c)).toBe("el 15% de los honorarios");
    c.pago_honorarios.plazo_maximo_dias_habiles = 3;
    expect(describirMomentoPago(c)).toContain("3 días hábiles siguientes");
  });
  it("fecha larga en zona de México", () => {
    expect(fechaLargaMx(new Date("2026-12-10T18:00:00Z"))).toBe("10 de diciembre de 2026");
    expect(fechaLargaMx(new Date("2026-12-11T03:00:00Z"))).toBe("10 de diciembre de 2026"); // aún es 10 en Guadalajara
  });
});

describe("construirDocumentos", () => {
  const d = construirDocumentos(cfg(), datos);
  it("autollena nombre, CURP, NSS, domicilio y montos en número y letra", () => {
    const t = todoTexto(d.prestacion);
    expect(t).toContain("JESUS MARTIN MURILLO JASSO");
    expect(t).toContain("CURP MUJJ930113HJCRSS01");
    expect(t).toContain("NSS 04089322996");
    expect(t).toContain("domicilio para notificaciones el que consta en el comprobante de domicilio que se anexa");
    expect(t).toContain("$9,000.00 (NUEVE MIL PESOS 00/100 M.N.)");
    expect(d.compromiso.preambulo).toContain("$45,000.00 (CUARENTA Y CINCO MIL PESOS 00/100 M.N.)");
  });
  it("el contrato lleva como anexo el comprobante de domicilio, con su huella", () => {
    expect(d.prestacion.anexo).toMatchObject({ titulo: "ANEXO 1. COMPROBANTE DE DOMICILIO", sha256: "c".repeat(64) });
    expect(d.prestacion.anexo!.leyenda).toContain("JESUS MARTIN MURILLO JASSO");
    expect(d.compromiso.anexo).toBeNull(); // solo el contrato lo lleva
  });
  it("sin comprobante no hay anexo", () => {
    expect(construirDocumentos(cfg(), { ...datos, comprobanteSha256: null }).prestacion.anexo).toBeNull();
  });
  it("cambiar la foto del comprobante cambia la huella de lo que se firma", () => {
    const h = hashDocumentos(d);
    expect(hashDocumentos(construirDocumentos(cfg(), { ...datos, comprobanteSha256: "d".repeat(64) }))).not.toBe(h);
  });
  it("las referencias llevan solo nombre y teléfono", () => {
    const t = todoTexto(d.prestacion);
    expect(t).toContain("Juan Hernández Ruiz, teléfono 3323456789");
    expect(t).toContain("Laura Gómez Díaz, teléfono 3334567890");
    expect(t).not.toMatch(/Hidalgo|Providencia|con domicilio en Calle/);
  });
  it("NO muestra cuentas bancarias: solo el texto de depósito del JSON", () => {
    const t = todoTexto(d.prestacion) + todoTexto(d.compromiso);
    expect(t).toContain("cuenta que IMSSPIRA ASESORÍA Y GESTIÓN INTEGRAL, S.A. DE C.V. proporcione a su nombre");
    expect(t).not.toMatch(/CLABE|\d{18}/);
  });
  it("la contraseña de AFORE solo aparece como estado", () => {
    expect(d.compromiso.resumen.find((r) => r.etiqueta === "Contraseña de AFORE")?.valor).toBe("Registrada");
    const sin = construirDocumentos(cfg(), { ...datos, contrasenaAforeRegistrada: false });
    expect(sin.compromiso.resumen.find((r) => r.etiqueta === "Contraseña de AFORE")?.valor).toBe("Pendiente");
  });
  it("numera las cláusulas en orden y se recalcula si una condicional no aplica", () => {
    expect(d.prestacion.clausulas.map((c) => c.ordinal).slice(0, 3)).toEqual(["PRIMERA", "SEGUNDA", "TERCERA"]);
    const c = cfg();
    c.garantia_cobro.usa_pagare = false;
    const sinPagare = construirDocumentos(c, datos).prestacion;
    expect(sinPagare.clausulas.length).toBe(d.prestacion.clausulas.length - 1);
    expect(sinPagare.clausulas.some((x) => x.titulo.startsWith("Garantía"))).toBe(false);
    expect(sinPagare.clausulas.map((x) => x.ordinal)).toEqual(
      sinPagare.clausulas.map((_, i) => ["PRIMERA", "SEGUNDA", "TERCERA", "CUARTA", "QUINTA", "SEXTA", "SÉPTIMA", "OCTAVA", "NOVENA", "DÉCIMA", "DÉCIMA PRIMERA", "DÉCIMA SEGUNDA"][i]),
    );
  });
  it("incluye lo que pidió el abogado: RFC y domicilio de la empresa, mandato, lineamientos, cobro ejecutivo y datos en EE. UU.", () => {
    const t = todoTexto(d.prestacion);
    expect(t).toMatch(/RFC IAG260123HG0/);
    expect(t).toMatch(/Nicolás Romero No\. 1555/);
    expect(t).toMatch(/a su nombre y representación/);
    expect(t).toMatch(/semanas cotizadas/);
    expect(t).toMatch(/límite de depósito/);
    expect(t).toMatch(/solo representantes de IMSSPIRA/);
    expect(t).toMatch(/ejecutiva mercantil/);
    expect(t).not.toMatch(/Estados Unidos/); // el destino de los datos se informa en el aviso de privacidad y los términos
    expect(t).toMatch(/Primer Partido Judicial/);
    expect(t).not.toMatch(/\{\{/);
  });
  it("el compromiso recoge las obligaciones y el aviso de voluntariedad del formato del abogado", () => {
    const t = [d.compromiso.cierre, ...d.compromiso.clausulas.map((c) => `${c.titulo} ${c.texto}`)].join("\n");
    expect(t).toMatch(/ningún otro despacho/);
    expect(t).toMatch(/no es posible cancelarlo/);
    expect(t).toMatch(/AFORE y mi banco/);
    expect(t).toMatch(/de manera voluntaria/);
  });
  it("el compromiso es un pagaré con los requisitos del art. 170 de la LGTOC", () => {
    const t = `${d.compromiso.titulo}\n${d.compromiso.clausulas.find((x) => x.titulo === "Pagaré.")!.texto}`;
    expect(t).toMatch(/PAGARÉ/);                       // la mención de ser pagaré
    expect(t).toMatch(/incondicionalmente/);           // promesa incondicional
    expect(t).toMatch(/la cantidad de \$[\d,]+\.00 \([A-ZÁÉÍÓÚÑ ]+ PESOS 00\/100 M\.N\.\)/); // suma determinada, en número y letra
    expect(t).toMatch(/a la orden de IMSSPIRA/);       // beneficiario
    expect(t).toMatch(/a la vista/);                   // época de pago
    expect(t).toMatch(/pagadera en Guadalajara, Jalisco/); // lugar de pago
    expect(t).toMatch(/se suscribe en Guadalajara, Jalisco, el /); // lugar y fecha de suscripción
    expect(t).toMatch(/artículo 170/);
  });
  it("sin interés ni penalización desaparecen sus cláusulas", () => {
    const c = cfg();
    c.interes_moratorio.aplica = false;
    c.penalizacion_cancelacion.aplica = false;
    const p = construirDocumentos(c, datos).prestacion;
    expect(todoTexto(p)).not.toMatch(/moratorio|penalización/i);
  });
  it("es borrador mientras la configuración lo sea, y muestra [por definir]", () => {
    expect(d.prestacion.borrador).toBe(true);
    expect(todoTexto(d.prestacion)).toContain("[por definir]");
  });
  it("deja de ser borrador solo con valores completos Y revisión del abogado", () => {
    const c = cfg();
    c.interes_moratorio.tope_porcentaje_anual = 36;
    expect(construirDocumentos(c, datos).prestacion.borrador).toBe(true); // falta la revisión
    c.revisado_por_abogado = true;
    const listo = construirDocumentos(c, datos);
    expect(listo.prestacion.borrador).toBe(false);
    expect(listo.compromiso.borrador).toBe(false);
  });
  it("usa la fecha de firma cuando existe y un marcador en la vista previa", () => {
    expect(d.prestacion.preambulo).toContain("[fecha de firma]");
    const f = construirDocumentos(cfg(), { ...datos, fechaFirma: new Date("2026-12-10T18:00:00Z") });
    expect(f.prestacion.preambulo).toContain("a 10 de diciembre de 2026");
  });
  it("el hash cambia si cambia cualquier dato y es estable si no", () => {
    const h = hashDocumentos(d);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(hashDocumentos(construirDocumentos(cfg(), datos))).toBe(h);
    expect(hashDocumentos(construirDocumentos(cfg(), { ...datos, honorariosCentavos: 8_000_00 }))).not.toBe(h);
    expect(hashDocumentos(construirDocumentos(cfg(), { ...datos, nombre: "OTRO NOMBRE" }))).not.toBe(h);
  });
});
