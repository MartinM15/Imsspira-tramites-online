-- Marca para trámites de PRUEBA: se ocultan de la operación diaria (lista, bandejas y contadores) sin borrar nada.
-- La bitácora y la evidencia son de solo inserción por diseño, así que los datos de prueba se archivan, no se eliminan.
-- Migración SOLO ADITIVA.
alter table solicitud add column es_prueba boolean not null default false;
create index on solicitud (es_prueba) where es_prueba;
