import { describe, expect, it } from "vitest";
import { normalizarTelefono, validarDatosAdicionales } from "../src";

const ok = {
  calle: "Av. Vallarta", numExterior: "1234", numInterior: "5B", colonia: "Americana", codigoPostal: "44160",
  municipio: "Guadalajara", entidad: "Jalisco",
  beneficiarioNombre: "María Pérez López", beneficiarioParentesco: "Esposa",
  ref1Nombre: "Juan Hernández Ruiz", ref1Telefono: "33 2345 6789",
  ref2Nombre: "Laura Gómez Díaz", ref2Telefono: "+52 33 3456 7890",
};
const ctx = { telefonoCliente: "3312345678" };
const validar = (cambio: Record<string, string> = {}) => validarDatosAdicionales({ ...ok, ...cambio }, ctx);

describe("normalizarTelefono", () => {
  it.each([["33 1234 5678", "3312345678"], ["+52 (33) 2345-6789", "3323456789"], ["523312345678", "3312345678"]])("%s", (e, s) => {
    expect(normalizarTelefono(e)).toBe(s);
  });
  it.each(["", "123", "0123456789", "1234567890", "3333333333", "331234567a", "52331234567"])("rechaza %j", (t) => {
    expect(normalizarTelefono(t)).toBeNull();
  });
});

describe("validarDatosAdicionales", () => {
  it("acepta datos completos y los normaliza", () => {
    const r = validar();
    expect(r.errores).toEqual({});
    expect(r.datos).toMatchObject({
      codigoPostal: "44160", ref1Telefono: "3323456789", ref2Telefono: "3334567890", numInterior: "5B",
    });
  });
  it("ya no se piden teléfono del beneficiario ni dirección de las referencias", () => {
    const r = validar();
    expect(Object.keys(r.datos!)).not.toEqual(expect.arrayContaining(["beneficiarioTelefono"]));
    expect(Object.keys(r.datos!)).not.toEqual(expect.arrayContaining(["ref1Direccion"]));
    expect(Object.keys(r.datos!)).not.toEqual(expect.arrayContaining(["ref2Direccion"]));
  });
  it("el número interior es opcional", () => {
    const r = validar({ numInterior: "" });
    expect(r.errores).toEqual({});
    expect(r.datos?.numInterior).toBeNull();
  });
  it("limpia espacios repetidos", () => {
    expect(validar({ calle: "  Av.   Vallarta  " }).datos?.calle).toBe("Av. Vallarta");
  });
  it.each([
    [{ calle: "" }, "calle"], [{ numExterior: "" }, "numExterior"], [{ colonia: "x" }, "colonia"],
    [{ codigoPostal: "4416" }, "codigoPostal"], [{ municipio: "" }, "municipio"], [{ entidad: "Narnia" }, "entidad"],
    [{ beneficiarioNombre: "María" }, "beneficiarioNombre"], [{ beneficiarioParentesco: "" }, "beneficiarioParentesco"],
    [{ ref1Nombre: "Juan" }, "ref1Nombre"], [{ ref1Telefono: "" }, "ref1Telefono"],
    [{ ref2Nombre: "12345 678" }, "ref2Nombre"],
  ])("rechaza %j", (cambio, campo) => {
    const r = validar(cambio);
    expect(r.datos).toBeUndefined();
    expect(r.errores[campo]).toBeTruthy();
  });
  it("una referencia no puede ser el teléfono del propio cliente", () => {
    expect(validar({ ref1Telefono: "33 1234 5678" }).errores.ref1Telefono).toMatch(/propio/);
    expect(validarDatosAdicionales({ ...ok, ref1Telefono: "+52 3312345678" }, ctx).errores.ref1Telefono).toMatch(/propio/);
  });
  it("las dos referencias deben ser distintas", () => {
    expect(validar({ ref2Telefono: ok.ref1Telefono }).errores.ref2Telefono).toMatch(/distintos/);
    expect(validar({ ref2Nombre: "juan hernández ruiz" }).errores.ref2Nombre).toMatch(/distintas/);
  });
  it("reporta todos los errores a la vez", () => {
    expect(Object.keys(validarDatosAdicionales({}, ctx).errores).length).toBeGreaterThanOrEqual(8);
  });
  it("acepta nombres con acentos, ñ y apóstrofos", () => {
    expect(validar({ ref1Nombre: "Ángel Peña D'Alessio" }).errores).toEqual({});
  });
});
