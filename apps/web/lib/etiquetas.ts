export const ETIQUETA_ESTADO: Record<string, string> = {
  creada: "Creada", enviada: "Enviada", abierta: "Abierta", ine_ok: "INE verificada", rostro_ok: "Rostro verificado",
  datos_confirmados: "Datos confirmados", honorarios_aceptados: "Honorarios aceptados", firmada: "Firmada",
  revision_manual: "Revisión manual", error_datos: "Error en datos", expirada: "Expirada", cancelada: "Cancelada",
};

const zona = "America/Mexico_City";
export const fechaHora = (d: Date) =>
  new Intl.DateTimeFormat("es-MX", { dateStyle: "short", timeStyle: "short", timeZone: zona }).format(d);

/** "10 de diciembre de 2026, 13:16 h" (hora de México). */
export const fechaHoraLarga = (d: Date) =>
  new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeStyle: "short", hour12: false, timeZone: zona }).format(d) + " h";

/** Texto legible de cada acción de la bitácora (línea de tiempo del trámite). */
export const ETIQUETA_ACCION: Record<string, string> = {
  solicitud_creada: "Solicitud creada", enlace_generado: "Enlace generado", enlace_enviado_whatsapp: "Enlace enviado por WhatsApp",
  consentimiento_aceptado: "El cliente aceptó el tratamiento de datos", ine_subida: "El cliente subió una foto de su INE",
  ine_cotejada: "Verificación automática de la INE", ine_vista: "Se vieron las fotos de la INE", ine_aprobada_manual: "Identidad aprobada manualmente",
  ine_rechazada_manual: "Fotos de la INE descartadas (se pidieron nuevas)", comprobante_subido: "El cliente subió su comprobante de domicilio",
  comprobante_visto: "Se vio el comprobante de domicilio", datos_adicionales_capturados: "El cliente capturó sus datos adicionales",
  datos_adicionales_corregidos: "El cliente corrigió sus datos adicionales", documentos_confirmados: "El cliente confirmó sus documentos",
  problema_reportado: "El cliente reportó un problema", tramite_reanudado: "Trámite reanudado", honorarios_aceptados: "El cliente aceptó los honorarios (casilla y video)",
  marcado_prueba: "Marcado como trámite de prueba", desmarcado_prueba: "Se quitó la marca de prueba", pruebas_archivadas: "Trámites de prueba archivados",
  contrasena_restablecida: "Contraseña de un usuario restablecida",
  video_visto: "Se vio el video de aceptación", documentos_firmados: "Documentos firmados", documento_firmado_descargado: "Se descargó un documento firmado",
  pago_confirmado: "Pago confirmado", pago_anulado: "Pago anulado", dato_copiado: "Se copió un dato (CURP o NSS)",
  pagado_marcado: "Marcado como pagado", pagado_desmarcado: "Desmarcado como pagado",
  confirmacion_obsoleta: "El texto de los documentos cambió: se le pidió revisarlos de nuevo",
  selfie_subida: "El cliente grabó su selfie con prueba de vida", selfie_vista: "Se vieron la selfie y el video del reto",
  rostro_aprobado: "Verificación facial aprobada", rostro_rechazado: "Verificación facial rechazada (se pidió otra selfie)",
};
