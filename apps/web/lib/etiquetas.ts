export const ETIQUETA_ESTADO: Record<string, string> = {
  creada: "Creada", enviada: "Enviada", abierta: "Abierta", ine_ok: "INE verificada", rostro_ok: "Rostro verificado",
  datos_confirmados: "Datos confirmados", honorarios_aceptados: "Honorarios aceptados", firmada: "Firmada",
  revision_manual: "Revisión manual", error_datos: "Error en datos", expirada: "Expirada", cancelada: "Cancelada",
};

const zona = "America/Mexico_City";
export const fechaHora = (d: Date) =>
  new Intl.DateTimeFormat("es-MX", { dateStyle: "short", timeStyle: "short", timeZone: zona }).format(d);
