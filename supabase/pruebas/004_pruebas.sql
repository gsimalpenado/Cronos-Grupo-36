-- =====================================================================
-- Pruebas de 004_seguridad_por_rol.sql
--
-- Actualizadas con la 005: catálogos propios de cada entrenador y
-- solicitud del atleta dirigida a su entrenador.
--
-- Cómo repetirlas en Supabase (no deja nada guardado):
--   SQL Editor → pegar este archivo entero → Run.
--   Cada prueba que pasa escribe "OK …" en los mensajes; si una falla,
--   se para con un error que dice cuál. Al final, rollback.
--
-- Escenario:
--   admin           → rol admin
--   ent_a / ent_b   → entrenadores de "PRUEBA Grupo A" y "PRUEBA Grupo B"
--   atl_a1, atl_a2  → atletas del grupo A
--   atl_b1          → atleta del grupo B
--   sin_rol         → se registró sin código (solicitud pendiente)
--   menor           → atleta del grupo A, menor de 14, sin consentimiento
-- =====================================================================
begin;

-- ---------- Preparación ----------
create temporary table u (alias text primary key, id uuid default gen_random_uuid(), dni text);
insert into u (alias, dni) values
  ('admin','90000001R'), ('ent_a','90000002W'), ('ent_b','90000003A'),
  ('atl_a1','90000004G'), ('atl_a2','90000005M'), ('atl_b1','90000006Y'),
  ('sin_rol','90000007F'), ('menor','90000008P');
grant select on u to authenticated, anon;

insert into codigos_invitacion (codigo, rol, usos_maximos) values ('PRUEBA4ENT', 'entrenador', 2);

-- Simula signUp() de cada persona
create function pg_temp.registrar(p_alias text, p_rol text, p_codigo text, p_nacimiento date default '2000-01-01')
returns void language sql as $$
  insert into auth.users (id, email, raw_user_meta_data)
  select id, alias || '@prueba4.cronos', jsonb_build_object(
    'origen','registro_cronos','rol',p_rol,'codigo',p_codigo,'dni',dni,
    'nombre_apellidos','Prueba ' || alias,'fecha_nacimiento',p_nacimiento,
    'email_tutor','tutor@prueba4.cronos','email_entrenador','ent_a@prueba4.cronos',
    'acepta_terminos',true,'version_textos','v1')
  from u where alias = p_alias;
$$;

select pg_temp.registrar('admin', 'entrenador', 'PRUEBA4ENT');
insert into roles_usuario (id_usuario, rol) select id, 'admin' from u where alias = 'admin';
delete from roles_usuario where rol = 'entrenador' and id_usuario = (select id from u where alias = 'admin');
delete from entrenadores where dni_entrenador = '90000001R';  -- el admin no es entrenador
select pg_temp.registrar('ent_a', 'entrenador', 'PRUEBA4ENT');
-- ent_b se registra con un código creado después (los dos usos ya se gastaron)
insert into codigos_invitacion (codigo, rol) values ('PRUEBA4EN2', 'entrenador');
select pg_temp.registrar('ent_b', 'entrenador', 'PRUEBA4EN2');

insert into grupos_entrenamiento (nombre_grupo, dni_entrenador) values
  ('PRUEBA Grupo A', '90000002W'), ('PRUEBA Grupo B', '90000003A');
insert into codigos_invitacion (codigo, rol, nombre_grupo, usos_maximos) values
  ('PRUEBA4ATA', 'atleta', 'PRUEBA Grupo A', 5), ('PRUEBA4ATB', 'atleta', 'PRUEBA Grupo B', 5);

select pg_temp.registrar('atl_a1', 'atleta', 'PRUEBA4ATA');
select pg_temp.registrar('atl_a2', 'atleta', 'PRUEBA4ATA');
select pg_temp.registrar('atl_b1', 'atleta', 'PRUEBA4ATB');
select pg_temp.registrar('sin_rol', 'atleta', null);
select pg_temp.registrar('menor', 'atleta', 'PRUEBA4ATA', (current_date - interval '12 years')::date);

-- Datos de cada grupo (como administrador de la base de datos)
insert into semanas values ('2026-12-07', 'normal', 'PRUEBA Grupo A', 40, 1, date '2026-12-07' + 6), ('2026-12-07', 'normal', 'PRUEBA Grupo B', 30, 1, date '2026-12-07' + 6);
insert into sesiones (id_sesion, nombre_sesion, fecha_inicio, tipo_planificacion, nombre_grupo) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Rodaje A', '2026-12-07', 'normal', 'PRUEBA Grupo A'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'Series B', '2026-12-07', 'normal', 'PRUEBA Grupo B');
insert into ejercicios (id_ejercicio, dni_entrenador, nombre_ejercicio) values
  ('eeeeeeee-0000-0000-0000-00000000000a', '90000002W', 'PRUEBA carrera'),
  ('eeeeeeee-0000-0000-0000-00000000000b', '90000003A', 'PRUEBA carrera');
insert into tareas (id_tarea, nombre_tarea, id_sesion, orden) values
  ('aaaaaaaa-0000-0000-0000-0000000000a1', 'Calentamiento', 'aaaaaaaa-0000-0000-0000-000000000001', 1),
  ('bbbbbbbb-0000-0000-0000-0000000000b1', 'Calentamiento', 'bbbbbbbb-0000-0000-0000-000000000001', 1);
insert into tareas_ejercicios (id_tarea, id_ejercicio, orden) values
  ('aaaaaaaa-0000-0000-0000-0000000000a1', 'eeeeeeee-0000-0000-0000-00000000000a', 1),
  ('bbbbbbbb-0000-0000-0000-0000000000b1', 'eeeeeeee-0000-0000-0000-00000000000b', 1);
insert into tests_vam (dni_atleta, velocidad_ultimo_nivel) values ('90000004G', 17), ('90000005M', 16), ('90000006Y', 18);
insert into competiciones (dni_entrenador, nombre_competicion, temporada) values ('90000002W', 'PRUEBA Cross', '2026');

-- Actuar como alguien: set role + quién es (igual que hace la página)
create function pg_temp.como(p_alias text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', (select id from u where alias = p_alias), 'role', 'authenticated')::text, true);
$$;


-- ---------- 1. ATLETA del grupo A ----------
select pg_temp.como('atl_a1');
set local role authenticated;
do $$ begin
  assert (select count(*) from atletas where dni_atleta like '9000000%') = 1, 've fichas de otros atletas';
  assert (select count(*) from grupos_entrenamiento where nombre_grupo like 'PRUEBA%') = 1, 've grupos ajenos';
  assert (select count(*) from semanas where nombre_grupo like 'PRUEBA%') = 1, 've semanas de otro grupo';
  assert (select count(*) from sesiones where nombre_grupo like 'PRUEBA%') = 1, 've sesiones de otro grupo';
  assert (select count(*) from tareas where nombre_tarea = 'Calentamiento') = 1, 've tareas de otro grupo';
  assert (select count(*) from tests_vam where dni_atleta like '9000000%') = 1, 've tests de compañeros';
  assert (select count(*) from entrenadores where dni_entrenador like '9000000%') = 2, 'no ve a los entrenadores';
  assert (select count(*) from competiciones where nombre_competicion like 'PRUEBA%') = 1, 'no ve competiciones';
  assert (select count(*) from ejercicios where nombre_ejercicio like 'PRUEBA%') = 1, 'no ve ejercicios';
  begin
    insert into semanas values ('2026-12-14', 'normal', 'PRUEBA Grupo A', 10, 1, date '2026-12-14' + 6);
    raise exception 'el atleta creó una semana';
  exception when insufficient_privilege then null; end;
  begin
    insert into tests_vam (dni_atleta, velocidad_ultimo_nivel) values ('90000004G', 25);
    raise exception 'el atleta se puso un test';
  exception when insufficient_privilege then null; end;
  update atletas set nombre_grupo = 'PRUEBA Grupo B';          -- no debe cambiar nada
  update ejercicios set video_demostracion = 'hackeado';        -- no debe cambiar nada
  delete from competiciones;                                    -- no debe borrar nada
  raise notice 'OK 1: el ATLETA ve su ficha, sus tests, la planificación de SU grupo y los catálogos; no modifica nada';
end $$;
reset role;
do $$ begin
  assert (select nombre_grupo from atletas where dni_atleta = '90000004G') = 'PRUEBA Grupo A', 'el atleta se cambió de grupo';
  assert (select count(*) from ejercicios where nombre_ejercicio = 'PRUEBA carrera' and video_demostracion is not null) = 0, 'el atleta modificó un ejercicio';
  assert exists (select 1 from competiciones where nombre_competicion = 'PRUEBA Cross'), 'el atleta borró una competición';
  raise notice 'OK 1b: comprobado desde fuera: los intentos del atleta no cambiaron nada';
end $$;


-- ---------- 2. ENTRENADORA del grupo A ----------
select pg_temp.como('ent_a');
set local role authenticated;
do $$ begin
  assert (select count(*) from atletas where dni_atleta like '9000000%') = 3, 'debería ver 3 atletas (a1, a2 y la menor)';
  assert (select count(*) from grupos_entrenamiento where nombre_grupo like 'PRUEBA%') = 1, 've el grupo B';
  assert (select count(*) from tests_vam where dni_atleta like '9000000%') = 2, 'debería ver los tests de a1 y a2';
  assert (select count(*) from sesiones where nombre_grupo like 'PRUEBA%') = 1, 've sesiones del grupo B';

  insert into semanas values ('2026-12-14', 'normal', 'PRUEBA Grupo A', 45, 1, date '2026-12-14' + 6);
  insert into sesiones (nombre_sesion, fecha_inicio, tipo_planificacion, nombre_grupo)
    values ('Series A', '2026-12-14', 'normal', 'PRUEBA Grupo A');
  insert into tareas (nombre_tarea, id_sesion, orden)
    values ('Vuelta a la calma', 'aaaaaaaa-0000-0000-0000-000000000001', 2);
  insert into tests_vam (dni_atleta, velocidad_ultimo_nivel) values ('90000005M', 16.5);
  insert into ejercicios (dni_entrenador, nombre_ejercicio) values ('90000002W', 'PRUEBA sentadilla');
  insert into grupos_entrenamiento (nombre_grupo, dni_entrenador) values ('PRUEBA Grupo A2', '90000002W');

  begin
    insert into semanas values ('2026-12-14', 'normal', 'PRUEBA Grupo B', 99, 1, date '2026-12-14' + 6);
    raise exception 'creó una semana en el grupo B';
  exception when insufficient_privilege then null; end;
  begin
    insert into tareas (nombre_tarea, id_sesion, orden)
      values ('Intrusa', 'bbbbbbbb-0000-0000-0000-000000000001', 2);
    raise exception 'creó una tarea en una sesión del grupo B';
  exception when insufficient_privilege then null; end;
  begin
    insert into tests_vam (dni_atleta, velocidad_ultimo_nivel) values ('90000006Y', 20);
    raise exception 'puso un test a un atleta del grupo B';
  exception when insufficient_privilege then null; end;
  begin
    insert into grupos_entrenamiento (nombre_grupo, dni_entrenador) values ('PRUEBA Robado', '90000003A');
    raise exception 'creó un grupo a nombre de otro entrenador';
  exception when insufficient_privilege then null; end;
  begin
    update atletas set nombre_grupo = 'PRUEBA Grupo B' where dni_atleta = '90000004G';
    raise exception 'pasó un atleta suyo al grupo B';
  exception when insufficient_privilege then null; end;
  update sesiones set nombre_sesion = 'Cambiada' where nombre_grupo = 'PRUEBA Grupo B';  -- no debe cambiar nada
  raise notice 'OK 2: la ENTRENADORA gestiona SU grupo (semanas, sesiones, tareas, tests, grupos nuevos) y nada del grupo B';
end $$;
reset role;
do $$ begin
  assert (select nombre_sesion from sesiones where id_sesion = 'bbbbbbbb-0000-0000-0000-000000000001') = 'Series B', 'cambió una sesión del grupo B';
  raise notice 'OK 2b: comprobado desde fuera: la sesión del grupo B sigue igual';
end $$;


-- ---------- 3. ENTRENADOR del grupo B ----------
select pg_temp.como('ent_b');
set local role authenticated;
do $$ begin
  assert (select count(*) from atletas where dni_atleta like '9000000%') = 1, 'debería ver solo a b1';
  assert (select count(*) from semanas where nombre_grupo like 'PRUEBA%') = 1, 've semanas del grupo A';
  assert (select count(*) from ejercicios where nombre_ejercicio like 'PRUEBA%') = 1, 'debería ver solo SU ejercicio (catálogos propios)';
  raise notice 'OK 3: el ENTRENADOR del grupo B solo ve su grupo y sus propios catálogos';
end $$;
reset role;


-- ---------- 4. ADMIN ----------
select pg_temp.como('admin');
set local role authenticated;
do $$ begin
  assert (select count(*) from atletas where dni_atleta like '9000000%') = 4, 'el admin no ve todos los atletas';
  assert (select count(*) from grupos_entrenamiento where nombre_grupo like 'PRUEBA%') = 3, 'el admin no ve todos los grupos';
  insert into semanas values ('2026-12-21', 'normal', 'PRUEBA Grupo B', 20, 1, date '2026-12-21' + 6);
  update atletas set categoria_deportiva = 'sub18' where dni_atleta = '90000006Y';
  raise notice 'OK 4: el ADMIN ve y gestiona todos los grupos';
end $$;
reset role;


-- ---------- 5. CUENTA SIN ROL, MENOR SIN CONSENTIMIENTO y SIN SESIÓN ----------
do $$
declare
  quien text;
begin
  foreach quien in array array['sin_rol', 'menor'] loop
    perform pg_temp.como(quien);
    set local role authenticated;
    if (select count(*) from atletas) + (select count(*) from grupos_entrenamiento)
       + (select count(*) from semanas) + (select count(*) from ejercicios)
       + (select count(*) from competiciones) + (select count(*) from entrenadores) > 0 then
      raise exception '% ve datos', quien;
    end if;
    reset role;
  end loop;

  set local role anon;
  if (select count(*) from atletas) + (select count(*) from ejercicios)
     + (select count(*) from competiciones) > 0 then
    raise exception 'sin sesión se ven datos';
  end if;
  reset role;
  raise notice 'OK 5: SIN ROL, MENOR pendiente y SIN SESIÓN no ven nada (ni siquiera los catálogos)';
end $$;

rollback;
