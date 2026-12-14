-- La confirmación de documentos y la aceptación de honorarios son evidencia del TRÁMITE, que puede pasar por varios
-- enlaces (se regeneran al vencer) y repetirse si el texto legal cambia. Ya no se limitan a una por enlace: se usa la
-- más reciente. Los registros siguen siendo de solo inserción. Migración que solo RELAJA una restricción.
alter table confirmacion_datos drop constraint if exists confirmacion_datos_token_id_key;
alter table aceptacion_honorarios drop constraint if exists aceptacion_honorarios_token_id_key;
create index if not exists confirmacion_datos_token_idx on confirmacion_datos (token_id);
create index if not exists aceptacion_honorarios_token_idx on aceptacion_honorarios (token_id);
