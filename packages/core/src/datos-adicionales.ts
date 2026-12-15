// Validación de los datos que captura el firmante (spec §4, paso 4). Pura: se prueba sin servidor ni base de datos.

// El domicilio ya NO se captura como texto: el cliente sube una foto de su comprobante de domicilio, que va como anexo del
// contrato (decisión 15-dic-2026).
export interface DatosAdicionales {
  beneficiarioNombre: string;
  beneficiarioParentesco: string;
  ref1Nombre: string;
  ref1Telefono: string;
  ref2Nombre: string;
  ref2Telefono: string;
}

export const CAMPOS_DATOS_ADICIONALES = [
  "beneficiarioNombre", "beneficiarioParentesco",
  "ref1Nombre", "ref1Telefono", "ref2Nombre", "ref2Telefono",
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

  const beneficiarioNombre = v("beneficiarioNombre");
  if (!nombreCompleto(beneficiarioNombre)) e.beneficiarioNombre = "Escribe nombre y apellido del beneficiario.";
  const beneficiarioParentesco = texto("beneficiarioParentesco", "el parentesco", 3, 40);

  const cliente = normalizarTelefono(contexto.telefonoCliente) ?? contexto.telefonoCliente.replace(/\D/g, "");
  const referencia = (n: "1" | "2") => {
    const nombre = v(`ref${n}Nombre` as never);
    const telefono = normalizarTelefono(v(`ref${n}Telefono` as never));
    if (!nombreCompleto(nombre)) e[`ref${n}Nombre`] = "Escribe nombre y apellido de la referencia.";
    if (!telefono) e[`ref${n}Telefono`] = "Teléfono de 10 dígitos.";
    else if (telefono === cliente) e[`ref${n}Telefono`] = "La referencia no puede ser tu propio número.";
    return { nombre, telefono: telefono ?? "" };
  };
  const r1 = referencia("1");
  const r2 = referencia("2");
  if (r1.telefono && r1.telefono === r2.telefono && !e.ref2Telefono) e.ref2Telefono = "Las dos referencias deben tener teléfonos distintos.";
  if (r1.nombre && r1.nombre.toLowerCase() === r2.nombre.toLowerCase() && !e.ref2Nombre) e.ref2Nombre = "Las dos referencias deben ser personas distintas.";

  if (Object.keys(e).length) return { errores: e };
  return {
    errores: {},
    datos: {
      beneficiarioNombre, beneficiarioParentesco,
      ref1Nombre: r1.nombre, ref1Telefono: r1.telefono,
      ref2Nombre: r2.nombre, ref2Telefono: r2.telefono,
    },
  };
}
