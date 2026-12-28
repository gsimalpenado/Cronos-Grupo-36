-- =====================================================================
-- Pruebas de 011_tareas_con_varios_ejercicios.sql
--
-- Cómo repetirlas en Supabase (no deja nada guardado):
--   SQL Editor → pegar este archivo entero → Run.
--   Cada prueba que pasa escribe "OK …"; al final, rollback.
-- =====================================================================
begin;

create temporary table u (alias text primary key, id uuid default gen_random_uuid(), dni text);
insert into u (alias, dni) values ('ent','91100001H'), ('otro','91100002L'), ('atl','91100003C');
grant select on u to authenticated;

create function pg_temp.registrar(p_alias text, p_datos jsonb) returns void language sql as $$
  insert into auth.users (id, email, raw_user_meta_data)
  select id, alias || '@prueba11.cronos', jsonb_build_object('origen','registro_cronos','dni',dni,'nombre_apellidos','Prueba ' || alias,
         'fecha_nacimiento','1995-01-01','acepta_terminos',true,'version_textos','v2') || p_datos
  from u where alias = p_alias;
$$;
create function pg_temp.como(p_alias text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select id from u where alias = p_alias), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

select pg_temp.registrar('ent', '{"rol":"entrenador"}');
select pg_temp.registrar('otro', '{"rol":"entrenador"}');
insert into grupos_entrenamiento (nombre_grupo, dni_entrenador) values ('PRUEBA11', '91100001H'), ('PRUEBA11 OTRO', '91100002L');
insert into codigos_invitacion (codigo, rol, nombre_grupo) values ('PRUEBA11ATL', 'atleta', 'PRUEBA11');
select pg_temp.registrar('atl', '{"rol":"atleta","codigo":"PRUEBA11ATL"}');
insert into semanas (fecha_inicio, tipo_planificacion, nombre_grupo, numero_semana, fecha_fin)
  values ('2026-12-14', 'normal', 'PRUEBA11', 1, '2026-12-20'), ('2026-12-21', 'normal', 'PRUEBA11', 2, '2026-12-27'),
         ('2026-12-14', 'normal', 'PRUEBA11 OTRO', 1, '2026-12-20');
insert into ejercicios (id_ejercicio, dni_entrenador, nombre_ejercicio) values
  ('b1b1b1b1-0000-0000-0000-000000000001', '91100001H', 'carrera'),
  ('b1b1b1b1-0000-0000-0000-000000000002', '91100001H', 'cadera'),
  ('b1b1b1b1-0000-0000-0000-000000000003', '91100001H', 'tobillo'),
  ('b1b1b1b1-0000-0000-0000-000000000009', '91100002L', 'ajeno');

-- Cómo ha quedado la sesión: "1:Movilidad[cadera,tobillo] 2:…"
create temporary table resultado (id uuid);
grant all on resultado to authenticated;
create function pg_temp.resumen() returns text language sql as $$
  select string_agg(t.orden || ':' || t.nombre_tarea || '[' ||
           (select string_agg(e.nombre_ejercicio, ',' order by te.orden) from tareas_ejercicios te join ejercicios e using (id_ejercicio) where te.id_tarea = t.id_tarea)
           || ']' || coalesce((select ' ' || km || 'km' from tareas_km k where k.id_tarea = t.id_tarea), ''), ' ' order by t.orden)
  from tareas t join resultado r on r.id = t.id_sesion;
$$;

-- 1. Crear una sesión con una tarea de varios ejercicios
select pg_temp.como('ent');
insert into resultado select crear_sesion(
  '{"nombre_grupo":"PRUEBA11","fecha_inicio":"2026-12-14","tipo_planificacion":"normal","nombre_sesion":"Sesión","fecha":"2026-12-15","hora":"18:00","tipo_sesion":"series","volumen_km":4}',
  '[{"nombre_tarea":"Movilidad","ejercicios":["b1b1b1b1-0000-0000-0000-000000000003","b1b1b1b1-0000-0000-0000-000000000002"],"parte_sesion":"calentamiento"},
    {"nombre_tarea":"Rodaje","ejercicios":["b1b1b1b1-0000-0000-0000-000000000001"],"km":4},
    {"nombre_tarea":"Final","ejercicios":["b1b1b1b1-0000-0000-0000-000000000002"]}]');
do $$ begin
  set constraints all immediate;
  assert pg_temp.resumen() = '1:Movilidad[tobillo,cadera] 2:Rodaje[carrera] 4.000km 3:Final[cadera]', pg_temp.resumen();
  assert (select hora = '18:00' and fecha = '2026-12-15' and tipo_sesion = 'series' and volumen_km = 4 from sesiones join resultado on id = id_sesion), 'faltan datos de la sesión';
  raise notice 'OK 1: una tarea guarda varios ejercicios, y las tareas y los ejercicios conservan su orden';
end $$;
set constraints all deferred;

-- 2. Editar: cambiar el orden, quitar una tarea, añadir otra y cambiar de semana
create temporary table antes as select id_tarea, nombre_tarea from tareas join resultado on id = id_sesion;
do $$ declare v uuid := (select id from resultado); begin
  perform editar_sesion(v,
    '{"nombre_grupo":"PRUEBA11","fecha_inicio":"2026-12-21","tipo_planificacion":"normal","nombre_sesion":"Cambiada","fecha":"2026-12-22","hora":null,"tipo_sesion":null,"volumen_km":5}',
    jsonb_build_array(
      jsonb_build_object('id_tarea', (select id_tarea from antes where nombre_tarea = 'Rodaje'), 'nombre_tarea', 'Rodaje largo', 'ejercicios', '["b1b1b1b1-0000-0000-0000-000000000001"]'::jsonb, 'km', 5),
      jsonb_build_object('nombre_tarea', 'Nueva', 'ejercicios', '["b1b1b1b1-0000-0000-0000-000000000003"]'::jsonb),
      jsonb_build_object('id_tarea', (select id_tarea from antes where nombre_tarea = 'Movilidad'), 'nombre_tarea', 'Movilidad', 'ejercicios', '["b1b1b1b1-0000-0000-0000-000000000002","b1b1b1b1-0000-0000-0000-000000000003"]'::jsonb)));
  set constraints all immediate;
  assert pg_temp.resumen() = '1:Rodaje largo[carrera] 5.000km 2:Nueva[tobillo] 3:Movilidad[cadera,tobillo]', pg_temp.resumen();
  assert (select count(*) from tareas join antes using (id_tarea)) = 2, 'las tareas que siguen tienen que ser las mismas, no copias';
  assert (select nombre_sesion = 'Cambiada' and hora is null and tipo_sesion is null and fecha = '2026-12-22' and fecha_inicio = '2026-12-21' from sesiones where id_sesion = v), 'no cambió la sesión';
  raise notice 'OK 2: editar cambia, ordena, añade y quita tareas, y mueve la sesión de semana';
end $$;
set constraints all deferred;

-- 3. Lo que no se puede guardar deja la sesión como estaba
do $$ declare
  v uuid := (select id from resultado);
  s jsonb := '{"nombre_grupo":"PRUEBA11","fecha_inicio":"2026-12-21","tipo_planificacion":"normal","nombre_sesion":"Mal"}';
  caso record;
begin
  for caso in select * from (values
      ('[]', 'CRONOS_SESION_SIN_TAREAS'),
      ('[{"nombre_tarea":"Sin ejercicios","ejercicios":[]}]', 'CRONOS_TAREA_SIN_EJERCICIOS'),
      ('[{"nombre_tarea":"Sin ejercicios"}]', 'CRONOS_TAREA_SIN_EJERCICIOS'),
      ('[{"id_tarea":"00000000-0000-0000-0000-000000000000","nombre_tarea":"X","ejercicios":["b1b1b1b1-0000-0000-0000-000000000001"]}]', 'CRONOS_TAREA_NO_ENCONTRADA'),
      ('[{"nombre_tarea":"Repetido","ejercicios":["b1b1b1b1-0000-0000-0000-000000000001","b1b1b1b1-0000-0000-0000-000000000001"]}]', 'tareas_ejercicios_pkey'),
      ('[{"nombre_tarea":"Ajeno","ejercicios":["b1b1b1b1-0000-0000-0000-000000000009"]}]', 'row-level security')) c(tareas, error) loop
    begin
      perform editar_sesion(v, s, caso.tareas::jsonb);
      raise exception 'se guardó: %', caso.tareas;
    exception when others then
      if sqlerrm not like '%' || caso.error || '%' then raise; end if;
    end;
  end loop;
  assert pg_temp.resumen() = '1:Rodaje largo[carrera] 5.000km 2:Nueva[tobillo] 3:Movilidad[cadera,tobillo]', pg_temp.resumen();
  assert (select nombre_sesion from sesiones where id_sesion = v) = 'Cambiada', 'cambió la sesión a medias';
  raise notice 'OK 3: sin tareas, sin ejercicios, con uno repetido o de otro entrenador no se guarda nada';
end $$;

-- 4. Una tarea no se puede quedar sin ejercicios ni con dos en el mismo puesto
do $$ begin
  begin
    delete from tareas_ejercicios where id_tarea = (select id_tarea from tareas where nombre_tarea = 'Nueva');
    set constraints all immediate;
    raise exception 'una tarea se quedó sin ejercicios';
  exception when others then
    if sqlerrm not like '%CRONOS_TAREA_SIN_EJERCICIOS%' then raise; end if;
  end;
  begin
    update tareas set orden = 1 where nombre_tarea = 'Nueva';
    set constraints all immediate;
    raise exception 'dos tareas en el mismo puesto';
  exception when unique_violation then null; end;
  raise notice 'OK 4: toda tarea conserva al menos un ejercicio y su puesto en la sesión';
end $$;
set constraints all deferred;
reset role;

-- 5. Un ejercicio que se usa en una tarea no se puede borrar
do $$ begin
  begin
    delete from ejercicios where id_ejercicio = 'b1b1b1b1-0000-0000-0000-000000000001';
    raise exception 'se borró un ejercicio en uso';
  exception when foreign_key_violation then null; end;
  raise notice 'OK 5: un ejercicio en uso no se puede borrar';
end $$;

-- 6. El atleta del grupo ve los ejercicios de sus tareas, pero no cambia nada
select pg_temp.como('atl');
do $$ declare v uuid := (select id from resultado); begin
  assert (select count(*) from tareas_ejercicios) = 4, 'el atleta no ve los ejercicios de sus tareas';
  begin
    perform editar_sesion(v, '{"nombre_grupo":"PRUEBA11","fecha_inicio":"2026-12-21","tipo_planificacion":"normal","nombre_sesion":"Del atleta"}',
      '[{"nombre_tarea":"X","ejercicios":["b1b1b1b1-0000-0000-0000-000000000001"]}]');
    raise exception 'un atleta editó una sesión';
  exception when others then
    if sqlerrm not like '%CRONOS_SESION_NO_ENCONTRADA%' then raise; end if;
  end;
  delete from tareas_ejercicios;
  delete from sesiones where id_sesion = v;
  assert (select count(*) from tareas_ejercicios) = 4, 'el atleta borró algo';
  raise notice 'OK 6: el atleta ve la sesión entera y no puede cambiarla';
end $$;
reset role;

-- 7. Otro entrenador ni la ve ni la cambia, y no puede llevársela a su grupo
select pg_temp.como('otro');
do $$ declare v uuid := (select id from resultado); begin
  assert (select count(*) from tareas_ejercicios) = 0, 've los ejercicios de otro grupo';
  begin
    perform editar_sesion(v, '{"nombre_grupo":"PRUEBA11 OTRO","fecha_inicio":"2026-12-14","tipo_planificacion":"normal","nombre_sesion":"Robada"}',
      '[{"nombre_tarea":"X","ejercicios":["b1b1b1b1-0000-0000-0000-000000000009"]}]');
    raise exception 'otro entrenador editó la sesión';
  exception when others then
    if sqlerrm not like '%CRONOS_SESION_NO_ENCONTRADA%' then raise; end if;
  end;
  raise notice 'OK 7: otro entrenador no puede ver ni editar tu sesión';
end $$;
reset role;

-- 8. Su entrenador no puede pasarla a un grupo que no es suyo; borrarla, sí
select pg_temp.como('ent');
do $$ declare v uuid := (select id from resultado); begin
  begin
    perform editar_sesion(v, '{"nombre_grupo":"PRUEBA11 OTRO","fecha_inicio":"2026-12-14","tipo_planificacion":"normal","nombre_sesion":"Colada"}',
      '[{"nombre_tarea":"X","ejercicios":["b1b1b1b1-0000-0000-0000-000000000001"]}]');
    raise exception 'metió una sesión en un grupo ajeno';
  exception when insufficient_privilege then null; end;
  delete from sesiones where id_sesion = v;
  set constraints all immediate;
  assert (select count(*) from tareas_ejercicios) = 0, 'quedaron ejercicios de tareas borradas';
  raise notice 'OK 8: borrar la sesión borra sus tareas y deja los ejercicios en el catálogo';
end $$;
reset role;

-- 9. Sin sesión iniciada no se puede ni llamar
do $$ begin
  assert not has_function_privilege('anon', 'public.editar_sesion(uuid, jsonb, jsonb, jsonb)', 'execute'), 'anon puede usarla';
  assert not has_function_privilege('anon', 'public.crear_sesion(jsonb, jsonb, jsonb)', 'execute'), 'anon puede usar crear_sesion';
  assert (select relrowsecurity from pg_class where oid = 'public.tareas_ejercicios'::regclass), 'tareas_ejercicios sin RLS';
  raise notice 'OK 9: sin iniciar sesión no se puede usar';
end $$;

rollback;
