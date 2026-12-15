-- El domicilio ya NO se captura como texto: el cliente sube una foto de su comprobante de domicilio (15-dic-2026).
-- Migración SOLO ADITIVA / que RELAJA restricciones, para no romper el código ya desplegado (que todavía escribe estas
-- columnas): las columnas de domicilio dejan de ser obligatorias y NO se eliminan. Se retirarán en una migración
-- posterior, cuando el código nuevo esté desplegado.
alter table datos_adicionales
  alter column calle drop not null,
  alter column num_exterior drop not null,
  alter column colonia drop not null,
  alter column codigo_postal drop not null,
  alter column municipio drop not null,
  alter column entidad drop not null;

-- Huella de la foto del comprobante: entra en lo que el cliente confirma y firma (va como anexo del contrato).
alter table comprobante_domicilio add column sha256 text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$');
