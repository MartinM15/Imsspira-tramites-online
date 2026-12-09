// Validación de los datos que captura el firmante (spec §4, paso 4). Pura: se prueba sin servidor ni base de datos.
import { ENTIDADES_MX } from "./catalogos";

export interface DatosAdicionales {
  calle: string;
  numExterior: string;
  numInterior: string | null;
  colonia: string;
  codigoPostal: string;
  municipio: string;
  entidad: string;
  beneficiarioNombre: string;
  beneficiarioParentesco: string;
  beneficiarioTelefono: string | null;
  ref1Nombre: string;
  ref1Direccion: string;
  ref1Telefono: string;
  ref2Nombre: string;
  ref2Direccion: string;
  ref2Telefono: string;
}

export const CAMPOS_DATOS_ADICIONALES = [
  "calle", "numExterior", "numInterior", "colonia", "codigoPostal", "municipio", "entidad",
  "beneficiarioNombre", "beneficiarioParentesco", "beneficiarioTelefono",
  "ref1Nombre", "ref1Direccion", "ref1Telefono", "ref2Nombre", "ref2Direccion", "ref2Telefono",
] as const;

/** Teléfono mexicano de 10 dígitos (acepta +52 y separadores). null si no es plausible. */
export function normalizarTelefono(t: string): string | null {
  let d = t.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("52")) d = d.slice(2);
  if (!/^\d{10}$/.test(d)) return null;
  if (/^[01]/.test(d) || /^(\d)\1{9}$/.test(d)) return null; // lada inexistente o dígitos repetidos
  return d;
}

const limpio = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const RE_NOMBRE = /^[\p{L}][\p{L}\s.'’-]{2,118}[\p{L}.]$/u;

function nombreCompleto(v: string): boolean {
  return RE_NOMBRE.test(v) && v.split(" ").filter((p) => p.length > 1 || /\./.test(p)).length >= 2;
}

export function validarDatosAdicionales(
  entrada: Partial<Record<(typeof CAMPOS_DATOS_ADICIONALES)[number], string>>,
  contexto: { telefonoCliente: string },
): { datos?: DatosAdicionales; errores: Record<string, string> } {
  const e: Record<string, string> = {};
  const v = (k: (typeof CAMPOS_DATOS_ADICIONALES)[number]) => limpio(entrada[k]);

  const texto = (k: (typeof CAMPOS_DATOS_ADICIONALES)[number], etiqueta: string, min = 2, max = 120) => {
    const t = v(k);
    if (t.length < min) e[k] = `Escribe ${etiqueta}.`;
    else if (t.length > max) e[k] = "Es demasiado largo.";
    return t;
  };

  const calle = texto("calle", "la calle");
  const numExterior = texto("numExterior", "el número exterior", 1, 20);
  const numInterior = v("numInterior") || null;
  if (numInterior && numInterior.length > 20) e.numInterior = "Es demasiado largo.";
  const colonia = texto("colonia", "la colonia");
  const codigoPostal = v("codigoPostal").replace(/\D/g, "");
  if (!/^\d{5}$/.test(codigoPostal)) e.codigoPostal = "El código postal son 5 dígitos.";
  const municipio = texto("municipio", "el municipio o alcaldía");
  const entidad = v("entidad");
  if (!(ENTIDADES_MX as readonly string[]).includes(entidad)) e.entidad = "Elige el estado.";

  const beneficiarioNombre = v("beneficiarioNombre");
  if (!nombreCompleto(beneficiarioNombre)) e.beneficiarioNombre = "Escribe nombre y apellido del beneficiario.";
  const beneficiarioParentesco = texto("beneficiarioParentesco", "el parentesco", 3, 40);
  let beneficiarioTelefono: string | null = null;
  if (v("beneficiarioTelefono")) {
    beneficiarioTelefono = normalizarTelefono(v("beneficiarioTelefono"));
    if (!beneficiarioTelefono) e.beneficiarioTelefono = "Teléfono de 10 dígitos.";
  }

  const cliente = normalizarTelefono(contexto.telefonoCliente) ?? contexto.telefonoCliente.replace(/\D/g, "");
  const referencia = (n: "1" | "2") => {
    const nombre = v(`ref${n}Nombre` as never);
    const direccion = v(`ref${n}Direccion` as never);
    const telefono = normalizarTelefono(v(`ref${n}Telefono` as never));
    if (!nombreCompleto(nombre)) e[`ref${n}Nombre`] = "Escribe nombre y apellido de la referencia.";
    if (direccion.length < 8) e[`ref${n}Direccion`] = "Escribe la dirección de la referencia.";
    else if (direccion.length > 200) e[`ref${n}Direccion`] = "Es demasiado larga.";
    if (!telefono) e[`ref${n}Telefono`] = "Teléfono de 10 dígitos.";
    else if (telefono === cliente) e[`ref${n}Telefono`] = "La referencia no puede ser tu propio número.";
    return { nombre, direccion, telefono: telefono ?? "" };
  };
  const r1 = referencia("1");
  const r2 = referencia("2");
  if (r1.telefono && r1.telefono === r2.telefono && !e.ref2Telefono) e.ref2Telefono = "Las dos referencias deben tener teléfonos distintos.";
  if (r1.nombre && r1.nombre.toLowerCase() === r2.nombre.toLowerCase() && !e.ref2Nombre) e.ref2Nombre = "Las dos referencias deben ser personas distintas.";

  if (Object.keys(e).length) return { errores: e };
  return {
    errores: {},
    datos: {
      calle, numExterior, numInterior, colonia, codigoPostal, municipio, entidad,
      beneficiarioNombre, beneficiarioParentesco, beneficiarioTelefono,
      ref1Nombre: r1.nombre, ref1Direccion: r1.direccion, ref1Telefono: r1.telefono,
      ref2Nombre: r2.nombre, ref2Direccion: r2.direccion, ref2Telefono: r2.telefono,
    },
  };
}
