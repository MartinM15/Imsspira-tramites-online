import { describe, expect, it } from "vitest";
import { analizarTextoIne, decidirCotejoIne, normalizarTextoOcr } from "../src";

const esperado = { nombre: "Jesús Martín Murillo Jasso", curp: "MUJJ930113HJCRSS01" };
const AHORA = new Date("2026-12-10T12:00:00Z");

/** Texto típico del frente de una INE tras el OCR. */
const ine = (o: { curp?: string; nombre?: string; vigencia?: string; extra?: string } = {}) => `
INSTITUTO NACIONAL ELECTORAL
CREDENCIAL PARA VOTAR
NOMBRE
${o.nombre ?? "MURILLO\nJASSO\nJESUS MARTIN"}
DOMICILIO C CALLE FALSA 123 COL CENTRO 44100 GUADALAJARA, JAL.
CLAVE DE ELECTOR MRJSJS93011314H100
CURP ${o.curp ?? "MUJJ930113HJCRSS01"}
AÑO DE REGISTRO 2012 01 ${o.vigencia ?? "VIGENCIA 2030"} ${o.extra ?? ""}`;

const decidir = (texto: string) => decidirCotejoIne(analizarTextoIne(texto, esperado, AHORA));

describe("INE legible y coincidente", () => {
  it("aprueba cuando CURP y nombre se leen", () => {
    expect(decidir(ine())).toEqual({ resultado: "aprobado", motivos: [] });
  });
  it("tolera la confusión O/0 típica del OCR en el CURP (caso real de la prueba)", () => {
    const a = analizarTextoIne(ine({ curp: "MUJJ930113HJCRSSO1" }), esperado, AHORA);
    expect(a.curp).toEqual({ estado: "aproximada", distancia: 1 });
    expect(decidirCotejoIne(a).resultado).toBe("aprobado");
  });
  it("tolera espacios que el OCR mete dentro del CURP", () => {
    expect(analizarTextoIne(ine({ curp: "MUJJ9301 13HJ CRSS01" }), esperado, AHORA).curp.estado).toBe("exacta");
  });
  it("tolera acentos, Ñ y mayúsculas/minúsculas", () => {
    const e = { nombre: "Peña Muñoz Ángel", curp: "MUJJ930113HJCRSS01" };
    const a = analizarTextoIne(ine({ nombre: "PENA MUNOZ\nANGEL" }), e, AHORA);
    expect(a.nombre.coincidencia).toBe(1);
  });
  it("ignora partículas (de, la, del)", () => {
    const e = { nombre: "María de la Cruz Pérez", curp: "MUJJ930113HJCRSS01" };
    expect(analizarTextoIne(ine({ nombre: "CRUZ PEREZ\nMARIA" }), e, AHORA).nombre.coincidencia).toBe(1);
  });
  it("tolera una letra mal leída en el nombre", () => {
    expect(analizarTextoIne(ine({ nombre: "MURILL0\nJASSO\nJESUS MARTIN" }), esperado, AHORA).nombre.coincidencia).toBe(1);
  });
});

describe("revisión manual (algo se lee, algo no)", () => {
  it("CURP a distancia 2 con nombre correcto → revisión manual", () => {
    const r = decidir(ine({ curp: "MUJJ930113HJCRS501".replace("S5", "5X") }));
    expect(r.resultado).toBe("revision_manual");
    expect(r.motivos).toContain("curp_no_legible");
  });
  it("CURP correcto pero el nombre apenas se lee → revisión manual", () => {
    const r = decidir(ine({ nombre: "MURILLO\nXXXX\nYYYY ZZZZ" }));
    expect(r.resultado).toBe("revision_manual");
    expect(r.motivos).toEqual(["nombre_no_legible"]);
  });
  it("mismo nombre pero otro CURP (¿homónimo?) → revisión manual, no aprobado", () => {
    const r = decidir(ine({ curp: "ROHE850214MDFDRR09" }));
    expect(r.resultado).toBe("revision_manual");
    expect(r.motivos).toContain("curp_no_legible");
  });
});

describe("rechazado (reintento)", () => {
  it("INE de otra persona → rechazada con ambos motivos", () => {
    const r = decidir(ine({ curp: "ROHE850214MDFDRR09", nombre: "ROJAS\nHERNANDEZ\nELENA" }));
    expect(r).toEqual({ resultado: "rechazado", motivos: ["curp_no_legible", "nombre_no_legible"] });
  });
  it("texto vacío o casi vacío → ilegible", () => {
    expect(decidir("")).toEqual({ resultado: "rechazado", motivos: ["ilegible"] });
    expect(decidir("INE 123")).toEqual({ resultado: "rechazado", motivos: ["ilegible"] });
  });
  it("INE vencida → rechazada aunque coincida", () => {
    const r = decidir(ine({ vigencia: "VIGENCIA 2020" }));
    expect(r.resultado).toBe("rechazado");
    expect(r.motivos).toContain("vencida");
  });
});

describe("vigencia", () => {
  const vig = (v: string) => analizarTextoIne(ine({ vigencia: v }), esperado, AHORA).vigencia;
  it("válida hasta el 31 de diciembre de su año", () => expect(vig("VIGENCIA 2026")).toEqual({ anio: 2026, vencida: false }));
  it("vencida el año siguiente", () => expect(vig("VIGENCIA 2025")).toEqual({ anio: 2025, vencida: true }));
  it("tolera O por 0 dentro del año", () => expect(vig("VIGENCIA 2O30").anio).toBe(2030));
  it("sin vigencia legible no se rechaza", () => expect(vig("").anio).toBeNull());
  it("ignora años absurdos", () => expect(vig("VIGENCIA 9999").anio).toBeNull());
});

describe("normalizarTextoOcr", () => {
  it("quita acentos, signos y colapsa espacios", () => {
    expect(normalizarTextoOcr("  Peña,  Ángel\n(Ñandú) ")).toBe("PENA ANGEL NANDU");
  });
});
