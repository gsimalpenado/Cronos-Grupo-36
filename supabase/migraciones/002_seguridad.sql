-- =====================================================================
-- 002_seguridad.sql · CRONOS · Seguridad a nivel de fila (RLS)
--
-- Qué hace:
--   1. Activa RLS en TODAS las tablas. Con RLS activado y sin políticas,
--      nadie puede leer ni escribir nada a través de la API de Supabase.
--   2. Crea UNA política por tabla que deja leer, crear, modificar y borrar
--      filas solo a usuarios que han iniciado sesión (rol "authenticated").
--
-- Qué NO permite:
--   * Quien visita la página sin iniciar sesión (rol "anon", el que usa la
--     clave pública) no ve ni toca nada.
--
-- Es un punto de partida pensado para que solo los entrenadores del club
-- tengan cuenta. Cuando los atletas tengan cuenta propia habrá que
-- afinarlo (por ejemplo, que cada atleta vea solo sus tests) en una
-- migración nueva.
--
-- "for all" = select + insert + update + delete.
-- "using (true)"      → qué filas existentes puede ver/modificar/borrar: todas.
-- "with check (true)" → qué filas nuevas o modificadas puede guardar: todas.
-- =====================================================================

alter table entrenadores enable row level security;
create policy "usuarios con sesion gestionan entrenadores" on entrenadores
  for all to authenticated using (true) with check (true);

alter table grupos_entrenamiento enable row level security;
create policy "usuarios con sesion gestionan grupos_entrenamiento" on grupos_entrenamiento
  for all to authenticated using (true) with check (true);

alter table atletas enable row level security;
create policy "usuarios con sesion gestionan atletas" on atletas
  for all to authenticated using (true) with check (true);

alter table semanas enable row level security;
create policy "usuarios con sesion gestionan semanas" on semanas
  for all to authenticated using (true) with check (true);

alter table atletas_semanas enable row level security;
create policy "usuarios con sesion gestionan atletas_semanas" on atletas_semanas
  for all to authenticated using (true) with check (true);

alter table sesiones enable row level security;
create policy "usuarios con sesion gestionan sesiones" on sesiones
  for all to authenticated using (true) with check (true);

alter table ejercicios enable row level security;
create policy "usuarios con sesion gestionan ejercicios" on ejercicios
  for all to authenticated using (true) with check (true);

alter table circuitos enable row level security;
create policy "usuarios con sesion gestionan circuitos" on circuitos
  for all to authenticated using (true) with check (true);

alter table sesiones_circuitos enable row level security;
create policy "usuarios con sesion gestionan sesiones_circuitos" on sesiones_circuitos
  for all to authenticated using (true) with check (true);

alter table tareas enable row level security;
create policy "usuarios con sesion gestionan tareas" on tareas
  for all to authenticated using (true) with check (true);

alter table circuitos_tareas enable row level security;
create policy "usuarios con sesion gestionan circuitos_tareas" on circuitos_tareas
  for all to authenticated using (true) with check (true);

alter table descansos_entre_repes enable row level security;
create policy "usuarios con sesion gestionan descansos_entre_repes" on descansos_entre_repes
  for all to authenticated using (true) with check (true);

alter table parametros_espaciales enable row level security;
create policy "usuarios con sesion gestionan parametros_espaciales" on parametros_espaciales
  for all to authenticated using (true) with check (true);

alter table parametros_temporales enable row level security;
create policy "usuarios con sesion gestionan parametros_temporales" on parametros_temporales
  for all to authenticated using (true) with check (true);

alter table parametros_intensidad_vam enable row level security;
create policy "usuarios con sesion gestionan parametros_intensidad_vam" on parametros_intensidad_vam
  for all to authenticated using (true) with check (true);

alter table parametros_intensidad_1rm enable row level security;
create policy "usuarios con sesion gestionan parametros_intensidad_1rm" on parametros_intensidad_1rm
  for all to authenticated using (true) with check (true);

alter table tests_vam enable row level security;
create policy "usuarios con sesion gestionan tests_vam" on tests_vam
  for all to authenticated using (true) with check (true);

alter table metricas_vam enable row level security;
create policy "usuarios con sesion gestionan metricas_vam" on metricas_vam
  for all to authenticated using (true) with check (true);

alter table tests_1rm enable row level security;
create policy "usuarios con sesion gestionan tests_1rm" on tests_1rm
  for all to authenticated using (true) with check (true);

alter table competiciones enable row level security;
create policy "usuarios con sesion gestionan competiciones" on competiciones
  for all to authenticated using (true) with check (true);

alter table atletas_competiciones enable row level security;
create policy "usuarios con sesion gestionan atletas_competiciones" on atletas_competiciones
  for all to authenticated using (true) with check (true);

alter table pruebas enable row level security;
create policy "usuarios con sesion gestionan pruebas" on pruebas
  for all to authenticated using (true) with check (true);

alter table pruebas_competicion enable row level security;
create policy "usuarios con sesion gestionan pruebas_competicion" on pruebas_competicion
  for all to authenticated using (true) with check (true);

alter table inscripciones_pruebas enable row level security;
create policy "usuarios con sesion gestionan inscripciones_pruebas" on inscripciones_pruebas
  for all to authenticated using (true) with check (true);

alter table clasificaciones_equipos enable row level security;
create policy "usuarios con sesion gestionan clasificaciones_equipos" on clasificaciones_equipos
  for all to authenticated using (true) with check (true);

alter table puntuaciones_equipo enable row level security;
create policy "usuarios con sesion gestionan puntuaciones_equipo" on puntuaciones_equipo
  for all to authenticated using (true) with check (true);
