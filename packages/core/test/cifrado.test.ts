import { describe, expect, it } from "vitest";
import { crearCifrador, ErrorCifrado, generarLlaveMaestra } from "../src";

const llave = generarLlaveMaestra();
const c = crearCifrador(llave);
const CURP = "HEGG560427MVZRRL04";

describe("cifrado de campos", () => {
  it("descifra lo que cifró", () => {
    const v = c.cifrar(CURP, "datos", "firmante:1:curp");
    expect(c.descifrar(v, "datos", "firmante:1:curp")).toBe(CURP);
  });

  it("maneja texto con acentos y vacío", () => {
    for (const t of ["contraseña-ñandú-ü", ""]) {
      expect(c.descifrar(c.cifrar(t, "secretos", "x"), "secretos", "x")).toBe(t);
    }
  });

  it("no deja el texto plano en el valor guardado", () => {
    const v = c.cifrar(CURP, "datos", "firmante:1:curp");
    expect(v).not.toContain(CURP);
    expect(v.startsWith("v1.")).toBe(true);
  });

  it("es no determinista: mismo texto, valores distintos", () => {
    expect(c.cifrar(CURP, "datos", "a")).not.toBe(c.cifrar(CURP, "datos", "a"));
  });

  it("falla con otro contexto (valor copiado a otro registro)", () => {
    const v = c.cifrar(CURP, "datos", "firmante:1:curp");
    expect(() => c.descifrar(v, "datos", "firmante:2:curp")).toThrow(ErrorCifrado);
  });

  it("falla con otro propósito (llaves separadas)", () => {
    const v = c.cifrar("secreto", "secretos", "s");
    expect(() => c.descifrar(v, "datos", "s")).toThrow(ErrorCifrado);
  });

  it("falla con otra llave maestra", () => {
    const v = c.cifrar(CURP, "datos", "k");
    expect(() => crearCifrador(generarLlaveMaestra()).descifrar(v, "datos", "k")).toThrow(ErrorCifrado);
  });

  it("detecta manipulación de cualquier parte", () => {
    const partes = c.cifrar(CURP, "datos", "k").split(".");
    for (const i of [1, 2, 3, 4]) {
      const mal = [...partes];
      const p = mal[i]!;
      mal[i] = (p[0] === "A" ? "B" : "A") + p.slice(1);
      expect(() => c.descifrar(mal.join("."), "datos", "k")).toThrow(ErrorCifrado);
    }
  });

  it("rechaza formatos desconocidos", () => {
    expect(() => c.descifrar("basura", "datos", "k")).toThrow(ErrorCifrado);
    expect(() => c.descifrar("v2.a.b.c.d", "datos", "k")).toThrow(ErrorCifrado);
  });
});

describe("llave maestra", () => {
  it("exige que exista y mida 32 bytes", () => {
    expect(() => crearCifrador(undefined)).toThrow(/Falta/);
    expect(() => crearCifrador("")).toThrow(/Falta/);
    expect(() => crearCifrador(Buffer.alloc(16).toString("base64"))).toThrow(/32 bytes/);
  });
});

describe("huella de CURP", () => {
  it("es estable y no distingue mayúsculas ni espacios", () => {
    expect(c.huellaCurp(CURP)).toBe(c.huellaCurp(` ${CURP.toLowerCase()} `));
    expect(c.huellaCurp(CURP)).toMatch(/^[0-9a-f]{64}$/);
  });
  it("depende de la llave maestra", () => {
    expect(crearCifrador(generarLlaveMaestra()).huellaCurp(CURP)).not.toBe(c.huellaCurp(CURP));
  });
});
