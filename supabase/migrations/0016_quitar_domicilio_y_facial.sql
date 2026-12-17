-- Limpieza (16-dic-2026): retira lo que ya no usa ningún código.
--  · El domicilio ya no se captura por campos (va en la foto del comprobante, migración 0015).
--  · El reconocimiento facial / selfie se quitó del flujo (15-dic-2026).
-- Se aplica DESPUÉS de desplegar el código que ya no los usa (expand/contract). Respaldo previo en respaldos/ (local).
-- NO toca el valor 'rostro_ok' del enum estado_solicitud: los enums de Postgres no permiten quitar valores sin recrearlos
-- y los trámites antiguos pueden tener ese estado en su historial.
alter table datos_adicionales
  drop column calle,
  drop column num_exterior,
  drop column num_interior,
  drop column colonia,
  drop column codigo_postal,
  drop column municipio,
  drop column entidad;

drop table verificacion_facial;  -- primero la hija (referencia a reto_facial)
drop table reto_facial;
