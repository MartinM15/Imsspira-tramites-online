-- Pagos de honorarios. Reemplaza el simple interruptor: cada pago confirmado es un registro
-- (fecha, monto, quién lo registró). No se borra ni se edita: se ANULA, con motivo y responsable.
-- solicitud.pagado se mantiene como resumen; la aplicación lo actualiza en la misma transacción.
create table pago (
  id uuid primary key default gen_random_uuid(),
  solicitud_id uuid not null references solicitud(id),
  fecha_pago date not null,
  monto_centavos bigint not null check (monto_centavos > 0),
  registrado_por uuid not null references usuario_panel(id),
  registrado_en timestamptz not null default now(),
  anulado_en timestamptz,
  anulado_por uuid references usuario_panel(id),
  motivo_anulacion text,
  check (
    (anulado_en is null and anulado_por is null and motivo_anulacion is null)
    or (anulado_en is not null and anulado_por is not null and length(btrim(coalesce(motivo_anulacion, ''))) >= 5)
  )
);
-- Un solo pago vigente por solicitud (por ahora el pago es todo o nada)
create unique index un_pago_vigente on pago (solicitud_id) where anulado_en is null;
create index on pago (solicitud_id);

create function pago_solo_anulable() returns trigger language plpgsql as $$
begin
  if old.anulado_en is not null then
    raise exception 'El pago ya está anulado y no se puede modificar';
  end if;
  if new.solicitud_id is distinct from old.solicitud_id or new.fecha_pago is distinct from old.fecha_pago
     or new.monto_centavos is distinct from old.monto_centavos or new.registrado_por is distinct from old.registrado_por
     or new.registrado_en is distinct from old.registrado_en then
    raise exception 'Un pago no se edita: se anula y se registra uno nuevo';
  end if;
  return new;
end $$;
create trigger pago_inmutable before update on pago for each row execute function pago_solo_anulable();
create trigger pago_sin_borrado before delete on pago for each row execute function solo_insercion();

alter table pago enable row level security;
