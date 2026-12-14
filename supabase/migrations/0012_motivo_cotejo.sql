-- Cuando una persona del equipo rechaza la INE y pide repetirla, el motivo se guarda para mostrárselo al cliente.
-- Migración SOLO ADITIVA.
alter table cotejo_ine add column motivo text;
