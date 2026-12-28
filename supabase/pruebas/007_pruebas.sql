-- =====================================================================
-- Pruebas de 007_reglas_del_modelo_ec.sql
--
-- Cómo repetirlas en Supabase (no deja nada guardado):
--   SQL Editor → pegar este archivo entero → Run.
--   Cada prueba que pasa escribe "OK …"; al final, rollback.
--
-- Las reglas "sesión/circuito con al menos una tarea" se comprueban al
-- final de la transacción. Para probarlas sin terminarla se usa
-- "set constraints all immediate", que las comprueba en ese momento.
-- =====================================================================
begin;

create temporary table u (alias text primary key, id uuid default gen_random_uuid(), dni text);
insert into u (alias, dni) values ('ent','97000001H'), ('atl','97000002L'), ('otro_ent','97000003C');
grant select on u to authenticated;

create function pg_temp.registrar(p_alias text, p_datos jsonb) returns void language sql as $$
  insert into auth.users (id, email, raw_user_meta_data)
  select id, alias || '@prueba7.cronos', jsonb_build_object('origen','registro_cronos','dni',dni,'nombre_apellidos','Prueba ' || alias,
         'fecha_nacimiento','1995-01-01','acepta_terminos',true,'version_textos','v2') || p_datos
  from u where alias = p_alias;
$$;
create function pg_temp.como(p_alias text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select id from u where alias = p_alias), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

select pg_temp.registrar('ent', '{"rol":"entrenador"}');
select pg_temp.registrar('otro_ent', '{"rol":"entrenador"}');
insert into grupos_entrenamiento (nombre_grupo, dni_entrenador) values ('PRUEBA7', '97000001H');
insert into codigos_invitacion (codigo, rol, nombre_grupo) values ('PRUEBA7ATL', 'atleta', 'PRUEBA7');
select pg_temp.registrar('atl', '{"rol":"atleta","codigo":"PRUEBA7ATL"}');

insert into semanas values ('2026-12-14', 'normal', 'PRUEBA7', 30, 1, date '2026-12-14' + 6);
insert into ejercicios (id_ejercicio, dni_entrenador, nombre_ejercicio)
  values ('a7a7a7a7-0000-0000-0000-000000000001', '97000001H', 'carrera');
insert into parametros_espaciales values (0.4) on conflict do nothing;
insert into parametros_intensidad_vam values (105) on conflict do nothing;
insert into sesiones (id_sesion, nombre_sesion, fecha_inicio, tipo_planificacion, nombre_grupo)
  values ('b7b7b7b7-0000-0000-0000-000000000001', 'Series', '2026-12-14', 'normal', 'PRUEBA7');
insert into tareas (id_tarea, nombre_tarea, id_sesion, orden)
  values ('c7c7c7c7-0000-0000-0000-000000000001', '400 m', 'b7b7b7b7-0000-0000-0000-000000000001', 1),
         ('c7c7c7c7-0000-0000-0000-000000000002', 'Trote', 'b7b7b7b7-0000-0000-0000-000000000001', 2);
insert into tareas_ejercicios (id_tarea, id_ejercicio, orden)
  values ('c7c7c7c7-0000-0000-0000-000000000001', 'a7a7a7a7-0000-0000-0000-000000000001', 1),
         ('c7c7c7c7-0000-0000-0000-000000000002', 'a7a7a7a7-0000-0000-0000-000000000001', 1);
set constraints all immediate;
set constraints all deferred;


-- 1. Parámetros en sus tablas
do $$ begin
  assert not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'tareas'
                       and column_name in ('km','duracion','porcentaje_vam','porcentaje_1rm','duracion_descanso')),
         'tareas aún tiene columnas de parámetros';
  insert into tareas_km values ('c7c7c7c7-0000-0000-0000-000000000001', 0.4);
  insert into tareas_vam values ('c7c7c7c7-0000-0000-0000-000000000001', 105);
  begin
    insert into tareas_km values ('c7c7c7c7-0000-0000-0000-000000000001', 0.4);
    raise exception 'una tarea tuvo dos km';
  exception when unique_violation then null; end;
  raise notice 'OK 1: los parámetros van en una tabla por rombo, uno por tarea como máximo';
end $$;

-- 2. Quién ve y quién gestiona los parámetros
select pg_temp.como('atl');
do $$ begin
  assert (select count(*) from tareas_km) = 1, 'el atleta no ve el km de su tarea';
  begin
    insert into tareas_vam values ('c7c7c7c7-0000-0000-0000-000000000002', 105);
    raise exception 'el atleta cambió un parámetro';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select pg_temp.como('otro_ent');
do $$ begin
  assert (select count(*) from tareas_km) = 0, 'otro entrenador ve la tarea';
end $$;
reset role;
select pg_temp.como('ent');
do $$ begin
  insert into tareas_vam values ('c7c7c7c7-0000-0000-0000-000000000002', 105);
  raise notice 'OK 2: el atleta ve los parámetros de su grupo; los gestiona su entrenador; otro entrenador no los ve';
end $$;
reset role;

-- 3. Todo atleta tiene grupo, y no se borra un grupo con atletas
do $$ begin
  begin
    insert into atletas (dni_atleta, nombre_apellidos) values ('97000009K', 'Sin grupo');
    raise exception 'se creó un atleta sin grupo';
  exception when not_null_violation then null; end;
  begin
    delete from grupos_entrenamiento where nombre_grupo = 'PRUEBA7';
    raise exception 'se borró un grupo con atletas';
  exception when foreign_key_violation then null; end;
  raise notice 'OK 3: todo atleta tiene grupo; un grupo con atletas no se puede borrar';
end $$;

-- 4. Puntúa en: la prueba de competición es obligatoria
do $$ begin
  insert into competiciones (id_competicion, dni_entrenador, nombre_competicion, temporada)
    values ('d7d7d7d7-0000-0000-0000-000000000001', '97000001H', 'Cross PRUEBA7', '2026');
  insert into clasificaciones_equipos (id_clasificacion, nombre_clasificacion, id_competicion)
    values ('e7e7e7e7-0000-0000-0000-000000000001', 'Equipos', 'd7d7d7d7-0000-0000-0000-000000000001');
  begin
    insert into puntuaciones_equipo (dni_atleta, id_clasificacion) values ('97000002L', 'e7e7e7e7-0000-0000-0000-000000000001');
    raise exception 'se puntuó sin prueba de competición';
  exception when not_null_violation then null; end;
  raise notice 'OK 4: una puntuación siempre dice en qué prueba se consiguió';
end $$;

-- 5. Sesión sin tareas
do $$ begin
  insert into sesiones (id_sesion, nombre_sesion, fecha_inicio, tipo_planificacion, nombre_grupo)
    values ('b7b7b7b7-0000-0000-0000-000000000002', 'Vacía', '2026-12-14', 'normal', 'PRUEBA7');
  begin
    set constraints all immediate;
    raise exception 'se guardó una sesión sin tareas';
  exception when others then
    if sqlerrm not like '%CRONOS_SESION_SIN_TAREAS%' then raise; end if;
  end;
end $$;
set constraints all deferred;
do $$ begin
  delete from sesiones where id_sesion = 'b7b7b7b7-0000-0000-0000-000000000002';
  delete from tareas where id_tarea = 'c7c7c7c7-0000-0000-0000-000000000002';
  set constraints all immediate;   -- quitar una de dos tareas: bien
  set constraints all deferred;
  delete from tareas where id_tarea = 'c7c7c7c7-0000-0000-0000-000000000001';
  begin
    set constraints all immediate;  -- quitar la última: mal
    raise exception 'una sesión se quedó sin tareas';
  exception when others then
    if sqlerrm not like '%CRONOS_SESION_SIN_TAREAS%' then raise; end if;
  end;
  raise notice 'OK 5: una sesión no puede guardarse ni quedarse sin tareas';
end $$;
set constraints all deferred;
-- volver a dejar la sesión con una tarea
insert into tareas (id_tarea, nombre_tarea, id_sesion, orden)
  values ('c7c7c7c7-0000-0000-0000-000000000003', 'Trote', 'b7b7b7b7-0000-0000-0000-000000000001', 1);
insert into tareas_ejercicios (id_tarea, id_ejercicio, orden)
  values ('c7c7c7c7-0000-0000-0000-000000000003', 'a7a7a7a7-0000-0000-0000-000000000001', 1);
set constraints all immediate;
set constraints all deferred;

-- 6. Circuito sin tareas
do $$ begin
  insert into circuitos (id_circuito, dni_entrenador, nombre_circuito, numero_bloques)
    values ('f7f7f7f7-0000-0000-0000-000000000001', '97000001H', 'Core', 1);
  begin
    set constraints all immediate;
    raise exception 'se guardó un circuito sin tareas';
  exception when others then
    if sqlerrm not like '%CRONOS_CIRCUITO_SIN_TAREAS%' then raise; end if;
  end;
end $$;
set constraints all deferred;
do $$ begin
  insert into circuitos_tareas (id_circuito, bloque, id_tarea, orden)
    values ('f7f7f7f7-0000-0000-0000-000000000001', 1, 'c7c7c7c7-0000-0000-0000-000000000003', 1);
  set constraints all immediate;   -- con una tarea: bien
  set constraints all deferred;
  delete from circuitos_tareas where id_circuito = 'f7f7f7f7-0000-0000-0000-000000000001';
  begin
    set constraints all immediate;
    raise exception 'un circuito se quedó sin tareas';
  exception when others then
    if sqlerrm not like '%CRONOS_CIRCUITO_SIN_TAREAS%' then raise; end if;
  end;
  raise notice 'OK 6: un circuito no puede guardarse ni quedarse sin tareas';
end $$;
set constraints all deferred;

-- 7. Borrar una sesión entera sí se puede (se van sus tareas con ella)
do $$ begin
  delete from circuitos where id_circuito = 'f7f7f7f7-0000-0000-0000-000000000001';
  delete from sesiones where id_sesion = 'b7b7b7b7-0000-0000-0000-000000000001';
  set constraints all immediate;
  assert not exists (select 1 from tareas_km where id_tarea = 'c7c7c7c7-0000-0000-0000-000000000001'), 'quedó el km';
  raise notice 'OK 7: borrar una sesión borra sus tareas y sus parámetros';
end $$;

rollback;
