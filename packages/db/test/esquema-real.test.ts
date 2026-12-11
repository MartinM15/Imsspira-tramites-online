import { describe, expect, it } from "vitest";
import { getTableConfig } from "drizzle-orm/pg-core";
import { crearBd, auditoria, cuentaPago, historialCambios, intentoAcceso, pago, secretoCliente, consentimiento, verificacionIne, cotejoIne, datosAdicionales, confirmacionDatos, observacionFirmante, comprobanteDomicilio, aceptacionHonorarios, firma, documentoFirmado, lecturaIne, retoFacial, verificacionFacial, solicitud, tokenEnlace, usuarioPanel } from "../src";

// Solo corre contra una BD real (Supabase). Uso:
//   node --env-file=apps/web/.env.local ./node_modules/vitest/vitest.mjs run esquema-real   (desde packages/db)
const url = process.env.DIRECT_URL;

describe.skipIf(!url)("el esquema Drizzle coincide con la BD real", () => {
  const tablas = { usuarioPanel, cuentaPago, solicitud, secretoCliente, tokenEnlace, historialCambios, intentoAcceso, auditoria, pago, consentimiento, verificacionIne, cotejoIne, datosAdicionales, confirmacionDatos, observacionFirmante, comprobanteDomicilio, aceptacionHonorarios, firma, documentoFirmado, lecturaIne, retoFacial, verificacionFacial };
  it.each(Object.entries(tablas))("%s", async (_nombre, tabla) => {
    const bd = crearBd(url);
    try {
      // Drizzle selecciona cada columna declarada por nombre: si falta una en la BD, la consulta falla.
      await expect(bd.select().from(tabla).limit(1)).resolves.toBeDefined();
      expect(getTableConfig(tabla).columns.length).toBeGreaterThan(0);
    } finally {
      await bd.cerrar();
    }
  });
});
