// Motor de plantillas de los documentos. Los textos legales viven en config/legal.json con marcadores {{ASÍ}};
// aquí solo se sustituyen. Un marcador desconocido es un error (evita publicar "{{NOMBRE_}}" por una errata).

export const PLACEHOLDERS = [
  "RAZON_SOCIAL", "RFC", "DOMICILIO_EMPRESA", "CIUDAD", "ESTADO", "FECHA",
  "NOMBRE", "CURP", "NSS", "TELEFONO", "AFORE", "SALDO", "SALDO_LETRA",
  "HONORARIOS", "HONORARIOS_LETRA", "MOMENTO_PAGO", "TEXTO_CUENTA", "INTERES", "PENALIZACION", "GARANTIA",
  "LEY_DATOS", "ESTADO_CONTRASENA", "BENEFICIARIO", "REFERENCIA_1", "REFERENCIA_2",
] as const;
export type Placeholder = (typeof PLACEHOLDERS)[number];

const RE = /\{\{\s*([A-Z0-9_]+)\s*\}\}/g;

export function extraerPlaceholders(texto: string): string[] {
  return [...texto.matchAll(RE)].map((m) => m[1]!);
}

/** Marcadores que no existen en PLACEHOLDERS (para validar el JSON legal al cargarlo). */
export function placeholdersDesconocidos(texto: string): string[] {
  return extraerPlaceholders(texto).filter((p) => !(PLACEHOLDERS as readonly string[]).includes(p));
}

export function renderizarPlantilla(texto: string, valores: Record<Placeholder, string>): string {
  const mal = placeholdersDesconocidos(texto);
  if (mal.length) throw new Error(`Marcador(es) desconocido(s) en la plantilla: ${mal.join(", ")}`);
  return texto.replace(RE, (_, k: Placeholder) => valores[k]).replace(/[ \t]+/g, " ").replace(/ +([.,;:])/g, "$1").trim();
}

const ORDINALES = [
  "PRIMERA", "SEGUNDA", "TERCERA", "CUARTA", "QUINTA", "SEXTA", "SÉPTIMA", "OCTAVA", "NOVENA", "DÉCIMA",
  "DÉCIMA PRIMERA", "DÉCIMA SEGUNDA", "DÉCIMA TERCERA", "DÉCIMA CUARTA", "DÉCIMA QUINTA", "DÉCIMA SEXTA",
];
/** Las cláusulas condicionales cambian la numeración: se calcula, no se escribe a mano en el JSON. */
export const ordinal = (i: number) => ORDINALES[i] ?? `CLÁUSULA ${i + 1}`;
