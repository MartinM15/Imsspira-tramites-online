-- Defensa en profundidad: la API pública (PostgREST) nunca debe tocar estos datos.
-- RLS sin políticas ya los bloquea; aquí además se quitan los permisos de los roles públicos,
-- de modo que una política creada por error no los exponga. La app entra solo desde el servidor.
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on all tables in schema public from %I', r);
      execute format('revoke all on all sequences in schema public from %I', r);
      execute format('revoke all on all functions in schema public from %I', r);
      -- Objetos futuros creados por este rol tampoco se otorgan a la API pública
      execute format('alter default privileges in schema public revoke all on tables from %I', r);
      execute format('alter default privileges in schema public revoke all on sequences from %I', r);
      execute format('alter default privileges in schema public revoke all on functions from %I', r);
    end if;
  end loop;
end $$;
