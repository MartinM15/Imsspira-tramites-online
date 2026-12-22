-- Aceptación de los Términos y Condiciones de uso, junto al consentimiento del aviso de privacidad.
-- Solo agrega (expand): el código anterior sigue funcionando; los consentimientos previos quedan en false
-- (esas personas no aceptaron los Términos, y así consta).
alter table consentimiento add column acepta_terminos boolean not null default false;
