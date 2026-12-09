import { describe, expect, it } from "vitest";
import { AFORES, clabeValida, textoACentavos } from "../src";

describe("clabeValida", () => {
  it("acepta una CLABE con dígito de control correcto", () => {
    expect(clabeValida("002010077777777771")).toBe(true); // ejemplo público de documentación bancaria
  });
  it("calcula el dígito de control", () => {
    const base = "01234567890123456";
    const buenas = Array.from({ length: 10 }, (_, d) => base + d).filter(clabeValida);
    expect(buenas).toHaveLength(1);
  });
  it("rechaza dígito de control incorrecto, longitud y letras", () => {
    expect(clabeValida("002010077777777772")).toBe(false);
    expect(clabeValida("00201007777777777")).toBe(false);
    expect(clabeValida("0020100777777777712")).toBe(false);
    expect(clabeValida("00201007777777777A")).toBe(false);
  });
  it("tolera espacios y guiones", () => {
    expect(clabeValida("0020 1007 7777 7777 71")).toBe(true);
  });
});

describe("textoACentavos", () => {
  it.each([
    ["30000", 3_000_000], ["30,000", 3_000_000], ["$30,000.50", 3_000_050], ["1234.5", 123_450],
    ["0.05", 5], ["0", 0], [" 100 ", 10_000], ["19.99", 1_999],
  ])("%s", (t, c) => expect(textoACentavos(t)).toBe(c));
  it.each(["", "abc", "-5", "1.234", "1,2,3x", "10.", ".5", "1e5", "99999999999999999"])("rechaza %j", (t) => {
    expect(textoACentavos(t)).toBeNull();
  });
});

describe("AFORES", () => {
  it("no tiene duplicados", () => expect(new Set(AFORES).size).toBe(AFORES.length));
});
