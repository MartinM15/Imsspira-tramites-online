-- Lectura anticipada de la INE: el servidor lee el frente en segundo plano en cuanto se sube, para que al pulsar
-- "Continuar" el resultado ya esté listo. Migración SOLO ADITIVA.
-- Guarda el ANÁLISIS (qué tanto coinciden CURP y nombre), nunca el texto leído de la credencial.
create table lectura_ine (
  id uuid primary key default gen_random_uuid(),
  solicitud_id uuid not null references solicitud(id),
  ruta text not null unique,                      -- imagen del frente que se leyó
  estado text not null default 'procesando' check (estado in ('procesando', 'lista', 'error')),
  proveedor text,
  analisis jsonb,                                 -- AnalisisIne: coincidencias, sin texto
  confianza numeric check (confianza is null or confianza between 0 and 1),
  ms_total integer,
  creado_en timestamptz not null default now(),
  terminado_en timestamptz
);
create index on lectura_ine (solicitud_id);
alter table lectura_ine enable row level security;
