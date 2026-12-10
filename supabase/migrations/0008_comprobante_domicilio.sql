-- Datos adicionales, ajuste (10-dic-2026):
--  * Se deja de recabar el teléfono del beneficiario y la dirección de las referencias (minimización de datos).
--  * Se agrega la foto del comprobante de domicilio del firmante.
alter table datos_adicionales
  drop column beneficiario_telefono,
  drop column ref1_direccion,
  drop column ref2_direccion;

-- Foto del comprobante de domicilio. Una vigente por solicitud; las repetidas se marcan como reemplazadas, no se borran.
create table comprobante_domicilio (
  id uuid primary key default gen_random_uuid(),
  solicitud_id uuid not null references solicitud(id),
  ruta text not null unique,                 -- ruta dentro del bucket privado "comprobantes"
  bytes integer not null check (bytes > 0),
  mime text not null check (mime in ('image/jpeg', 'image/png', 'image/webp')),
  nitidez numeric,
  brillo numeric,
  creado_en timestamptz not null default now(),
  reemplazada_en timestamptz
);
create unique index un_comprobante_vigente on comprobante_domicilio (solicitud_id) where reemplazada_en is null;
create index on comprobante_domicilio (solicitud_id);

alter table comprobante_domicilio enable row level security;
