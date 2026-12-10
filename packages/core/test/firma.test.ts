import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  cargarConfigLegal, construirAceptacion, formatearCodigo, generarCodigoVerificacion, hashAceptacion, nombreFirmaValido,
  normalizarCodigo, trazoAPath, validarDatosAdicionales, validarTrazo, type DatosDocumento,
} from "../src";

const linea = (n: number, x0 = 0.1) => Array.from({ length: n }, (_, i) => [x0 + (i / n) * 0.6, 0.5 + Math.sin(i / 3) * 0.2] as [number, number]);

describe("validarTrazo", () => {
  it("acepta una firma razonable y redondea a 3 decimales", () => {
    const r = validarTrazo([linea(40), linea(25, 0.3)]);
    expect(r.ok).toBe(true);
    if (r.ok) expect(String(r.trazo[0]![1]![1]).split(".")[1]?.length ?? 0).toBeLessThanOrEqual(3);
  });
  it.each([
    [undefined, /Dibuja/], [[], /Dibuja/], ["x", /Dibuja/],
    [[[[0.5, 0.5]]], /corta/], // un punto
    [[linea(30).map(([x, y]) => [x * 0.05, 0.5 + (y - 0.5) * 0.05] as [number, number])], /corta/], // diminuta
    [[[[0.1, 2], [0.2, 0.2]]], /inválida/], [[[[0.1, "a"], [0.2, 0.2]]], /inválida/], [[[[Number.NaN, 0.1], [0.2, 0.2]]], /inválida/],
    [[[1, 2, 3]], /inválida/], [["a"], /inválida/],
  ])("rechaza %j", (t, motivo) => {
    const r = validarTrazo(t);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(motivo);
  });
  it("limita líneas y puntos (evita cargas enormes)", () => {
    expect(validarTrazo(Array.from({ length: 41 }, () => linea(20))).ok).toBe(false);
    expect(validarTrazo([linea(8001)]).ok).toBe(false);
  });
  it("trazoAPath arma un path SVG en el tamaño pedido", () => {
    expect(trazoAPath([[[0, 0], [1, 1]], [[0.5, 0.5], [0.6, 0.6]]], 200, 100)).toBe("M0.0 0.0 L200.0 100.0 M100.0 50.0 L120.0 60.0");
  });
});

describe("nombreFirmaValido", () => {
  const nombre = "JESUS MARTIN MURILLO JASSO";
  it.each(["Jesús Martín Murillo Jasso", "jesus martin murillo jasso", "Jesus Martin Murilo Jasso"])("acepta %s", (n) => {
    expect(nombreFirmaValido(n, nombre)).toBe(true);
  });
  it.each(["", "Jesús", "María López García", "x y z"])("rechaza %j", (n) => expect(nombreFirmaValido(n, nombre)).toBe(false));
});

describe("código de verificación", () => {
  it("tiene 10 caracteres sin ambiguos y casi nunca se repite", () => {
    const codigos = new Set(Array.from({ length: 500 }, generarCodigoVerificacion));
    expect(codigos.size).toBe(500);
    for (const c of codigos) expect(c).toMatch(/^[2-9A-HJ-NP-Z]{10}$/);
  });
  it("se formatea y se normaliza", () => {
    expect(formatearCodigo("ABCDEFGHJK")).toBe("ABCDE-FGHJK");
    expect(normalizarCodigo(" abcde-fghjk ")).toBe("ABCDEFGHJK");
    expect(normalizarCodigo("ABCDE-FGH0K")).toBeNull(); // 0 no existe en el alfabeto
    expect(normalizarCodigo("corto")).toBeNull();
  });
});

describe("construirAceptacion (leyenda §7)", () => {
  const json = JSON.parse(readFileSync(new URL("../../../config/legal.json", import.meta.url), "utf8"));
  const cfg = () => cargarConfigLegal(structuredClone(json));
  const adicionales = validarDatosAdicionales({
    calle: "Av. Vallarta", numExterior: "1", colonia: "Americana", codigoPostal: "44160", municipio: "Guadalajara", entidad: "Jalisco",
    beneficiarioNombre: "María Pérez López", beneficiarioParentesco: "Esposa", ref1Nombre: "Juan Hernández Ruiz", ref1Telefono: "3323456789",
    ref2Nombre: "Laura Gómez Díaz", ref2Telefono: "3334567890",
  }, { telefonoCliente: "3312345678" }).datos!;
  const datos: DatosDocumento = {
    nombre: "JESUS MARTIN MURILLO JASSO", curp: "MUJJ930113HJCRSS01", nss: "04089322996", telefono: "3312345678", afore: "SURA",
    saldoCentavos: 45_000_00, honorariosCentavos: 9_000_00, contrasenaAforeRegistrada: false, adicionales, fechaFirma: null,
  };

  it("lleva el monto en número y letra, el plazo y el texto de depósito, sin cuentas", () => {
    const a = construirAceptacion(cfg(), datos);
    const t = a.parrafos.join(" ");
    expect(t).toContain("$9,000.00 (NUEVE MIL PESOS 00/100 M.N.)");
    expect(t).toContain("MUJJ930113HJCRSS01");
    expect(t).toContain("cuenta que IMSSPIRA ASESORÍA Y GESTIÓN INTEGRAL, S.A. DE C.V. proporcione a su nombre");
    expect(t).not.toMatch(/CLABE|\d{18}/);
    expect(a.casilla).toMatch(/He leído y acepto/);
    expect(a.fraseVideo).toBe("Yo, JESUS MARTIN MURILLO JASSO, acepto pagar $9,000.00 a IMSSPIRA.");
  });
  it("el párrafo de intereses solo aparece si aplica", () => {
    const c = cfg();
    expect(construirAceptacion(c, datos).parrafos.join(" ")).toMatch(/intereses moratorios/);
    c.interes_moratorio.aplica = false;
    expect(construirAceptacion(c, datos).parrafos.join(" ")).not.toMatch(/intereses moratorios/);
  });
  it("la huella cambia si cambia el monto o el texto", () => {
    const h = hashAceptacion(construirAceptacion(cfg(), datos));
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(hashAceptacion(construirAceptacion(cfg(), datos))).toBe(h);
    expect(hashAceptacion(construirAceptacion(cfg(), { ...datos, honorariosCentavos: 8_000_00 }))).not.toBe(h);
  });
  it("un marcador inventado en la leyenda se rechaza al cargar el JSON", () => {
    const mal = structuredClone(json);
    mal.aceptacion_honorarios.casilla += " {{NO_EXISTE}}";
    expect(() => cargarConfigLegal(mal)).toThrow(/NO_EXISTE/);
  });
});
