-- Cierre del flujo del firmante: aceptación de honorarios (casilla + video), firma única y documentos firmados.
-- Migración SOLO ADITIVA: no modifica ni elimina nada existente.

-- Aceptación de honorarios. Evidencia: monto, huella del texto exacto que vio, frase del video, el video y su huella.
create table aceptacion_honorarios (
  id uuid primary key default gen_random_uuid(),
  solicitud_id uuid not null references solicitud(id),
  token_id uuid not null unique references token_enlace(id),
  monto_centavos bigint not null check (monto_centavos > 0),
  texto_hash text not null check (texto_hash ~ '^[0-9a-f]{64}$'),
  frase_video text not null,
  ruta_video text not null unique,             -- bucket privado "videos"
  video_bytes integer not null check (video_bytes > 0),
  video_mime text not null check (video_mime in ('video/webm', 'video/mp4', 'video/quicktime')),
  video_sha256 text not null check (video_sha256 ~ '^[0-9a-f]{64}$'),
  video_duracion_ms integer check (video_duracion_ms between 1000 and 60000),
  config_legal_version text not null,
  aceptado_en timestamptz not null default now(),
  ip text,
  user_agent text
);
create index on aceptacion_honorarios (solicitud_id);
create trigger aceptacion_inmutable before update or delete on aceptacion_honorarios
  for each row execute function solo_insercion();

-- Firma única (nombre escrito + trazo), aplicada a ambos documentos. Una por solicitud.
create table firma (
  id uuid primary key default gen_random_uuid(),
  solicitud_id uuid not null unique references solicitud(id),
  token_id uuid not null unique references token_enlace(id),
  nombre_escrito text not null check (length(btrim(nombre_escrito)) between 5 and 120),
  trazo jsonb not null,                        -- líneas de puntos normalizados 0–1
  codigo_verificacion text not null unique check (codigo_verificacion ~ '^[2-9A-HJ-NP-Z]{10}$'),
  documentos_hash text not null check (documentos_hash ~ '^[0-9a-f]{64}$'),  -- huella de lo que confirmó antes de firmar
  config_legal_version text not null,
  firmado_en timestamptz not null default now(),
  ip text,
  user_agent text
);
create trigger firma_inmutable before update or delete on firma
  for each row execute function solo_insercion();

-- PDF finales guardados en el bucket privado "documentos", con su huella SHA-256.
create table documento_firmado (
  id uuid primary key default gen_random_uuid(),
  solicitud_id uuid not null references solicitud(id),
  tipo text not null check (tipo in ('prestacion', 'compromiso', 'constancia')),
  ruta text not null unique,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  bytes integer not null check (bytes > 0),
  creado_en timestamptz not null default now(),
  unique (solicitud_id, tipo)
);
create trigger documento_firmado_inmutable before update or delete on documento_firmado
  for each row execute function solo_insercion();

alter table aceptacion_honorarios enable row level security;
alter table firma enable row level security;
alter table documento_firmado enable row level security;
