-- Imsspira · esquema inicial (panel y solicitudes)
-- Regla: TODAS las tablas con RLS activado y SIN políticas. El acceso es solo
-- desde el servidor (conexión directa / service_role). Nada se expone por la API automática.

create type rol_panel as enum ('admin', 'asesor');
create type estado_solicitud as enum (
  'creada','enviada','abierta','ine_ok','rostro_ok','datos_confirmados',
  'honorarios_aceptados','firmada','revision_manual','error_datos','expirada','cancelada'
);

-- Usuarios del panel (enlazados a Supabase Auth). Se desactivan, no se borran.
create table usuario_panel (
  id uuid primary key references auth.users(id),
  nombre text not null,
  rol rol_panel not null default 'asesor',
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

-- Catálogo de cuentas oficiales de pago (administrado por el admin)
create table cuenta_pago (
  id uuid primary key default gen_random_uuid(),
  banco text not null,
  clabe text not null check (clabe ~ '^\d{18}$'),
  beneficiario text not null,
  activa boolean not null default true,
  creado_en timestamptz not null default now()
);

create sequence folio_seq start 1;

create table solicitud (
  id uuid primary key default gen_random_uuid(),
  folio text not null unique default ('IMS-' || lpad(nextval('folio_seq')::text, 6, '0')),
  -- Datos del cliente (CURP/NSS cifrados a nivel de aplicación; hash para búsquedas)
  nombre text not null,
  telefono text not null check (telefono ~ '^\d{10}$'),
  curp_cifrado bytea not null,
  curp_hmac text not null,
  nss_cifrado bytea not null,
  afore text not null,
  -- Dinero en centavos
  saldo_centavos bigint not null check (saldo_centavos >= 0),
  honorarios_centavos bigint not null check (honorarios_centavos > 0),
  honorarios_motivo_cambio text,
  cuenta_pago_id uuid not null references cuenta_pago(id),
  -- Versión de la configuración legal congelada al generar el enlace
  config_legal_version text not null,
  estado estado_solicitud not null default 'creada',
  -- Trazabilidad
  creado_por uuid not null references usuario_panel(id),
  creado_en timestamptz not null default now(),
  modificado_por uuid not null references usuario_panel(id),
  modificado_en timestamptz not null default now(),
  -- Pagado
  pagado boolean not null default false,
  pagado_marcado_por uuid references usuario_panel(id),
  pagado_en timestamptz,
  notas text,
  check ((pagado and pagado_marcado_por is not null and pagado_en is not null) or not pagado)
);
create index on solicitud (curp_hmac);
create index on solicitud (estado);
create index on solicitud (creado_por);

-- Contraseña de AFORE: cifrada aparte, con llave distinta; nunca en listados
create table secreto_cliente (
  solicitud_id uuid primary key references solicitud(id),
  afore_password_cifrado bytea,
  actualizado_por uuid references usuario_panel(id),
  actualizado_en timestamptz not null default now(),
  eliminar_despues_de timestamptz
);

-- Enlaces: solo se guarda el hash del token
create table token_enlace (
  id uuid primary key default gen_random_uuid(),
  solicitud_id uuid not null references solicitud(id),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  creado_por uuid not null references usuario_panel(id),
  creado_en timestamptz not null default now(),
  expira_en timestamptz not null,
  usado_en timestamptz,
  cancelado_en timestamptz,
  cancelado_por uuid references usuario_panel(id),
  enviado_en timestamptz,
  enviado_por uuid references usuario_panel(id)
);
-- Un solo enlace activo por solicitud
create unique index un_enlace_activo on token_enlace (solicitud_id)
  where usado_en is null and cancelado_en is null;

create table historial_cambios (
  id bigint generated always as identity primary key,
  solicitud_id uuid not null references solicitud(id),
  campo text not null,
  valor_anterior text,
  valor_nuevo text,
  usuario_id uuid references usuario_panel(id),
  creado_en timestamptz not null default now()
);

create table intento_acceso (
  id bigint generated always as identity primary key,
  clave text not null,       -- ip, token_hash o correo
  tipo text not null,
  creado_en timestamptz not null default now()
);
create index on intento_acceso (clave, creado_en);

-- Bitácora de auditoría: solo inserción, con cadena de hashes
create table auditoria (
  id bigint generated always as identity primary key,
  creado_en timestamptz not null default now(),
  usuario_id uuid,
  accion text not null,
  solicitud_id uuid,
  detalle jsonb not null default '{}'::jsonb,
  hash_previo text,
  hash text not null
);

create function auditoria_encadenar() returns trigger language plpgsql as $$
declare previo text;
begin
  perform pg_advisory_xact_lock(7001);
  select hash into previo from auditoria order by id desc limit 1;
  new.hash_previo := previo;
  new.hash := encode(sha256(convert_to(
    coalesce(previo,'') || new.creado_en::text || coalesce(new.usuario_id::text,'') ||
    new.accion || coalesce(new.solicitud_id::text,'') || new.detalle::text, 'UTF8')), 'hex');
  return new;
end $$;
create trigger auditoria_hash before insert on auditoria
  for each row execute function auditoria_encadenar();

create function solo_insercion() returns trigger language plpgsql as $$
begin
  raise exception 'La tabla % es de solo inserción', tg_table_name;
end $$;
create trigger auditoria_inmutable before update or delete on auditoria
  for each row execute function solo_insercion();
create trigger historial_inmutable before update or delete on historial_cambios
  for each row execute function solo_insercion();

-- Un trámite firmado queda bloqueado: solo cambian pagado, notas y modificado_*
create function solicitud_bloqueada() returns trigger language plpgsql as $$
begin
  if old.estado = 'firmada' and (
       new.nombre is distinct from old.nombre or new.telefono is distinct from old.telefono
    or new.curp_cifrado is distinct from old.curp_cifrado or new.nss_cifrado is distinct from old.nss_cifrado
    or new.afore is distinct from old.afore or new.saldo_centavos is distinct from old.saldo_centavos
    or new.honorarios_centavos is distinct from old.honorarios_centavos
    or new.cuenta_pago_id is distinct from old.cuenta_pago_id
    or new.config_legal_version is distinct from old.config_legal_version
    or new.estado is distinct from old.estado) then
    raise exception 'La solicitud % está firmada y no se puede modificar', old.folio;
  end if;
  return new;
end $$;
create trigger solicitud_firmada_bloqueo before update on solicitud
  for each row execute function solicitud_bloqueada();

-- Los honorarios no cambian una vez generado un enlace sin cancelar el trámite
create function honorarios_bloqueados() returns trigger language plpgsql as $$
begin
  if new.honorarios_centavos is distinct from old.honorarios_centavos
     and exists (select 1 from token_enlace where solicitud_id = old.id) then
    raise exception 'Los honorarios están bloqueados: cancela el enlace y crea una solicitud nueva';
  end if;
  return new;
end $$;
create trigger solicitud_honorarios_bloqueo before update on solicitud
  for each row execute function honorarios_bloqueados();

-- RLS: activado en todo, sin políticas = denegar por defecto
alter table usuario_panel enable row level security;
alter table cuenta_pago enable row level security;
alter table solicitud enable row level security;
alter table secreto_cliente enable row level security;
alter table token_enlace enable row level security;
alter table historial_cambios enable row level security;
alter table intento_acceso enable row level security;
alter table auditoria enable row level security;
