// Espejo en Drizzle de supabase/migrations. La migración SQL es la fuente de verdad;
// si cambia una, cambia la otra en el mismo cambio.
import { sql } from "drizzle-orm";
import {
  bigint, boolean, customType, date, index, integer, numeric, jsonb, pgEnum, pgSequence, pgTable, text, timestamp, uuid, uniqueIndex,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });
const fecha = (nombre: string) => timestamp(nombre, { withTimezone: true, mode: "date" });

export const rolPanel = pgEnum("rol_panel", ["admin", "asesor"]);
export const estadoSolicitud = pgEnum("estado_solicitud", [
  "creada", "enviada", "abierta", "ine_ok", "rostro_ok", "datos_confirmados",
  "honorarios_aceptados", "firmada", "revision_manual", "error_datos", "expirada", "cancelada",
]);

export const folioSeq = pgSequence("folio_seq", { startWith: 1 });

export const usuarioPanel = pgTable("usuario_panel", {
  id: uuid("id").primaryKey(), // = auth.users.id
  nombre: text("nombre").notNull(),
  rol: rolPanel("rol").notNull().default("asesor"),
  activo: boolean("activo").notNull().default(true),
  creadoEn: fecha("creado_en").notNull().defaultNow(),
});

export const cuentaPago = pgTable("cuenta_pago", {
  id: uuid("id").primaryKey().defaultRandom(),
  banco: text("banco").notNull(),
  clabe: text("clabe").notNull(),
  beneficiario: text("beneficiario").notNull(),
  activa: boolean("activa").notNull().default(true),
  creadoEn: fecha("creado_en").notNull().defaultNow(),
});

export const solicitud = pgTable(
  "solicitud",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    folio: text("folio").notNull().unique().default(sql`'IMS-' || lpad(nextval('folio_seq')::text, 6, '0')`),
    nombre: text("nombre").notNull(),
    telefono: text("telefono").notNull(),
    curpCifrado: bytea("curp_cifrado").notNull(),
    curpHmac: text("curp_hmac").notNull(),
    nssCifrado: bytea("nss_cifrado").notNull(),
    afore: text("afore").notNull(),
    saldoCentavos: bigint("saldo_centavos", { mode: "number" }).notNull(),
    honorariosCentavos: bigint("honorarios_centavos", { mode: "number" }).notNull(),
    honorariosMotivoCambio: text("honorarios_motivo_cambio"),
    cuentaPagoId: uuid("cuenta_pago_id").references(() => cuentaPago.id), // legado: ya no se elige al crear (ver pago.cuentaPagoId)
    configLegalVersion: text("config_legal_version").notNull(),
    estado: estadoSolicitud("estado").notNull().default("creada"),
    creadoPor: uuid("creado_por").notNull().references(() => usuarioPanel.id),
    creadoEn: fecha("creado_en").notNull().defaultNow(),
    modificadoPor: uuid("modificado_por").notNull().references(() => usuarioPanel.id),
    modificadoEn: fecha("modificado_en").notNull().defaultNow(),
    pagado: boolean("pagado").notNull().default(false),
    pagadoMarcadoPor: uuid("pagado_marcado_por").references(() => usuarioPanel.id),
    pagadoEn: fecha("pagado_en"),
    notas: text("notas"),
    esPrueba: boolean("es_prueba").notNull().default(false), // trámite de prueba: se oculta de la operación diaria
  },
  (t) => [index().on(t.curpHmac), index().on(t.estado), index().on(t.creadoPor)],
);

export const secretoCliente = pgTable("secreto_cliente", {
  solicitudId: uuid("solicitud_id").primaryKey().references(() => solicitud.id),
  aforePasswordCifrado: bytea("afore_password_cifrado"),
  actualizadoPor: uuid("actualizado_por").references(() => usuarioPanel.id),
  actualizadoEn: fecha("actualizado_en").notNull().defaultNow(),
  eliminarDespuesDe: fecha("eliminar_despues_de"),
});

export const tokenEnlace = pgTable(
  "token_enlace",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    solicitudId: uuid("solicitud_id").notNull().references(() => solicitud.id),
    tokenHash: text("token_hash").notNull().unique(),
    creadoPor: uuid("creado_por").notNull().references(() => usuarioPanel.id),
    creadoEn: fecha("creado_en").notNull().defaultNow(),
    expiraEn: fecha("expira_en").notNull(),
    usadoEn: fecha("usado_en"),
    canceladoEn: fecha("cancelado_en"),
    canceladoPor: uuid("cancelado_por").references(() => usuarioPanel.id),
    enviadoEn: fecha("enviado_en"),
    enviadoPor: uuid("enviado_por").references(() => usuarioPanel.id),
  },
  (t) => [
    uniqueIndex("un_enlace_activo").on(t.solicitudId).where(sql`${t.usadoEn} is null and ${t.canceladoEn} is null`),
  ],
);

export const historialCambios = pgTable("historial_cambios", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  solicitudId: uuid("solicitud_id").notNull().references(() => solicitud.id),
  campo: text("campo").notNull(),
  valorAnterior: text("valor_anterior"),
  valorNuevo: text("valor_nuevo"),
  usuarioId: uuid("usuario_id").references(() => usuarioPanel.id),
  creadoEn: fecha("creado_en").notNull().defaultNow(),
});

export const intentoAcceso = pgTable(
  "intento_acceso",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    clave: text("clave").notNull(),
    tipo: text("tipo").notNull(),
    creadoEn: fecha("creado_en").notNull().defaultNow(),
  },
  (t) => [index().on(t.clave, t.creadoEn)],
);

// Solo inserción: hash y hash_previo los calcula el trigger de la BD.
export const auditoria = pgTable("auditoria", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  creadoEn: fecha("creado_en").notNull().defaultNow(),
  usuarioId: uuid("usuario_id"),
  accion: text("accion").notNull(),
  solicitudId: uuid("solicitud_id"),
  detalle: jsonb("detalle").notNull().default({}),
  hashPrevio: text("hash_previo"),
  hash: text("hash").notNull().default(""),
});

// Pagos de honorarios: no se editan ni se borran, solo se anulan (migración 0003).
export const pago = pgTable(
  "pago",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    solicitudId: uuid("solicitud_id").notNull().references(() => solicitud.id),
    fechaPago: date("fecha_pago", { mode: "string" }).notNull(), // YYYY-MM-DD
    montoCentavos: bigint("monto_centavos", { mode: "number" }).notNull(),
    cuentaPagoId: uuid("cuenta_pago_id").notNull().references(() => cuentaPago.id), // cuenta del catálogo donde entró el dinero
    registradoPor: uuid("registrado_por").notNull().references(() => usuarioPanel.id),
    registradoEn: fecha("registrado_en").notNull().defaultNow(),
    anuladoEn: fecha("anulado_en"),
    anuladoPor: uuid("anulado_por").references(() => usuarioPanel.id),
    motivoAnulacion: text("motivo_anulacion"),
  },
  (t) => [
    uniqueIndex("un_pago_vigente").on(t.solicitudId).where(sql`${t.anuladoEn} is null`),
    index().on(t.solicitudId),
  ],
);

// Flujo del firmante, etapa 1 (migración 0005)
export const consentimiento = pgTable("consentimiento", {
  id: uuid("id").primaryKey().defaultRandom(),
  solicitudId: uuid("solicitud_id").notNull().references(() => solicitud.id),
  tokenId: uuid("token_id").notNull().unique().references(() => tokenEnlace.id),
  configLegalVersion: text("config_legal_version").notNull(),
  aceptaDatosSensibles: boolean("acepta_datos_sensibles").notNull(),
  aceptadoEn: fecha("aceptado_en").notNull().defaultNow(),
  ip: text("ip"),
  userAgent: text("user_agent"),
});

export const verificacionIne = pgTable(
  "verificacion_ine",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    solicitudId: uuid("solicitud_id").notNull().references(() => solicitud.id),
    lado: text("lado", { enum: ["frente", "reverso"] }).notNull(),
    ruta: text("ruta").notNull().unique(),
    bytes: integer("bytes").notNull(),
    mime: text("mime").notNull(),
    nitidez: numeric("nitidez", { mode: "number" }),
    brillo: numeric("brillo", { mode: "number" }),
    creadoEn: fecha("creado_en").notNull().defaultNow(),
    reemplazadaEn: fecha("reemplazada_en"),
  },
  (t) => [
    uniqueIndex("un_ine_vigente").on(t.solicitudId, t.lado).where(sql`${t.reemplazadaEn} is null`),
    index().on(t.solicitudId),
  ],
);

export const cotejoIne = pgTable("cotejo_ine", {
  id: uuid("id").primaryKey().defaultRandom(),
  solicitudId: uuid("solicitud_id").notNull().references(() => solicitud.id),
  resultado: text("resultado", { enum: ["aprobado", "revision_manual", "rechazado"] }).notNull(),
  similitudNombre: numeric("similitud_nombre", { mode: "number" }),
  curpCoincide: boolean("curp_coincide"),
  proveedor: text("proveedor").notNull(),
  motivo: text("motivo"), // por qué se pidió repetir la INE (rechazo manual)
  creadoEn: fecha("creado_en").notNull().defaultNow(),
});

// Datos que captura el firmante tras verificar su identidad (migración 0006)
export const datosAdicionales = pgTable("datos_adicionales", {
  solicitudId: uuid("solicitud_id").primaryKey().references(() => solicitud.id),
  calle: text("calle"), // ya no se captura (ver migración 0015)
  numExterior: text("num_exterior"), // ya no se captura (ver migración 0015)
  numInterior: text("num_interior"),
  colonia: text("colonia"), // ya no se captura (ver migración 0015)
  codigoPostal: text("codigo_postal"), // ya no se captura (ver migración 0015)
  municipio: text("municipio"), // ya no se captura (ver migración 0015)
  entidad: text("entidad"), // ya no se captura (ver migración 0015)
  beneficiarioNombre: text("beneficiario_nombre").notNull(),
  beneficiarioParentesco: text("beneficiario_parentesco").notNull(),
  ref1Nombre: text("ref1_nombre").notNull(),
  ref1Telefono: text("ref1_telefono").notNull(),
  ref2Nombre: text("ref2_nombre").notNull(),
  ref2Telefono: text("ref2_telefono").notNull(),
  capturadoEn: fecha("capturado_en").notNull().defaultNow(),
  actualizadoEn: fecha("actualizado_en").notNull().defaultNow(),
});

// Revisión de documentos por el firmante (migración 0007)
export const confirmacionDatos = pgTable("confirmacion_datos", {
  id: uuid("id").primaryKey().defaultRandom(),
  solicitudId: uuid("solicitud_id").notNull().references(() => solicitud.id),
  tokenId: uuid("token_id").notNull().references(() => tokenEnlace.id),
  documentosHash: text("documentos_hash").notNull(),
  configLegalVersion: text("config_legal_version").notNull(),
  confirmadoEn: fecha("confirmado_en").notNull().defaultNow(),
  ip: text("ip"),
  userAgent: text("user_agent"),
});

export const observacionFirmante = pgTable("observacion_firmante", {
  id: uuid("id").primaryKey().defaultRandom(),
  solicitudId: uuid("solicitud_id").notNull().references(() => solicitud.id),
  tokenId: uuid("token_id").notNull().references(() => tokenEnlace.id),
  mensaje: text("mensaje").notNull(),
  creadoEn: fecha("creado_en").notNull().defaultNow(),
  ip: text("ip"),
});

// Foto del comprobante de domicilio (migración 0008)
export const comprobanteDomicilio = pgTable(
  "comprobante_domicilio",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    solicitudId: uuid("solicitud_id").notNull().references(() => solicitud.id),
    ruta: text("ruta").notNull().unique(),
    bytes: integer("bytes").notNull(),
    mime: text("mime").notNull(),
    nitidez: numeric("nitidez", { mode: "number" }),
    brillo: numeric("brillo", { mode: "number" }),
    sha256: text("sha256"), // huella de la foto (anexo del contrato)
    creadoEn: fecha("creado_en").notNull().defaultNow(),
    reemplazadaEn: fecha("reemplazada_en"),
  },
  (t) => [
    uniqueIndex("un_comprobante_vigente").on(t.solicitudId).where(sql`${t.reemplazadaEn} is null`),
    index().on(t.solicitudId),
  ],
);

// Cierre del flujo del firmante (migración 0009)
export const aceptacionHonorarios = pgTable("aceptacion_honorarios", {
  id: uuid("id").primaryKey().defaultRandom(),
  solicitudId: uuid("solicitud_id").notNull().references(() => solicitud.id),
  tokenId: uuid("token_id").notNull().references(() => tokenEnlace.id),
  montoCentavos: bigint("monto_centavos", { mode: "number" }).notNull(),
  textoHash: text("texto_hash").notNull(),
  fraseVideo: text("frase_video").notNull(),
  rutaVideo: text("ruta_video").notNull().unique(),
  videoBytes: integer("video_bytes").notNull(),
  videoMime: text("video_mime").notNull(),
  videoSha256: text("video_sha256").notNull(),
  videoDuracionMs: integer("video_duracion_ms"),
  configLegalVersion: text("config_legal_version").notNull(),
  aceptadoEn: fecha("aceptado_en").notNull().defaultNow(),
  ip: text("ip"),
  userAgent: text("user_agent"),
});

export const firma = pgTable("firma", {
  id: uuid("id").primaryKey().defaultRandom(),
  solicitudId: uuid("solicitud_id").notNull().unique().references(() => solicitud.id),
  tokenId: uuid("token_id").notNull().unique().references(() => tokenEnlace.id),
  nombreEscrito: text("nombre_escrito").notNull(),
  trazo: jsonb("trazo").$type<[number, number][][]>().notNull(),
  codigoVerificacion: text("codigo_verificacion").notNull().unique(),
  documentosHash: text("documentos_hash").notNull(),
  configLegalVersion: text("config_legal_version").notNull(),
  firmadoEn: fecha("firmado_en").notNull().defaultNow(),
  ip: text("ip"),
  userAgent: text("user_agent"),
});

export const documentoFirmado = pgTable(
  "documento_firmado",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    solicitudId: uuid("solicitud_id").notNull().references(() => solicitud.id),
    tipo: text("tipo", { enum: ["prestacion", "compromiso", "constancia"] }).notNull(),
    ruta: text("ruta").notNull().unique(),
    sha256: text("sha256").notNull(),
    bytes: integer("bytes").notNull(),
    creadoEn: fecha("creado_en").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("un_documento_por_tipo").on(t.solicitudId, t.tipo)],
);

// Lectura anticipada de la INE (migración 0010)
export const lecturaIne = pgTable(
  "lectura_ine",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    solicitudId: uuid("solicitud_id").notNull().references(() => solicitud.id),
    ruta: text("ruta").notNull().unique(),
    estado: text("estado", { enum: ["procesando", "lista", "error"] }).notNull().default("procesando"),
    proveedor: text("proveedor"),
    analisis: jsonb("analisis").$type<{
      curp: { estado: "exacta" | "aproximada" | "no_encontrada"; distancia: number | null };
      nombre: { coincidencia: number };
      vigencia: { anio: number | null; vencida: boolean };
      textoUtil: boolean;
    }>(),
    confianza: numeric("confianza", { mode: "number" }),
    msTotal: integer("ms_total"),
    creadoEn: fecha("creado_en").notNull().defaultNow(),
    terminadoEn: fecha("terminado_en"),
  },
  (t) => [index().on(t.solicitudId)],
);

// Selfie con prueba de vida (migración 0011)
export const retoFacial = pgTable(
  "reto_facial",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    solicitudId: uuid("solicitud_id").notNull().references(() => solicitud.id),
    tokenId: uuid("token_id").notNull().references(() => tokenEnlace.id),
    acciones: jsonb("acciones").$type<[string, string]>().notNull(),
    codigo: text("codigo").notNull(),
    creadoEn: fecha("creado_en").notNull().defaultNow(),
    expiraEn: fecha("expira_en").notNull(),
    usadoEn: fecha("usado_en"),
  },
  (t) => [index().on(t.solicitudId)],
);

export const verificacionFacial = pgTable(
  "verificacion_facial",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    solicitudId: uuid("solicitud_id").notNull().references(() => solicitud.id),
    retoId: uuid("reto_id").notNull().unique().references(() => retoFacial.id),
    rutaFoto: text("ruta_foto").notNull().unique(),
    fotoBytes: integer("foto_bytes").notNull(),
    rutaVideo: text("ruta_video").notNull().unique(),
    videoBytes: integer("video_bytes").notNull(),
    videoMime: text("video_mime").notNull(),
    videoDuracionMs: integer("video_duracion_ms"),
    comparacion: text("comparacion", { enum: ["procesando", "lista", "sin_rostro_selfie", "sin_rostro_ine", "sin_lectura", "error"] }).notNull().default("procesando"),
    similitud: numeric("similitud", { mode: "number" }),
    msComparacion: integer("ms_comparacion"),
    proveedor: text("proveedor"),
    estado: text("estado", { enum: ["pendiente", "aprobada", "rechazada"] }).notNull().default("pendiente"),
    revisadoPor: uuid("revisado_por").references(() => usuarioPanel.id),
    revisadoEn: fecha("revisado_en"),
    motivo: text("motivo"),
    creadoEn: fecha("creado_en").notNull().defaultNow(),
    reemplazadaEn: fecha("reemplazada_en"),
  },
  (t) => [uniqueIndex("un_rostro_vigente").on(t.solicitudId).where(sql`${t.reemplazadaEn} is null`), index().on(t.solicitudId)],
);
