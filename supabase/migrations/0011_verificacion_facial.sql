-- Selfie con prueba de vida (spec §4, paso 3). Migración SOLO ADITIVA.
--
-- Reto: la app entrega al cliente 2 acciones al azar + un código de 4 dígitos que dice en voz alta; lo que graba
-- queda atado a ese reto (un video hecho antes no puede contener un código nuevo).
create table reto_facial (
  id uuid primary key default gen_random_uuid(),
  solicitud_id uuid not null references solicitud(id),
  token_id uuid not null references token_enlace(id),
  acciones jsonb not null,
  codigo text not null check (codigo ~ '^\d{4}$'),
  creado_en timestamptz not null default now(),
  expira_en timestamptz not null,
  usado_en timestamptz
);
create index on reto_facial (solicitud_id);

-- Verificación facial: selfie + video del reto + comparación automática contra la foto de la INE.
-- La comparación es solo una AYUDA: nadie se aprueba solo. Una persona del panel ve el video y decide.
create table verificacion_facial (
  id uuid primary key default gen_random_uuid(),
  solicitud_id uuid not null references solicitud(id),
  reto_id uuid not null unique references reto_facial(id),
  ruta_foto text not null unique,                 -- bucket privado "selfies"
  foto_bytes integer not null check (foto_bytes > 0),
  ruta_video text not null unique,                -- bucket privado "videos"
  video_bytes integer not null check (video_bytes > 0),
  video_mime text not null check (video_mime in ('video/webm', 'video/mp4', 'video/quicktime')),
  video_duracion_ms integer check (video_duracion_ms between 2000 and 40000),
  -- Comparación automática (YuNet + SFace)
  comparacion text not null default 'procesando'
    check (comparacion in ('procesando', 'lista', 'sin_rostro_selfie', 'sin_rostro_ine', 'sin_lectura', 'error')),
  similitud numeric check (similitud between -1 and 1),
  ms_comparacion integer,
  proveedor text,
  -- Decisión humana
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'rechazada')),
  revisado_por uuid references usuario_panel(id),
  revisado_en timestamptz,
  motivo text,
  creado_en timestamptz not null default now(),
  reemplazada_en timestamptz,
  check ((estado = 'pendiente') = (revisado_por is null)),
  check (estado <> 'rechazada' or length(btrim(coalesce(motivo, ''))) >= 5)
);
-- Una vigente por solicitud; las repetidas o rechazadas se marcan como reemplazadas, no se borran.
create unique index un_rostro_vigente on verificacion_facial (solicitud_id) where reemplazada_en is null;
create index on verificacion_facial (solicitud_id);
create index on verificacion_facial (estado) where reemplazada_en is null;

alter table reto_facial enable row level security;
alter table verificacion_facial enable row level security;
