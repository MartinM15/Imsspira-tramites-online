-- La cuenta de depósito ya no se elige al crear la solicitud ni aparece en el contrato:
-- el documento dice que se deposita a la cuenta que designe el asesor. La cuenta se registra
-- al CONFIRMAR EL PAGO, eligiendo una del catálogo de cuentas oficiales (cuenta_pago).
alter table solicitud alter column cuenta_pago_id drop not null;

-- Cuenta del catálogo en la que entró el dinero. (Al aplicar esta migración no había pagos registrados.)
alter table pago add column cuenta_pago_id uuid not null references cuenta_pago(id);

-- La cuenta de un pago tampoco se edita: si fue un error, se anula el pago y se registra otro.
create or replace function pago_solo_anulable() returns trigger language plpgsql as $$
begin
  if old.anulado_en is not null then
    raise exception 'El pago ya está anulado y no se puede modificar';
  end if;
  if new.solicitud_id is distinct from old.solicitud_id or new.fecha_pago is distinct from old.fecha_pago
     or new.monto_centavos is distinct from old.monto_centavos or new.registrado_por is distinct from old.registrado_por
     or new.registrado_en is distinct from old.registrado_en or new.cuenta_pago_id is distinct from old.cuenta_pago_id then
    raise exception 'Un pago no se edita: se anula y se registra uno nuevo';
  end if;
  return new;
end $$;
