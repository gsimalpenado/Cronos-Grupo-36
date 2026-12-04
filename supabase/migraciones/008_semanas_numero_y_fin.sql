-- =====================================================================
-- 008_semanas_numero_y_fin.sql · CRONOS · Nº de semana y fecha de fin
--
-- Decidido por el grupo (opción 1): la clave de Semana sigue siendo
-- fecha de inicio + tipo de planificación + grupo. Se añaden dos
-- atributos normales:
--   · numero_semana: el nº de semana (1, 2, 3…), un número positivo.
--   · fecha_fin: el último día de la semana; no puede ser anterior a
--     la fecha de inicio.
-- Los dos son obligatorios (las reglas de clase piden evitar nulos).
-- La tabla está vacía en Supabase, así que no hay que rellenar nada.
-- =====================================================================

alter table public.semanas
  add column numero_semana  integer not null check (numero_semana > 0),
  add column fecha_fin      date    not null;

alter table public.semanas
  add constraint semana_fin_despues_de_inicio check (fecha_fin >= fecha_inicio);
