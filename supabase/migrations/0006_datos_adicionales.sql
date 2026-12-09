-- Flujo del firmante, paso "Datos adicionales": domicilio para notificaciones, beneficiario y dos referencias.
-- Los captura el firmante tras verificar su identidad. Se pueden corregir hasta que el trámite se firma.
create table datos_adicionales (
  solicitud_id uuid primary key references solicitud(id),
  calle text not null,
  num_exterior text not null,
  num_interior text,
  colonia text not null,
  codigo_postal text not null check (codigo_postal ~ '^\d{5}$'),
  municipio text not null,
  entidad text not null,
  beneficiario_nombre text not null,
  beneficiario_parentesco text not null,
  beneficiario_telefono text check (beneficiario_telefono is null or beneficiario_telefono ~ '^\d{10}$'),
  ref1_nombre text not null,
  ref1_direccion text not null,
  ref1_telefono text not null check (ref1_telefono ~ '^\d{10}$'),
  ref2_nombre text not null,
  ref2_direccion text not null,
  ref2_telefono text not null check (ref2_telefono ~ '^\d{10}$'),
  capturado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (ref1_telefono <> ref2_telefono)
);

-- Un trámite firmado no admite cambios en estos datos (igual que la solicitud).
create function datos_adicionales_bloqueo() returns trigger language plpgsql as $$
begin
  if exists (select 1 from solicitud where id = old.solicitud_id and estado = 'firmada') then
    raise exception 'El trámite está firmado: los datos adicionales no se pueden modificar';
  end if;
  return new;
end $$;
create trigger datos_adicionales_firmada before update on datos_adicionales
  for each row execute function datos_adicionales_bloqueo();

alter table datos_adicionales enable row level security;
