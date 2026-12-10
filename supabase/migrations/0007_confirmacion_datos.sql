-- Flujo del firmante, paso "Revisión": el firmante confirma los documentos que vio, o reporta un problema.

-- Confirmación: guarda la HUELLA del contenido exacto de los dos documentos (no una copia de los datos,
-- que llevarían CURP y NSS en claro). Uno por enlace; no se edita.
create table confirmacion_datos (
  id uuid primary key default gen_random_uuid(),
  solicitud_id uuid not null references solicitud(id),
  token_id uuid not null unique references token_enlace(id),
  documentos_hash text not null check (documentos_hash ~ '^[0-9a-f]{64}$'),
  config_legal_version text not null,
  confirmado_en timestamptz not null default now(),
  ip text,
  user_agent text
);
create index on confirmacion_datos (solicitud_id);
create trigger confirmacion_inmutable before update or delete on confirmacion_datos
  for each row execute function solo_insercion();

-- "Algo está mal": mensaje libre del firmante para el asesor. Puede traer datos personales, por eso va aparte de la bitácora.
create table observacion_firmante (
  id uuid primary key default gen_random_uuid(),
  solicitud_id uuid not null references solicitud(id),
  token_id uuid not null references token_enlace(id),
  mensaje text not null check (length(btrim(mensaje)) between 5 and 1000),
  creado_en timestamptz not null default now(),
  ip text
);
create index on observacion_firmante (solicitud_id, creado_en);
create trigger observacion_inmutable before update or delete on observacion_firmante
  for each row execute function solo_insercion();

alter table confirmacion_datos enable row level security;
alter table observacion_firmante enable row level security;
