-- TOÑOPOLY · fichas de la sala de espera
-- Distingue la ficha que el jugador ELIGIÓ de la que se le ASIGNÓ sola al entrar. Así, quien quiere una pieza que
-- otro jugador solo tiene "por defecto" puede quedársela (el otro recibe una libre). Es idempotente.
-- Si no la ejecutas, todo sigue funcionando: las fichas se tratan como elegidas y solo se pueden tomar las libres.
alter table public.room_players add column if not exists token_set boolean not null default false;
