// Construye el contenido de los dos documentos (spec §5) a partir del JSON legal y los datos del trámite.
// Pura: no dibuja nada. El PDF se genera en la app a partir de este modelo, y el hash del modelo es lo que
// el firmante confirma y firma.
import { createHash } from "node:crypto";
import { centavosALetra, formatoMoneda } from "./dinero";
import { esBorrador, type ConfigLegal } from "./legal";
import { ordinal, renderizarPlantilla, type Placeholder } from "./plantillas";
import type { DatosAdicionales } from "./datos-adicionales";

export const POR_DEFINIR = "[por definir]";

export interface DatosDocumento {
  nombre: string;
  curp: string;
  nss: string;
  telefono: string;
  afore: string;
  saldoCentavos: number;
  honorariosCentavos: number;
  contrasenaAforeRegistrada: boolean;
  adicionales: DatosAdicionales;
  /** Huella SHA-256 de la foto del comprobante de domicilio (va como anexo del contrato). null si no hay. */
  comprobanteSha256: string | null;
  /** Fecha de la firma. null en la vista previa (aún no se firma). */
  fechaFirma: Date | null;
}

export interface DocumentoModelo {
  tipo: "prestacion" | "compromiso";
  titulo: string;
  preambulo: string;
  /** Datos clave en tabla (se muestran arriba del compromiso). */
  resumen: { etiqueta: string; valor: string }[];
  clausulas: { ordinal: string; titulo: string; texto: string }[];
  cierre: string;
  /** Anexo con el comprobante de domicilio. La huella entra en lo que el cliente confirma y firma. */
  anexo: { titulo: string; leyenda: string; sha256: string } | null;
  /** Marca de agua: la configuración legal es borrador o el texto trae valores por definir. */
  borrador: boolean;
  versionLegal: string;
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** "10 de diciembre de 2026" en la zona horaria de México. */
export function fechaLargaMx(d: Date): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(d).split("-").map(Number) as [number, number, number];
  return `${p[2]} de ${MESES[p[1] - 1]} de ${p[0]}`;
}

const pesos = (c: number) => `${formatoMoneda(c)} M.N.`;
const dias = (n: number) => `${n} ${n === 1 ? "día hábil" : "días hábiles"}`;

export function describirInteres(cfg: ConfigLegal): string {
  const i = cfg.interes_moratorio;
  if (!i.aplica) return "";
  const per = { diaria: "diario", mensual: "mensual", anual: "anual" }[i.periodicidad];
  const tasa = i.tasa_porcentaje === null ? POR_DEFINIR : `${i.tasa_porcentaje}% ${per}`;
  const tope = i.tope_porcentaje_anual === null ? POR_DEFINIR : `${i.tope_porcentaje_anual}%`;
  return `${tasa}, con un tope anual de ${tope}`;
}

export function describirPenalizacion(cfg: ConfigLegal): string {
  const p = cfg.penalizacion_cancelacion;
  if (!p.aplica) return "";
  if (p.valor === null) return POR_DEFINIR;
  return p.tipo === "monto_fijo" ? pesos(Math.round(p.valor * 100)) : `el ${p.valor}% de los honorarios`;
}

export function describirMomentoPago(cfg: ConfigLegal): string {
  const { momento, plazo_maximo_dias_habiles: n } = cfg.pago_honorarios;
  return momento === "mismo_dia_de_recepcion"
    ? `el mismo día en que se reciban los recursos del retiro y, a más tardar, dentro de ${dias(n)} siguiente${n === 1 ? "" : "s"}`
    : `dentro de ${dias(n)}`;
}

export function valoresPlantilla(cfg: ConfigLegal, d: DatosDocumento): Record<Placeholder, string> {
  const a = d.adicionales;
  return {
    RAZON_SOCIAL: cfg.empresa.razon_social,
    RFC: cfg.empresa.rfc,
    DOMICILIO_EMPRESA: cfg.empresa.domicilio,
    CIUDAD: cfg.empresa.ciudad,
    ESTADO: cfg.empresa.estado,
    FECHA: d.fechaFirma ? fechaLargaMx(d.fechaFirma) : "[fecha de firma]",
    NOMBRE: d.nombre,
    CURP: d.curp,
    NSS: d.nss,
    TELEFONO: d.telefono,
    AFORE: d.afore,
    SALDO: formatoMoneda(d.saldoCentavos),
    SALDO_LETRA: centavosALetra(d.saldoCentavos),
    HONORARIOS: formatoMoneda(d.honorariosCentavos),
    HONORARIOS_LETRA: centavosALetra(d.honorariosCentavos),
    MOMENTO_PAGO: describirMomentoPago(cfg),
    TEXTO_CUENTA: cfg.pago_honorarios.cuenta_deposito.texto,
    INTERES: describirInteres(cfg),
    PENALIZACION: describirPenalizacion(cfg),
    GARANTIA: cfg.garantia_cobro.usa_pagare ? (cfg.garantia_cobro.texto_ejecucion ?? POR_DEFINIR) : "",
    LEY_DATOS: cfg.proteccion_datos.ley,
    // La contraseña NUNCA se escribe en un documento: solo si existe o no (regla 2).
    ESTADO_CONTRASENA: d.contrasenaAforeRegistrada ? "Registrada" : "Pendiente",
    BENEFICIARIO: `${a.beneficiarioNombre} (${a.beneficiarioParentesco})`,
    REFERENCIA_1: `${a.ref1Nombre}, teléfono ${a.ref1Telefono}`,
    REFERENCIA_2: `${a.ref2Nombre}, teléfono ${a.ref2Telefono}`,
  };
}

const aplica = (cfg: ConfigLegal, c: "pagare" | "interes" | "penalizacion" | undefined) =>
  c === undefined ||
  (c === "pagare" && cfg.garantia_cobro.usa_pagare) ||
  (c === "interes" && cfg.interes_moratorio.aplica) ||
  (c === "penalizacion" && cfg.penalizacion_cancelacion.aplica);

export function construirDocumentos(cfg: ConfigLegal, d: DatosDocumento): Record<"prestacion" | "compromiso", DocumentoModelo> {
  const v = valoresPlantilla(cfg, d);
  const render = (t: string) => renderizarPlantilla(t, v);

  const armar = (tipo: DocumentoModelo["tipo"], resumen: DocumentoModelo["resumen"]): DocumentoModelo => {
    const p = cfg.documentos[tipo];
    const clausulas = p.clausulas
      .filter((c) => aplica(cfg, c.solo_si))
      .map((c, i) => ({ ordinal: ordinal(i), titulo: render(c.titulo), texto: render(c.texto) }));
    const m: DocumentoModelo = {
      tipo, titulo: render(p.titulo), preambulo: render(p.preambulo), resumen, clausulas, cierre: render(p.cierre),
      anexo: p.anexo_domicilio && d.comprobanteSha256
        ? { titulo: render(p.anexo_domicilio.titulo), leyenda: render(p.anexo_domicilio.leyenda), sha256: d.comprobanteSha256 }
        : null,
      borrador: false, versionLegal: cfg.version,
    };
    const todo = [m.preambulo, m.cierre, ...clausulas.map((c) => c.texto)].join(" ");
    m.borrador = esBorrador(cfg) || todo.includes(POR_DEFINIR);
    return m;
  };

  return {
    prestacion: armar("prestacion", []),
    compromiso: armar("compromiso", [
      { etiqueta: "Nombre", valor: d.nombre },
      { etiqueta: "CURP", valor: d.curp },
      { etiqueta: "NSS", valor: d.nss },
      { etiqueta: "AFORE", valor: d.afore },
      { etiqueta: "Saldo", valor: `${formatoMoneda(d.saldoCentavos)} (${centavosALetra(d.saldoCentavos)})` },
      { etiqueta: "Honorarios", valor: `${formatoMoneda(d.honorariosCentavos)} (${centavosALetra(d.honorariosCentavos)})` },
      { etiqueta: "Contraseña de AFORE", valor: v.ESTADO_CONTRASENA },
    ]),
  };
}

/** Huella del contenido exacto de los dos documentos: lo que el firmante confirma y firma. */
export function hashDocumentos(docs: Record<"prestacion" | "compromiso", DocumentoModelo>): string {
  return createHash("sha256").update(JSON.stringify([docs.prestacion, docs.compromiso])).digest("hex");
}

// ───────────── Aceptación de honorarios (spec §7) ─────────────

export interface AceptacionModelo {
  titulo: string;
  parrafos: string[];
  casilla: string;
  /** Lo que la persona dice en el video. */
  fraseVideo: string;
  montoCentavos: number;
  versionLegal: string;
}

export function construirAceptacion(cfg: ConfigLegal, d: DatosDocumento): AceptacionModelo {
  const v = valoresPlantilla(cfg, d);
  const a = cfg.aceptacion_honorarios;
  return {
    titulo: renderizarPlantilla(a.titulo, v),
    parrafos: a.parrafos.filter((p) => aplica(cfg, p.solo_si)).map((p) => renderizarPlantilla(p.texto, v)),
    casilla: renderizarPlantilla(a.casilla, v),
    fraseVideo: renderizarPlantilla(a.frase_video, v),
    montoCentavos: d.honorariosCentavos,
    versionLegal: cfg.version,
  };
}

/** Huella del texto exacto que se le mostró: queda guardada junto con el video como evidencia. */
export function hashAceptacion(a: AceptacionModelo): string {
  return createHash("sha256").update(JSON.stringify(a)).digest("hex");
}
