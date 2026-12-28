-- =====================================================================
-- Pruebas de 014_circuitos_por_bloques.sql
--
-- Cómo repetirlas en Supabase (no deja nada guardado):
--   SQL Editor → pegar este archivo entero → Run.
--   Cada prueba que pasa escribe "OK …"; al final, rollback.
-- =====================================================================
begin;

create temporary table u (alias text primary key, id uuid default gen_random_uuid(), dni text);
insert into u (alias, dni) values ('ent','91400001X'), ('otro','91400002B'), ('ana','91400003N');
grant select on u to authenticated;

create function pg_temp.registrar(p_alias text, p_datos jsonb) returns void language sql as $$
  insert into auth.users (id, email, raw_user_meta_data)
  select id, alias || '@prueba14.cronos', jsonb_build_object('origen','registro_cronos','dni',dni,'nombre_apellidos','Prueba ' || alias,
         'fecha_nacimiento','1995-01-01','acepta_terminos',true,'version_textos','v2') || p_datos
  from u where alias = p_alias;
$$;
create function pg_temp.como(p_alias text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select id from u where alias = p_alias), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
-- Circuitos de una sesión: "Fuerza 00:02:00 (A,B)(A,C)"
create function pg_temp.circuitos_de(p_sesion uuid) returns text language sql as $$
  select string_agg(c.nombre_circuito || coalesce(' ' || c.descanso_entre_bloques, '') || ' ' ||
    (select string_agg('(' || b.t || ')', '' order by b.bloque) from
      (select ct.bloque, string_agg(t.nombre_tarea, ',' order by ct.orden) as t
       from circuitos_tareas ct join tareas t using (id_tarea) where ct.id_circuito = c.id_circuito group by ct.bloque) b), ' / ' order by c.nombre_circuito)
  from sesiones_circuitos sc join circuitos c using (id_circuito) where sc.id_sesion = p_sesion;
$$;
create function pg_temp.sesion(p_fecha date) returns uuid language sql as $$
  select id_sesion from sesiones where nombre_grupo = 'P14' and fecha = p_fecha;
$$;
-- Las tareas de una sesión tal como las manda la web al editarla
create function pg_temp.tareas_json(p_sesion uuid) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('id_tarea', id_tarea, 'nombre_tarea', nombre_tarea,
    'ejercicios', (select jsonb_agg(id_ejercicio order by e.orden) from tareas_ejercicios e where e.id_tarea = t.id_tarea)) order by orden)
  from tareas t where id_sesion = p_sesion;
$$;

select pg_temp.registrar('ent', '{"rol":"entrenador"}');
select pg_temp.registrar('otro', '{"rol":"entrenador"}');
insert into grupos_entrenamiento (nombre_grupo, dni_entrenador) values ('P14', '91400001X');
insert into codigos_invitacion (codigo, rol, nombre_grupo, usos_maximos) values ('PRUEBA14ATL', 'atleta', 'P14', 5);
select pg_temp.registrar('ana', '{"rol":"atleta","codigo":"PRUEBA14ATL"}');
insert into ejercicios (id_ejercicio, dni_entrenador, nombre_ejercicio) values ('b4b4b4b4-0000-0000-0000-000000000001', '91400001X', 'zancada');

-- 1. Crear una sesión con un circuito: bloques distintos y una tarea repetida
select pg_temp.como('ent');
select guardar_semana('{"nombre_grupo":"P14","fecha_inicio":"2026-01-05","fecha_fin":"2026-01-11","tipo_planificacion":"normal","numero_semana":1}', array['91400003N']);
select crear_sesion('{"nombre_grupo":"P14","fecha_inicio":"2026-01-05","tipo_planificacion":"normal","nombre_sesion":"S1","fecha":"2026-01-05"}',
  '[{"nombre_tarea":"A","ejercicios":["b4b4b4b4-0000-0000-0000-000000000001"]},{"nombre_tarea":"B","ejercicios":["b4b4b4b4-0000-0000-0000-000000000001"]},{"nombre_tarea":"C","ejercicios":["b4b4b4b4-0000-0000-0000-000000000001"]}]',
  '[{"nombre_circuito":"Fuerza","descanso_entre_bloques":"00:02:00","bloques":[[2,1],[1,3],[1]]}]');
do $$ begin
  set constraints all immediate; set constraints all deferred;
  assert pg_temp.circuitos_de(pg_temp.sesion('2026-01-05')) = 'Fuerza 00:02:00 (B,A)(A,C)(A)', pg_temp.circuitos_de(pg_temp.sesion('2026-01-05'));
  assert (select numero_bloques = 3 and dni_entrenador = '91400001X' from circuitos where nombre_circuito = 'Fuerza'), 'bloques o dueño mal';
  raise notice 'OK 1: cada bloque guarda sus tareas y en su orden';
end $$;

-- 2. Editar: el circuito sigue siendo el mismo; se puede añadir otro con el mismo nombre
do $$
declare v_s uuid := pg_temp.sesion('2026-01-05'); v_c uuid; v_t jsonb := pg_temp.tareas_json(v_s);
begin
  select id_circuito into v_c from circuitos where nombre_circuito = 'Fuerza';
  -- Se borra la tarea B (2ª), se añade D y el circuito queda con dos bloques
  perform editar_sesion(v_s, '{"nombre_grupo":"P14","fecha_inicio":"2026-01-05","tipo_planificacion":"normal","nombre_sesion":"S1","fecha":"2026-01-05"}',
    jsonb_build_array(v_t->2, v_t->0, '{"nombre_tarea":"D","ejercicios":["b4b4b4b4-0000-0000-0000-000000000001"]}'::jsonb),
    jsonb_build_array(jsonb_build_object('id_circuito', v_c, 'nombre_circuito', 'Fuerza', 'bloques', '[[3,1],[2]]'::jsonb),
                      '{"nombre_circuito":"Fuerza","descanso_entre_bloques":"00:00:30","bloques":[[1]]}'::jsonb));
  set constraints all immediate; set constraints all deferred;
  assert pg_temp.circuitos_de(v_s) in ('Fuerza (D,C)(A) / Fuerza 00:00:30 (C)', 'Fuerza 00:00:30 (C) / Fuerza (D,C)(A)'), pg_temp.circuitos_de(v_s);
  assert exists (select 1 from circuitos where id_circuito = v_c and numero_bloques = 2), 'cambió de id';
  -- Sin p_circuitos (como llamaba la web hasta ahora) no se tocan
  perform editar_sesion(v_s, '{"nombre_grupo":"P14","fecha_inicio":"2026-01-05","tipo_planificacion":"normal","nombre_sesion":"S1","fecha":"2026-01-05"}', pg_temp.tareas_json(v_s));
  assert (select count(*) from circuitos where dni_entrenador = '91400001X') = 2, 'sin p_circuitos se perdieron';
  -- El que ya no está en la lista se borra; las tareas siguen
  perform editar_sesion(v_s, '{"nombre_grupo":"P14","fecha_inicio":"2026-01-05","tipo_planificacion":"normal","nombre_sesion":"S1","fecha":"2026-01-05"}', pg_temp.tareas_json(v_s),
    jsonb_build_array(jsonb_build_object('id_circuito', v_c, 'nombre_circuito', 'Fuerza', 'bloques', '[[3,1],[2]]'::jsonb)));
  set constraints all immediate; set constraints all deferred;
  assert pg_temp.circuitos_de(v_s) = 'Fuerza (D,C)(A)', pg_temp.circuitos_de(v_s);
  assert (select count(*) from tareas where id_sesion = v_s) = 3, 'se borraron tareas';
  raise notice 'OK 2: editar cambia, añade y quita circuitos';
end $$;

-- 3. Ningún bloque vacío ni de más, y una tarea no se repite en un bloque
do $$
declare v_s uuid := pg_temp.sesion('2026-01-05'); v_c uuid; v_mal text;
begin
  select id_circuito into v_c from circuitos where nombre_circuito = 'Fuerza';
  foreach v_mal in array array['[[1],[]]', '[]', '[[1,1]]', '[[9]]'] loop
    begin
      perform editar_sesion(v_s, '{"nombre_grupo":"P14","fecha_inicio":"2026-01-05","tipo_planificacion":"normal","nombre_sesion":"S1","fecha":"2026-01-05"}', pg_temp.tareas_json(v_s),
        jsonb_build_array(jsonb_build_object('nombre_circuito', 'Mal', 'bloques', v_mal::jsonb)));
      set constraints all immediate;
      raise exception 'se guardó %', v_mal;
    exception
      when check_violation or unique_violation or not_null_violation or insufficient_privilege then null;
      when raise_exception then if sqlerrm not in ('CRONOS_CIRCUITO_BLOQUES', 'CRONOS_CIRCUITO_SIN_TAREAS') then raise; end if;
    end;
    set constraints all deferred;
  end loop;
  begin
    update circuitos set numero_bloques = 5 where id_circuito = v_c;
    set constraints all immediate;
    raise exception 'quedaron bloques vacíos';
  exception when raise_exception then if sqlerrm <> 'CRONOS_CIRCUITO_BLOQUES' then raise; end if; end;
  begin
    update circuitos set numero_bloques = 1 where id_circuito = v_c;
    set constraints all immediate;
    raise exception 'quedaron tareas en un bloque que no existe';
  exception when raise_exception then if sqlerrm <> 'CRONOS_CIRCUITO_BLOQUES' then raise; end if; end;
  set constraints all deferred;
  assert pg_temp.circuitos_de(v_s) = 'Fuerza (D,C)(A)', pg_temp.circuitos_de(v_s);
  raise notice 'OK 3: ni bloques vacíos ni de más, y si falla no cambia nada';
end $$;

-- 4. Copiar la semana copia el circuito; son independientes
select guardar_semana('{"nombre_grupo":"P14","fecha_inicio":"2026-01-12","fecha_fin":"2026-01-18","tipo_planificacion":"normal","numero_semana":2}', '{}', null,
                      '{"fecha_inicio":"2026-01-05","tipo_planificacion":"normal"}');
do $$ begin
  set constraints all immediate; set constraints all deferred;
  assert pg_temp.circuitos_de(pg_temp.sesion('2026-01-12')) = 'Fuerza (D,C)(A)', pg_temp.circuitos_de(pg_temp.sesion('2026-01-12'));
  assert (select count(*) from circuitos where nombre_circuito = 'Fuerza') = 2, 'no es una copia';
  assert not exists (select 1 from circuitos_tareas ct join tareas t using (id_tarea) join sesiones_circuitos sc using (id_circuito) where t.id_sesion <> sc.id_sesion), 'apunta a tareas de la otra sesión';
  raise notice 'OK 4: la copia tiene su propio circuito';
end $$;

-- 5. Borrar una sesión, o su semana, borra sus circuitos y nada más
delete from sesiones where id_sesion = pg_temp.sesion('2026-01-12');
do $$ begin
  set constraints all immediate; set constraints all deferred;
  assert pg_temp.circuitos_de(pg_temp.sesion('2026-01-05')) = 'Fuerza (D,C)(A)', 'tocó la otra sesión';
  assert (select count(*) from circuitos where nombre_circuito = 'Fuerza') = 1, 'quedó un circuito suelto';
end $$;

-- 6. El atleta lo ve pero no lo cambia; otro entrenador, ni verlo
select pg_temp.como('ana');
do $$ begin
  assert pg_temp.circuitos_de(pg_temp.sesion('2026-01-05')) = 'Fuerza (D,C)(A)', 'el atleta no lo ve';
  delete from circuitos;
  delete from circuitos_tareas;
  assert pg_temp.circuitos_de(pg_temp.sesion('2026-01-05')) = 'Fuerza (D,C)(A)', 'el atleta lo ha cambiado';
end $$;
select pg_temp.como('otro');
do $$ begin
  assert (select count(*) from circuitos) = 0 and (select count(*) from circuitos_tareas) = 0, 'otro entrenador lo ve';
end $$;

select pg_temp.como('ent');
delete from semanas where nombre_grupo = 'P14';
reset role;
do $$ begin
  set constraints all immediate;
  assert (select count(*) from circuitos where dni_entrenador = '91400001X') = 0, 'quedó un circuito suelto al borrar la semana';
  raise notice 'OK 5: los circuitos se van con su sesión';
  raise notice 'OK 6: cada uno ve y cambia lo que le toca';
  assert not has_function_privilege('anon', 'public.crear_sesion(jsonb, jsonb, jsonb)', 'execute')
     and not has_function_privilege('anon', 'public.editar_sesion(uuid, jsonb, jsonb, jsonb)', 'execute')
     and has_function_privilege('authenticated', 'public.editar_sesion(uuid, jsonb, jsonb, jsonb)', 'execute'), 'permisos mal';
  raise notice 'OK 7: solo con la sesión iniciada';
end $$;

rollback;
