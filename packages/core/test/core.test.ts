import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  centavosALetra, enteroALetra, formatoMoneda,
  cargarConfigLegal, honorariosParaSaldo, valoresPendientes, esBorrador, puedeGenerarEnlaces,
  curpValida, digitoVerificadorCurp, nssValido, cotejarIne, similitudNombre,
  generarToken, hashToken, hashCoincide, estadoEnlace, expiraEn, enlaceWhatsApp,
  marca, contraste,
} from "../src";

const json = JSON.parse(readFileSync(new URL("../../../config/legal.json", import.meta.url), "utf8"));

describe("cantidad en letra", () => {
  it.each([
    [900000, "NUEVE MIL PESOS 00/100 M.N."],
    [800000, "OCHO MIL PESOS 00/100 M.N."],
    [100, "UN PESO 00/100 M.N."],
    [0, "CERO PESOS 00/100 M.N."],
    [10000_00, "DIEZ MIL PESOS 00/100 M.N."],
    [21_000_00, "VEINTIÚN MIL PESOS 00/100 M.N."],
    [30_000_00, "TREINTA MIL PESOS 00/100 M.N."],
    [100_000_00, "CIEN MIL PESOS 00/100 M.N."],
    [145_250_50, "CIENTO CUARENTA Y CINCO MIL DOSCIENTOS CINCUENTA PESOS 50/100 M.N."],
    [1_000_000_00, "UN MILLÓN DE PESOS 00/100 M.N."],
    [2_500_000_00, "DOS MILLONES QUINIENTOS MIL PESOS 00/100 M.N."],
    [1_234_56, "MIL DOSCIENTOS TREINTA Y CUATRO PESOS 56/100 M.N."],
    [5, "CERO PESOS 05/100 M.N."],
  ])("%i centavos", (c, esperado) => {
    expect(centavosALetra(c)).toBe(esperado);
  });
  it("rechaza negativos y decimales", () => {
    expect(() => centavosALetra(-1)).toThrow();
    expect(() => centavosALetra(1.5)).toThrow();
  });
  it("enteros", () => {
    expect(enteroALetra(101)).toBe("CIENTO UN");
    expect(enteroALetra(1001)).toBe("MIL UN");
  });
  it("formato", () => expect(formatoMoneda(9_000_00)).toBe("$9,000.00"));
});

describe("configuración legal y honorarios", () => {
  const cfg = cargarConfigLegal(json);
  it("el JSON actual es válido y es borrador", () => {
    expect(esBorrador(cfg)).toBe(true);
    expect(valoresPendientes(cfg)).toEqual(["interes_moratorio.tope_porcentaje_anual"]);
  });
  it("bloquea enlaces en producción mientras sea borrador", () => {
    expect(puedeGenerarEnlaces(cfg, "produccion")).toBe(false);
    expect(puedeGenerarEnlaces(cfg, "desarrollo")).toBe(true);
  });
  it("el interruptor de pruebas permite enlaces en producción sin quitar el estado de borrador", () => {
    expect(puedeGenerarEnlaces(cfg, "produccion", { permitirBorrador: true })).toBe(true);
    expect(puedeGenerarEnlaces(cfg, "produccion", { permitirBorrador: false })).toBe(false);
    expect(esBorrador(cfg)).toBe(true); // el documento sigue siendo borrador
  });
  it("deja de ser borrador cuando el abogado completa todo", () => {
    const listo = structuredClone(cfg);
    listo.revisado_por_abogado = true;
    listo.interes_moratorio.tope_porcentaje_anual = 36;
    expect(puedeGenerarEnlaces(listo, "produccion")).toBe(true);
  });
  it("carga los valores definidos por el negocio (9-dic-2026)", () => {
    expect(cfg.interes_moratorio).toMatchObject({ aplica: true, tasa_porcentaje: 10, periodicidad: "diaria" });
    expect(cfg.penalizacion_cancelacion).toEqual({ aplica: true, tipo: "monto_fijo", valor: 3000 });
    expect(cfg.garantia_cobro.usa_pagare).toBe(true);
    expect(cfg.garantia_cobro.texto_ejecucion).toMatch(/pagaré/);
  });
  it("si se usa pagaré, el texto es obligatorio para dejar de ser borrador", () => {
    const sin = structuredClone(cfg);
    sin.garantia_cobro.texto_ejecucion = null;
    expect(valoresPendientes(sin)).toContain("garantia_cobro.texto_ejecucion");
  });
  it.each([
    [0, 4000], [9_999_99, 4000], [10_000_00, 5000], [14_999_99, 5000],
    [15_000_00, 6000], [20_000_00, 7000], [25_000_00, 8000],
    [29_999_99, 8000], [30_000_00, 9000], [250_000_00, 9000],
  ])("saldo %i centavos -> honorarios $%i", (saldo, pesos) => {
    expect(honorariosParaSaldo(cfg, saldo)).toBe(pesos * 100);
  });
  it("detecta huecos en la tabla", () => {
    const mala = structuredClone(json);
    mala.tabla_honorarios[1].hasta = 29000;
    expect(() => cargarConfigLegal(mala)).toThrow(/Hueco/);
  });
  it("rechaza JSON con tipos incorrectos", () => {
    const mala = structuredClone(json);
    mala.empresa.ciudad = "";
    expect(() => cargarConfigLegal(mala)).toThrow();
  });
});

describe("CURP y NSS", () => {
  it("acepta una CURP con dígito correcto y rechaza si se altera", () => {
    const base = "HEGG560427MVZRRL0";
    const d = digitoVerificadorCurp(base);
    expect(curpValida(`${base}${d}`)).toBe(true);
    expect(curpValida(`${base}${(d + 1) % 10}`)).toBe(false);
  });
  it("normaliza minúsculas y espacios", () => {
    const base = "HEGG560427MVZRRL0";
    expect(curpValida(` ${(base + digitoVerificadorCurp(base)).toLowerCase()} `)).toBe(true);
  });
  it("rechaza estructura inválida", () => {
    expect(curpValida("ABC")).toBe(false);
    expect(curpValida("HEGG561327MVZRRL04")).toBe(false); // mes 13
  });
  it("NSS con Luhn", () => {
    expect(nssValido("4896783475" + "7")).toBeDefined();
    // construir uno válido: calcular dígito
    const base = "4896783475";
    const ok = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => base + d).filter(nssValido);
    expect(ok).toHaveLength(1);
    expect(nssValido("123")).toBe(false);
    expect(nssValido("abcdefghijk")).toBe(false);
  });
});

describe("cotejo de INE", () => {
  const pre = { nombre: "María Fernanda López Hernández", curp: "HEGG560427MVZRRL04" };
  it("aprueba coincidencia con acentos distintos", () => {
    expect(cotejarIne(pre, { nombre: "MARIA FERNANDA LOPEZ HERNANDEZ", curp: pre.curp })).toBe("aprobado");
  });
  it("tolera un error de OCR", () => {
    expect(cotejarIne(pre, { nombre: "MARIA FERNANDA L0PEZ HERNANDEZ", curp: pre.curp })).toBe("aprobado");
  });
  it("manda a revisión si el CURP no coincide pero el nombre sí", () => {
    expect(cotejarIne(pre, { nombre: pre.nombre, curp: "HEGG560427MVZRRL05" })).toBe("revision_manual");
  });
  it("rechaza si todo difiere", () => {
    expect(cotejarIne(pre, { nombre: "JUAN PEREZ RAMIREZ", curp: "PERJ800101HJCRMN01" })).toBe("rechazado");
  });
  it("similitud", () => expect(similitudNombre("ANA", "ANA")).toBe(1));
});

describe("tokens de enlace", () => {
  it("genera tokens únicos y verifica por hash", () => {
    const t = generarToken();
    expect(t.length).toBeGreaterThanOrEqual(43);
    expect(generarToken()).not.toBe(t);
    const h = hashToken(t);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(hashCoincide(t, h)).toBe(true);
    expect(hashCoincide(t + "x", h)).toBe(false);
  });
  it("vigencia de 72 h y estados", () => {
    const creado = new Date("2026-11-20T12:00:00Z");
    const expira = expiraEn(creado);
    expect(expira.toISOString()).toBe("2026-11-23T12:00:00.000Z");
    const e = { expira, usadoEn: null, canceladoEn: null };
    expect(estadoEnlace(e, new Date("2026-11-22T00:00:00Z"))).toBe("valido");
    expect(estadoEnlace(e, new Date("2026-11-23T12:00:00Z"))).toBe("expirado");
    expect(estadoEnlace({ ...e, usadoEn: creado }, creado)).toBe("usado");
    expect(estadoEnlace({ ...e, canceladoEn: creado, usadoEn: creado }, creado)).toBe("cancelado");
  });
  it("enlace de WhatsApp", () => {
    expect(enlaceWhatsApp("33 1234 5678", "Hola Ana & Luis")).toBe(
      "https://wa.me/523312345678?text=Hola%20Ana%20%26%20Luis",
    );
  });
});

describe("marca", () => {
  it("contraste documentado", () => {
    expect(contraste(marca.blanco, marca.azul)).toBeGreaterThan(14);
    expect(contraste(marca.blanco, marca.verde)).toBeLessThan(4.5);
    expect(contraste(marca.blanco, marca.gris)).toBeLessThan(4.5);
  });
});

describe("cuenta de depósito en el contrato", () => {
  it("el texto sale del JSON y no incluye datos bancarios", () => {
    const cfg = cargarConfigLegal(json);
    expect(cfg.pago_honorarios.cuenta_deposito.texto).toMatch(/cuenta que IMSSPIRA ASESORÍA Y GESTIÓN INTEGRAL, S\.A\. DE C\.V\. proporcione a su nombre/);
    expect(cfg.pago_honorarios.cuenta_deposito.texto).not.toMatch(/\d{10,}|CLABE|BBVA/i);
  });
  it("es obligatorio", () => {
    const sin = structuredClone(json);
    delete sin.pago_honorarios.cuenta_deposito;
    expect(() => cargarConfigLegal(sin)).toThrow();
  });
});

describe("aviso de privacidad y términos (casillas y documentos públicos)", () => {
  const cfg = cargarConfigLegal(json);
  it("la casilla del aviso empieza con «He leído y autorizo…», termina en «Aviso de Privacidad» y no menciona el destino en EE. UU.", () => {
    const t = cfg.aviso_privacidad.texto_consentimiento;
    expect(t).toMatch(/^He leído y autorizo a IMSSPIRA/);
    expect(t).toMatch(/biométricos/);
    expect(t).toMatch(/Aviso de Privacidad\.$/);
    expect(t).not.toMatch(/Estados Unidos/i);
  });
  it("hay una casilla propia para los Términos y Condiciones", () => {
    expect(cfg.terminos_condiciones.texto_aceptacion).toMatch(/Términos y Condiciones/);
  });
  it.each([["aviso", () => cfg.aviso_privacidad.documento, 9], ["términos", () => cfg.terminos_condiciones.documento, 13]] as const)(
    "el documento de %s tiene sus secciones numeradas en orden", (_n, doc, total) => {
      const secs = doc().secciones;
      expect(secs).toHaveLength(total);
      secs.forEach((s, i) => expect(s.titulo.startsWith(`${i + 1}. `)).toBe(true));
    });
  it("la tabla de honorarios de los Términos coincide con la configurada", () => {
    const filas = cfg.terminos_condiciones.documento.secciones.flatMap((s) => s.bloques).filter((b) => b.startsWith("| ")).slice(1);
    const montos = filas.map((f) => Number(f.split(" | ")[1]!.replace(/[$,]/g, "")));
    const config = cfg.tabla_honorarios.map((t) => t.honorarios).sort((x, y) => y - x);
    expect(montos).toEqual(config);
  });
  it("el correo de contacto es el mismo en la empresa, el aviso y los términos", () => {
    const correo = cfg.empresa.correo_contacto;
    const texto = (d: { secciones: { bloques: string[] }[] }) => d.secciones.flatMap((s) => s.bloques).join("\n");
    expect(texto(cfg.aviso_privacidad.documento)).toContain(correo);
    expect(texto(cfg.terminos_condiciones.documento)).toContain(correo);
  });
});
