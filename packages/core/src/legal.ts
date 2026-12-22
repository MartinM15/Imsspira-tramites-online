import { z } from "zod";
import { pesosACentavos } from "./dinero";
import { placeholdersDesconocidos } from "./plantillas";

const tramo = z.object({
  desde: z.number().nonnegative(),
  hasta: z.number().positive().nullable(),
  honorarios: z.number().positive(),
});

const clausula = z.object({
  titulo: z.string().min(1),
  texto: z.string().min(1),
  /** La cláusula solo aparece si ese parámetro aplica (p. ej. sin pagaré no hay cláusula de pagaré). */
  solo_si: z.enum(["pagare", "interes", "penalizacion"]).optional(),
});
const parrafo = z.object({ texto: z.string().min(1), solo_si: z.enum(["pagare", "interes", "penalizacion"]).optional() });
/**
 * Documento público largo (aviso de privacidad, términos). Cada bloque es un párrafo; convenciones de formato:
 * «- » al inicio = viñeta, «| a | b» = fila de tabla (las filas consecutivas forman una tabla).
 */
const documentoPublico = z.object({
  titulo: z.string().min(1),
  encabezado: z.array(z.string().min(1)),
  secciones: z.array(z.object({ titulo: z.string().min(1), bloques: z.array(z.string().min(1)).min(1) })).min(1),
});

const plantillaDocumento = z.object({
  titulo: z.string().min(1),
  /** Anexo con la foto del comprobante de domicilio del cliente (el domicilio ya no se captura como texto). */
  anexo_domicilio: z.object({ titulo: z.string().min(1), leyenda: z.string().min(1) }).optional(),
  preambulo: z.string().min(1),
  clausulas: z.array(clausula).min(1),
  cierre: z.string().min(1),
});

export const esquemaLegal = z.object({
  version: z.string().min(1),
  vigente_desde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  revisado_por_abogado: z.boolean(),
  empresa: z.object({
    razon_social: z.string().min(1),
    ciudad: z.string().min(1),
    estado: z.string().min(1),
    rfc: z.string().min(12),
    domicilio: z.string().min(10),
    correo_contacto: z.string().min(5),
  }),
  pago_honorarios: z.object({
    momento: z.enum(["mismo_dia_de_recepcion", "plazo_fijo"]),
    plazo_maximo_dias_habiles: z.number().int().nonnegative(),
    // Las cuentas de IMSSPIRA NO aparecen en el contrato: solo este texto (el asesor indica la cuenta).
    cuenta_deposito: z.object({ texto: z.string().min(10) }),
  }),
  interes_moratorio: z.object({
    aplica: z.boolean(),
    tasa_porcentaje: z.number().positive().nullable(),
    periodicidad: z.enum(["diaria", "mensual", "anual"]),
    tope_porcentaje_anual: z.number().positive().nullable(),
  }),
  penalizacion_cancelacion: z.object({
    aplica: z.boolean(),
    tipo: z.enum(["porcentaje_honorarios", "monto_fijo"]),
    valor: z.number().positive().nullable(),
  }),
  // Aviso de privacidad: texto de la casilla + documento completo (se publica en /aviso-de-privacidad).
  aviso_privacidad: z.object({
    version: z.string().min(1),
    url: z.string().url().nullable(),
    texto_consentimiento: z.string().min(20),
    documento: documentoPublico,
  }),
  // Términos y condiciones de uso de la aplicación: casilla propia + documento (se publica en /terminos-y-condiciones).
  terminos_condiciones: z.object({
    version: z.string().min(1),
    texto_aceptacion: z.string().min(10),
    documento: documentoPublico,
  }),
  proteccion_datos: z.object({ ley: z.string().min(1) }),
  garantia_cobro: z.object({
    usa_pagare: z.boolean(),
    texto_ejecucion: z.string().nullable(),
  }),
  contrasena_afore: z.object({
    capturar: z.boolean(),
    dias_retencion_tras_cierre: z.number().int().nonnegative(),
  }),
  tabla_honorarios: z.array(tramo).min(1),
  // Texto de los documentos (el abogado lo reemplaza por el definitivo). Solo marcadores conocidos: ver plantillas.ts.
  documentos: z.object({ prestacion: plantillaDocumento, compromiso: plantillaDocumento }),
  // Leyenda que el firmante acepta con casilla y video (spec §7) y la frase que dice en el video.
  aceptacion_honorarios: z.object({
    titulo: z.string().min(1),
    parrafos: z.array(parrafo).min(1),
    casilla: z.string().min(10),
    frase_video: z.string().min(10),
  }),
});

export type ConfigLegal = z.infer<typeof esquemaLegal>;

/** Valida el JSON y además revisa que la tabla de honorarios no tenga huecos ni traslapes. */
export function cargarConfigLegal(json: unknown): ConfigLegal {
  const cfg = esquemaLegal.parse(json);
  validarTabla(cfg.tabla_honorarios);
  const ac = cfg.aceptacion_honorarios;
  const malAc = [...new Set([ac.titulo, ac.casilla, ac.frase_video, ...ac.parrafos.map((x) => x.texto)].flatMap(placeholdersDesconocidos))];
  if (malAc.length) throw new Error(`aceptacion_honorarios: marcador(es) desconocido(s): ${malAc.join(", ")}`);
  for (const [doc, p] of Object.entries(cfg.documentos)) {
    const textos = [p.titulo, p.preambulo, p.cierre, p.anexo_domicilio?.titulo ?? "", p.anexo_domicilio?.leyenda ?? "", ...p.clausulas.flatMap((c) => [c.titulo, c.texto])];
    const mal = [...new Set(textos.flatMap(placeholdersDesconocidos))];
    if (mal.length) throw new Error(`documentos.${doc}: marcador(es) desconocido(s): ${mal.join(", ")}`);
  }
  return cfg;
}

function validarTabla(tabla: ConfigLegal["tabla_honorarios"]): void {
  const ord = [...tabla].sort((a, b) => a.desde - b.desde);
  if (ord[0]!.desde !== 0) throw new Error("La tabla de honorarios debe iniciar en 0");
  for (let i = 0; i < ord.length; i++) {
    const t = ord[i]!;
    const sig = ord[i + 1];
    if (sig) {
      if (t.hasta === null) throw new Error("Solo el último tramo puede tener 'hasta' nulo");
      if (t.hasta !== sig.desde) throw new Error(`Hueco o traslape entre ${t.hasta} y ${sig.desde}`);
    } else if (t.hasta !== null) {
      throw new Error("El último tramo debe tener 'hasta' nulo");
    }
  }
}

/** Rutas de los valores requeridos que siguen en null (pendientes del abogado). */
export function valoresPendientes(cfg: ConfigLegal): string[] {
  const p: string[] = [];
  if (cfg.interes_moratorio.aplica) {
    if (cfg.interes_moratorio.tasa_porcentaje === null) p.push("interes_moratorio.tasa_porcentaje");
    if (cfg.interes_moratorio.tope_porcentaje_anual === null) p.push("interes_moratorio.tope_porcentaje_anual");
  }
  if (cfg.penalizacion_cancelacion.aplica && cfg.penalizacion_cancelacion.valor === null) {
    p.push("penalizacion_cancelacion.valor");
  }
  if (cfg.garantia_cobro.usa_pagare && !cfg.garantia_cobro.texto_ejecucion) {
    p.push("garantia_cobro.texto_ejecucion");
  }
  return p;
}

export function esBorrador(cfg: ConfigLegal): boolean {
  return !cfg.revisado_por_abogado || valoresPendientes(cfg).length > 0;
}

/**
 * En producción no se generan enlaces mientras la configuración sea borrador.
 * `permitirBorrador` es un interruptor EXPLÍCITO de pruebas (no cambia el estado legal: el documento sigue marcado BORRADOR).
 */
export function puedeGenerarEnlaces(
  cfg: ConfigLegal,
  entorno: "produccion" | "desarrollo",
  opciones: { permitirBorrador?: boolean } = {},
): boolean {
  return entorno === "desarrollo" || opciones.permitirBorrador === true || !esBorrador(cfg);
}

/**
 * Honorarios en centavos para un saldo en centavos.
 * Rangos: desde inclusive, hasta exclusive. $30,000 o más -> tramo superior.
 */
export function honorariosParaSaldo(cfg: ConfigLegal, saldoCentavos: number): number {
  if (!Number.isInteger(saldoCentavos) || saldoCentavos < 0) {
    throw new RangeError("El saldo debe ser un entero de centavos no negativo");
  }
  for (const t of cfg.tabla_honorarios) {
    const desde = pesosACentavos(t.desde);
    const hasta = t.hasta === null ? Infinity : pesosACentavos(t.hasta);
    if (saldoCentavos >= desde && saldoCentavos < hasta) return pesosACentavos(t.honorarios);
  }
  throw new Error("Saldo fuera de la tabla de honorarios");
}
