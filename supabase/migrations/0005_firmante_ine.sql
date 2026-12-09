-- Flujo del firmante, etapa 1: consentimiento e INE.

-- Consentimiento al tratamiento de datos (incluidos los biométricos). Uno por enlace; no se edita.
create table consentimiento (
  id uuid primary key default gen_random_uuid(),
  solicitud_id uuid not null references solicitud(id),
  token_id uuid not null unique references token_enlace(id),
  config_legal_version text not null,
  acepta_datos_sensibles boolean not null check (acepta_datos_sensibles),
  aceptado_en timestamptz not null default now(),
  ip text,
  user_agent text
);
create index on consentimiento (solicitud_id);
create trigger consentimiento_inmutable before update or delete on consentimiento
  for each row execute function solo_insercion();

-- Imágenes de la INE (frente y reverso). Una vigente por lado; las repetidas se marcan como reemplazadas, no se borran.
create table verificacion_ine (
  id uuid primary key default gen_random_uuid(),
  solicitud_id uuid not null references solicitud(id),
  lado text not null check (lado in ('frente', 'reverso')),
  ruta text not null unique,                 -- ruta dentro del bucket privado "ine"
  bytes integer not null check (bytes > 0),
  mime text not null check (mime in ('image/jpeg', 'image/png', 'image/webp')),
  nitidez numeric,                           -- métricas medidas en el dispositivo (para ajustar umbrales)
  brillo numeric,
  creado_en timestamptz not null default now(),
  reemplazada_en timestamptz
);
create unique index un_ine_vigente on verificacion_ine (solicitud_id, lado) where reemplazada_en is null;
create index on verificacion_ine (solicitud_id);

-- Resultado del cotejo (OCR contra los datos que capturó el asesor). Se conserva cada intento.
create table cotejo_ine (
  id uuid primary key default gen_random_uuid(),
  solicitud_id uuid not null references solicitud(id),
  resultado text not null check (resultado in ('aprobado', 'revision_manual', 'rechazado')),
  similitud_nombre numeric,
  curp_coincide boolean,
  proveedor text not null,                   -- 'simulado' en pruebas; nunca debe ser 'simulado' con clientes reales
  creado_en timestamptz not null default now()
);
create index on cotejo_ine (solicitud_id);
create trigger cotejo_inmutable before update or delete on cotejo_ine
  for each row execute function solo_insercion();

alter table consentimiento enable row level security;
alter table verificacion_ine enable row level security;
alter table cotejo_ine enable row level security;
