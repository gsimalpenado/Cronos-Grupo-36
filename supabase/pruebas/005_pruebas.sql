-- =====================================================================
-- Pruebas de 005_entrenadores_sin_club.sql (estado actual de la app)
--
-- Cómo repetirlas en Supabase (no deja nada guardado):
--   SQL Editor → pegar este archivo entero → Run.
--   Cada prueba que pasa escribe "OK …"; si una falla, se para con un
--   error que dice cuál. Al final, rollback.
--
-- Escenario:
--   ent_a, ent_b  → entrenadores que se registran SOLOS (sin código)
--   atl_a1        → atleta que entra con el código del grupo de ent_a
--   atl_sol       → atleta SIN código que manda solicitud a ent_a (por su correo)
--   admin         → rol admin
-- =====================================================================
begin;

create temporary table u (alias text primary key, id uuid default gen_random_uuid(), dni text, email text);
insert into u (alias, dni) values
  ('ent_a','91000001A'), ('ent_b','91000002G'), ('atl_a1','91000003M'),
  ('atl_sol','91000004Y'), ('atl_mal','91000005F'), ('admin','91000006P');
update u set email = alias || '@prueba5.cronos';
grant select on u to authenticated, anon;

create function pg_temp.registrar(p_alias text, p_datos jsonb) returns void language sql as $$
  insert into auth.users (id, email, raw_user_meta_data)
  select id, email, jsonb_build_object('origen','registro_cronos','dni',dni,'nombre_apellidos','Prueba ' || alias,
         'fecha_nacimiento','1995-01-01','acepta_terminos',true,'version_textos','v1') || p_datos
  from u where alias = p_alias;
$$;
create function pg_temp.como(p_alias text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', (select id from u where alias = p_alias), 'role', 'authenticated')::text, true);
$$;


-- ---------- 1. Entrenadores: registro libre ----------
select pg_temp.registrar('ent_a', '{"rol":"entrenador"}');
select pg_temp.registrar('ent_b', '{"rol":"entrenador"}');
do $$ begin
  assert (select count(*) from roles_usuario r join u on u.id = r.id_usuario
          where u.alias in ('ent_a','ent_b') and r.rol = 'entrenador') = 2, 'los entrenadores no tienen rol';
  assert (select count(*) from entrenadores where dni_entrenador in ('91000001A','91000002G')) = 2, 'sin ficha de entrenador';
  assert not exists (select 1 from solicitudes_alta s join u on u.id = s.id_usuario where u.alias in ('ent_a','ent_b')),
    'se creó una solicitud para un entrenador';
  raise notice 'OK 1: un entrenador se registra SOLO, sin código ni aprobación';
end $$;

-- ent_a crea su grupo y un código para sus atletas
select pg_temp.como('ent_a');
set local role authenticated;
insert into grupos_entrenamiento (nombre_grupo, dni_entrenador) values ('PRUEBA5 Grupo A', '91000001A');
insert into codigos_invitacion (codigo, rol, nombre_grupo, creado_por)
  values ('PRUEBA5ATA', 'atleta', 'PRUEBA5 Grupo A', (select auth.uid()));
reset role;
select pg_temp.como('ent_b');
set local role authenticated;
insert into grupos_entrenamiento (nombre_grupo, dni_entrenador) values ('PRUEBA5 Grupo B', '91000002G');
reset role;
do $$ begin raise notice 'OK 2: cada entrenador crea su grupo; ent_a crea un código para el suyo'; end $$;


-- ---------- 3. Atletas: con código, o solicitud a su entrenador ----------
select pg_temp.registrar('atl_a1', '{"rol":"atleta","codigo":"prueba5ata"}');
select pg_temp.registrar('atl_sol', '{"rol":"atleta","email_entrenador":"ENT_A@prueba5.cronos","mensaje":"Entreno contigo los martes"}');
do $$ begin
  assert (select nombre_grupo from atletas where dni_atleta = '91000003M') = 'PRUEBA5 Grupo A', 'el atleta con código no está en su grupo';
  assert (select dni_entrenador from solicitudes_alta s join u on u.id = s.id_usuario where u.alias = 'atl_sol') = '91000001A',
    'la solicitud no va dirigida a ent_a';
  assert not exists (select 1 from roles_usuario r join u on u.id = r.id_usuario where u.alias = 'atl_sol'),
    'el atleta sin código tiene rol antes de ser aprobado';
  raise notice 'OK 3: atleta con código → en su grupo; atleta sin código → solicitud a SU entrenador (por correo), sin rol';
end $$;

do $$ begin
  begin
    perform pg_temp.registrar('atl_mal', '{"rol":"atleta","email_entrenador":"nadie@prueba5.cronos"}');
    raise exception 'se registró con un entrenador que no existe';
  exception when others then
    if sqlerrm not like '%CRONOS_ENTRENADOR_NO_ENCONTRADO%' then raise; end if;
  end;
  begin
    perform pg_temp.registrar('atl_mal', '{"rol":"atleta"}');
    raise exception 'se registró sin código ni entrenador';
  exception when others then
    if sqlerrm not like '%CRONOS_ENTRENADOR_NO_ENCONTRADO%' then raise; end if;
  end;
  raise notice 'OK 4: atleta sin código y con un correo que no es de un entrenador → no se crea la cuenta';
end $$;

set local role anon;
do $$ begin
  assert existe_entrenador('ent_a@prueba5.cronos'), 'no reconoce al entrenador';
  assert not existe_entrenador('atl_a1@prueba5.cronos'), 'un atleta pasa por entrenador';
  raise notice 'OK 5: sin sesión, la pantalla de registro puede comprobar si un correo es de un entrenador (sí/no)';
end $$;
reset role;


-- ---------- 6. Solo SU entrenador aprueba la solicitud ----------
select pg_temp.como('ent_b');
set local role authenticated;
do $$ declare v bigint; begin
  select id_solicitud into v from solicitudes_alta;
  assert v is null, 'ent_b ve la solicitud dirigida a ent_a';
  assert (select count(*) from perfiles where dni = '91000004Y') = 0, 'ent_b ve el perfil del solicitante';
end $$;
do $$ begin
  begin
    perform aprobar_solicitud((select id_solicitud from public.solicitudes_alta limit 1), 'PRUEBA5 Grupo B');
  exception when others then null; end;
end $$;
reset role;
do $$ begin
  assert (select estado from solicitudes_alta s join u on u.id = s.id_usuario where u.alias = 'atl_sol') = 'pendiente',
    'otro entrenador aprobó la solicitud';
end $$;

select pg_temp.como('ent_a');
set local role authenticated;
do $$ declare v bigint; begin
  select id_solicitud into v from solicitudes_alta where estado = 'pendiente';
  assert v is not null, 'ent_a no ve su solicitud';
  assert (select nombre_apellidos from perfiles where dni = '91000004Y') = 'Prueba atl_sol', 'ent_a no ve quién le pide entrar';
  begin
    perform aprobar_solicitud(v, 'PRUEBA5 Grupo B');
    raise exception 'ent_a metió al atleta en un grupo ajeno';
  exception when others then
    if sqlerrm not like '%CRONOS_SIN_PERMISO%' then raise; end if;
  end;
  perform aprobar_solicitud(v, 'PRUEBA5 Grupo A');
  assert (select nombre_grupo from atletas where dni_atleta = '91000004Y') = 'PRUEBA5 Grupo A', 'no quedó en su grupo';
  raise notice 'OK 6: SOLO el entrenador al que va dirigida ve y aprueba la solicitud, y solo hacia un grupo suyo (sin admin)';
end $$;
reset role;


-- ---------- 7. Catálogos propios ----------
select pg_temp.como('ent_a');
set local role authenticated;
insert into ejercicios (dni_entrenador, nombre_ejercicio) values ('91000001A', 'Carrera');
insert into competiciones (dni_entrenador, nombre_competicion, temporada) values ('91000001A', 'Cross PRUEBA5', '2026');
insert into semanas values ('2026-12-07', 'normal', 'PRUEBA5 Grupo A', 30, 1, date '2026-12-07' + 6);
insert into sesiones (id_sesion, nombre_sesion, fecha_inicio, tipo_planificacion, nombre_grupo)
  values ('a5a5a5a5-0000-0000-0000-000000000001', 'Rodaje', '2026-12-07', 'normal', 'PRUEBA5 Grupo A');
insert into tareas (id_tarea, nombre_tarea, id_sesion, orden)
  values ('c5c5c5c5-0000-0000-0000-000000000001', 'Calentamiento', 'a5a5a5a5-0000-0000-0000-000000000001', 1);
insert into tareas_ejercicios (id_tarea, id_ejercicio, orden)
  select 'c5c5c5c5-0000-0000-0000-000000000001', id_ejercicio, 1 from ejercicios where nombre_ejercicio = 'Carrera';
insert into parametros_espaciales values (0.4);
reset role;
-- Guardamos el id del ejercicio de ent_a para intentar usarlo desde ent_b
create temporary table ejercicio_de_a as
  select id_ejercicio from ejercicios where dni_entrenador = '91000001A';
grant select on ejercicio_de_a to authenticated;

select pg_temp.como('ent_b');
set local role authenticated;
do $$ begin
  insert into ejercicios (dni_entrenador, nombre_ejercicio) values ('91000002G', 'Carrera');  -- el mismo nombre: permitido
  assert (select count(*) from ejercicios) = 1, 'ent_b ve ejercicios de ent_a';
  assert (select count(*) from competiciones) = 0, 'ent_b ve competiciones de ent_a';
  begin
    insert into ejercicios (dni_entrenador, nombre_ejercicio) values ('91000001A', 'Intruso');
    raise exception 'ent_b creó un ejercicio a nombre de ent_a';
  exception when insufficient_privilege then null; end;
  update ejercicios set video_demostracion = 'x' where dni_entrenador = '91000001A';  -- no debe cambiar nada
  raise notice 'OK 7: cada entrenador ve y gestiona SOLO sus catálogos (y pueden repetir nombre entre ellos)';
end $$;
do $$ begin
  -- ent_b intenta usar un ejercicio de ent_a en una tarea de su grupo
  insert into semanas values ('2026-12-07', 'normal', 'PRUEBA5 Grupo B', 20, 1, date '2026-12-07' + 6);
  insert into sesiones (id_sesion, nombre_sesion, fecha_inicio, tipo_planificacion, nombre_grupo)
    values ('b5b5b5b5-0000-0000-0000-000000000001', 'Series', '2026-12-07', 'normal', 'PRUEBA5 Grupo B');
  insert into tareas (id_tarea, nombre_tarea, id_sesion, orden)
    values ('c5c5c5c5-0000-0000-0000-000000000002', 'Robada', 'b5b5b5b5-0000-0000-0000-000000000001', 1);
  begin
    insert into tareas_ejercicios (id_tarea, id_ejercicio, orden)
      values ('c5c5c5c5-0000-0000-0000-000000000002', (select id_ejercicio from ejercicio_de_a), 1);
    raise exception 'ent_b usó un ejercicio de ent_a';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 8: un entrenador no puede usar en sus tareas un ejercicio de otro';
end $$;
do $$ begin
  begin
    delete from parametros_espaciales where km = 0.4;
    if exists (select 1 from parametros_espaciales where km = 0.4) then
      raise notice 'OK 9: parámetros compartidos: ent_b los ve y NO puede borrarlos';
    else
      raise exception 'ent_b borró un parámetro compartido';
    end if;
  end;
end $$;
reset role;

select pg_temp.como('atl_a1');
set local role authenticated;
do $$ begin
  assert (select count(*) from ejercicios) = 1 and (select nombre_ejercicio from ejercicios) = 'Carrera', 'el atleta no ve los ejercicios de su entrenador';
  assert (select count(*) from competiciones) = 1, 'el atleta no ve las competiciones de su entrenador';
  assert (select count(*) from tareas) = 1, 'el atleta no ve la tarea de su grupo';
  begin
    insert into ejercicios (dni_entrenador, nombre_ejercicio) values ('91000001A', 'Hack');
    raise exception 'el atleta creó un ejercicio';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 10: el ATLETA ve los catálogos y competiciones de SU entrenador, sin poder modificarlos';
end $$;
reset role;

rollback;
