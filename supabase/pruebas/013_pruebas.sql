-- =====================================================================
-- Pruebas de 013_guardar_semana.sql
--
-- Cómo repetirlas en Supabase (no deja nada guardado):
--   SQL Editor → pegar este archivo entero → Run.
--   Cada prueba que pasa escribe "OK …"; al final, rollback.
-- =====================================================================
begin;

create temporary table u (alias text primary key, id uuid default gen_random_uuid(), dni text);
insert into u (alias, dni) values ('ent','91300001H'), ('otro','91300002L'), ('ana','91300003C'), ('leo','91300004K');
grant select on u to authenticated;

create function pg_temp.registrar(p_alias text, p_datos jsonb) returns void language sql as $$
  insert into auth.users (id, email, raw_user_meta_data)
  select id, alias || '@prueba13.cronos', jsonb_build_object('origen','registro_cronos','dni',dni,'nombre_apellidos','Prueba ' || alias,
         'fecha_nacimiento','1995-01-01','acepta_terminos',true,'version_textos','v2') || p_datos
  from u where alias = p_alias;
$$;
create function pg_temp.como(p_alias text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select id from u where alias = p_alias), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
-- Quién sigue qué: "01-05 normal: ana leo | 01-05 lesionados: …"
create function pg_temp.siguen() returns text language sql as $$
  select string_agg(txt, ' | ' order by txt) from (
    select to_char(s.fecha_inicio, 'MM-DD') || ' ' || s.tipo_planificacion || ': ' ||
           coalesce((select string_agg(u.alias, ' ' order by u.alias) from atletas_semanas x join u on u.dni = x.dni_atleta
                     where (x.fecha_inicio, x.tipo_planificacion, x.nombre_grupo) = (s.fecha_inicio, s.tipo_planificacion, s.nombre_grupo)), 'nadie') as txt
    from semanas s where s.nombre_grupo = 'P13') z;
$$;
-- Sesiones de una semana con sus tareas y todos sus datos
create function pg_temp.sesiones_de(p_inicio date, p_tipo text) returns text language sql as $$
  select string_agg(to_char(x.fecha, 'MM-DD') || ' ' || coalesce(to_char(x.hora, 'HH24:MI'), '-') || ' ' || x.nombre_sesion || ' {' ||
    (select string_agg(t.nombre_tarea || coalesce(' x' || t.repeticiones, '') || '[' ||
        (select string_agg(e.nombre_ejercicio, ',' order by te.orden) from tareas_ejercicios te join ejercicios e using (id_ejercicio) where te.id_tarea = t.id_tarea) || ']'
        || concat((select ' ' || km || 'km' from tareas_km k where k.id_tarea = t.id_tarea), (select ' ' || duracion from tareas_duracion k where k.id_tarea = t.id_tarea),
                  (select ' ' || porcentaje_vam || 'vam' from tareas_vam k where k.id_tarea = t.id_tarea), (select ' ' || porcentaje_1rm || 'rm' from tareas_1rm k where k.id_tarea = t.id_tarea),
                  (select ' d' || duracion_descanso from tareas_descansos k where k.id_tarea = t.id_tarea)), '; ' order by t.orden)
     from tareas t where t.id_sesion = x.id_sesion) || '}', ' / ' order by x.fecha, x.nombre_sesion)
  from sesiones x where x.nombre_grupo = 'P13' and x.fecha_inicio = p_inicio and x.tipo_planificacion = p_tipo;
$$;

select pg_temp.registrar('ent', '{"rol":"entrenador"}');
select pg_temp.registrar('otro', '{"rol":"entrenador"}');
insert into grupos_entrenamiento (nombre_grupo, dni_entrenador) values ('P13', '91300001H'), ('P13 AJENO', '91300002L');
insert into codigos_invitacion (codigo, rol, nombre_grupo, usos_maximos) values ('PRUEBA13ATL', 'atleta', 'P13', 5);
select pg_temp.registrar('ana', '{"rol":"atleta","codigo":"PRUEBA13ATL"}');
select pg_temp.registrar('leo', '{"rol":"atleta","codigo":"PRUEBA13ATL"}');
insert into ejercicios (id_ejercicio, dni_entrenador, nombre_ejercicio) values
  ('b3b3b3b3-0000-0000-0000-000000000001', '91300001H', 'carrera'), ('b3b3b3b3-0000-0000-0000-000000000002', '91300001H', 'comba');

-- 1. Crear una semana con sus atletas
select pg_temp.como('ent');
select guardar_semana('{"nombre_grupo":"P13","fecha_inicio":"2026-01-05","fecha_fin":"2026-01-11","tipo_planificacion":"normal","numero_semana":1,"volumen_km":40}',
                      array['91300003C','91300004K']);
do $$ begin
  assert pg_temp.siguen() = '01-05 normal: ana leo', pg_temp.siguen();
  assert (select volumen_km = 40 and numero_semana = 1 and fecha_fin = '2026-01-11' from semanas where nombre_grupo = 'P13'), 'faltan datos';
  raise notice 'OK 1: se crea con sus datos y sus atletas';
end $$;

-- 2. Otra semana en las mismas fechas: quien entra en ella deja la que tenía
select guardar_semana('{"nombre_grupo":"P13","fecha_inicio":"2026-01-05","fecha_fin":"2026-01-11","tipo_planificacion":"lesionados","numero_semana":1}', array['91300004K']);
do $$ begin
  assert pg_temp.siguen() = '01-05 lesionados: leo | 01-05 normal: ana', pg_temp.siguen();
  raise notice 'OK 2: en unas fechas cada atleta sigue una sola semana';
end $$;

-- 3. Editar tipo, fechas y atletas: sus sesiones se mueven con ella
select crear_sesion('{"nombre_grupo":"P13","fecha_inicio":"2026-01-05","tipo_planificacion":"normal","nombre_sesion":"Sesión del jueves 8","fecha":"2026-01-08","hora":"18:00","tipo_sesion":"series","volumen_km":2.4}',
  '[{"nombre_tarea":"Comba","ejercicios":["b3b3b3b3-0000-0000-0000-000000000002","b3b3b3b3-0000-0000-0000-000000000001"],"parte_sesion":"calentamiento","duracion":"00:10:00"},
    {"nombre_tarea":"400","ejercicios":["b3b3b3b3-0000-0000-0000-000000000001"],"repeticiones":6,"km":0.4,"porcentaje_vam":105,"porcentaje_1rm":50,"duracion_descanso":"00:01:30"}]');
select crear_sesion('{"nombre_grupo":"P13","fecha_inicio":"2026-01-05","tipo_planificacion":"normal","nombre_sesion":"Control","fecha":"2026-01-10"}',
  '[{"nombre_tarea":"Carrera","ejercicios":["b3b3b3b3-0000-0000-0000-000000000001"]}]');
select guardar_semana('{"nombre_grupo":"P13","fecha_inicio":"2026-01-12","fecha_fin":"2026-01-18","tipo_planificacion":"carga","numero_semana":2,"volumen_km":50}',
                      array['91300003C','91300004K'], '{"fecha_inicio":"2026-01-05","tipo_planificacion":"normal"}');
do $$ begin
  assert pg_temp.siguen() = '01-05 lesionados: leo | 01-12 carga: ana leo', pg_temp.siguen();
  assert pg_temp.sesiones_de('2026-01-12', 'carga') =
    '01-15 18:00 Sesión del jueves 15 {Comba[comba,carrera] 00:10:00; 400 x6[carrera] 0.400km 105.00vam 50.00rm d00:01:30} / 01-17 - Control {Carrera[carrera]}',
    pg_temp.sesiones_de('2026-01-12', 'carga');
  raise notice 'OK 3: al cambiar de fechas y de tipo, se mueve entera';
end $$;

-- 4. Copiar: mismas sesiones y tareas, mismo día de la semana, y la original no cambia
select guardar_semana('{"nombre_grupo":"P13","fecha_inicio":"2026-01-26","fecha_fin":"2026-02-01","tipo_planificacion":"normal","numero_semana":3}', '{}', null,
                      '{"fecha_inicio":"2026-01-12","tipo_planificacion":"carga"}');
do $$ begin
  set constraints all immediate;
  assert replace(replace(replace(pg_temp.sesiones_de('2026-01-26', 'normal'), '01-29', '01-15'), 'jueves 29', 'jueves 15'), '01-31', '01-17')
         = pg_temp.sesiones_de('2026-01-12', 'carga'), pg_temp.sesiones_de('2026-01-26', 'normal');
  assert (select count(*) from sesiones where nombre_grupo = 'P13') = 4, 'no hay 4 sesiones';
  assert (select volumen_km = 2.4 and tipo_sesion = 'series' from sesiones where fecha = '2026-01-29'), 'faltan datos de la sesión copiada';
  assert pg_temp.siguen() like '%01-26 normal: nadie%', pg_temp.siguen();
  set constraints all deferred;
  raise notice 'OK 4: copiar una semana copia sus sesiones con todas sus tareas';
end $$;

-- 5. O todo o nada, y no se repite una semana
do $$ begin
  begin
    perform guardar_semana('{"nombre_grupo":"P13","fecha_inicio":"2026-01-05","fecha_fin":"2026-01-11","tipo_planificacion":"lesionados","numero_semana":1}', '{}');
    raise exception 'se repitió la semana';
  exception when unique_violation then null; end;
  begin
    perform guardar_semana('{"nombre_grupo":"P13","fecha_inicio":"2026-02-02","fecha_fin":"2026-02-08","tipo_planificacion":"normal","numero_semana":4}', array['91300003C','NADIE']);
    raise exception 'apuntó a quien no es del grupo';
  exception when raise_exception then
    if sqlerrm <> 'CRONOS_SEMANA_DE_OTRO_GRUPO' then raise; end if;
  end;
  begin
    perform guardar_semana('{"nombre_grupo":"P13","fecha_inicio":"2026-02-02","fecha_fin":"2026-02-08","tipo_planificacion":"normal","numero_semana":4}', '{}', '{"fecha_inicio":"2020-01-06","tipo_planificacion":"normal"}');
    raise exception 'editó una semana que no existe';
  exception when raise_exception then
    if sqlerrm <> 'CRONOS_SEMANA_NO_ENCONTRADA' then raise; end if;
  end;
  assert not exists (select 1 from semanas where nombre_grupo = 'P13' and fecha_inicio = '2026-02-02'), 'quedó la semana a medias';
  raise notice 'OK 5: si algo falla no se guarda nada';
end $$;

-- 6. Borrar una semana borra sus sesiones y nada más
delete from semanas where nombre_grupo = 'P13' and fecha_inicio = '2026-01-26';
do $$ begin
  set constraints all immediate;
  assert (select count(*) from sesiones where nombre_grupo = 'P13') = 2, 'borró otras sesiones';
  assert (select count(*) from ejercicios where dni_entrenador = '91300001H') = 2, 'borró ejercicios';
  raise notice 'OK 6: borrar una semana borra solo sus sesiones';
end $$;

-- 7. Ni otro entrenador ni un atleta pueden
select pg_temp.como('otro');
do $$ begin
  begin
    perform guardar_semana('{"nombre_grupo":"P13","fecha_inicio":"2026-03-02","fecha_fin":"2026-03-08","tipo_planificacion":"normal","numero_semana":9}', '{}');
    raise exception 'otro entrenador creó una semana';
  exception when insufficient_privilege then null; end;
  begin
    perform guardar_semana('{"nombre_grupo":"P13","fecha_inicio":"2026-01-12","fecha_fin":"2026-01-18","tipo_planificacion":"x","numero_semana":9}', '{}', '{"fecha_inicio":"2026-01-12","tipo_planificacion":"carga"}');
    raise exception 'otro entrenador editó la semana';
  exception when raise_exception then
    if sqlerrm <> 'CRONOS_SEMANA_NO_ENCONTRADA' then raise; end if;
  end;
end $$;
select pg_temp.como('ana');
do $$ begin
  begin
    perform guardar_semana('{"nombre_grupo":"P13","fecha_inicio":"2026-03-02","fecha_fin":"2026-03-08","tipo_planificacion":"normal","numero_semana":9}', array['91300003C']);
    raise exception 'un atleta creó una semana';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  assert not has_function_privilege('anon', 'public.guardar_semana(jsonb, text[], jsonb, jsonb)', 'execute'), 'anon puede usarla';
  raise notice 'OK 7: solo su entrenador, y con la sesión iniciada';
end $$;

rollback;
