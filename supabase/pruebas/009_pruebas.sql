-- =====================================================================
-- Pruebas de 009_crear_sesion.sql
--
-- Cómo repetirlas en Supabase (no deja nada guardado):
--   SQL Editor → pegar este archivo entero → Run.
--   Cada prueba que pasa escribe "OK …"; al final, rollback.
-- La regla "toda sesión tiene tareas" se comprueba al final de la
-- operación; aquí se fuerza con "set constraints all immediate".
-- =====================================================================
begin;

create temporary table u (alias text primary key, id uuid default gen_random_uuid(), dni text);
insert into u (alias, dni) values ('ent','99000001H'), ('otro','99000002L'), ('atl','99000003C');
grant select on u to authenticated;

create function pg_temp.registrar(p_alias text, p_datos jsonb) returns void language sql as $$
  insert into auth.users (id, email, raw_user_meta_data)
  select id, alias || '@prueba9.cronos', jsonb_build_object('origen','registro_cronos','dni',dni,'nombre_apellidos','Prueba ' || alias,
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
insert into grupos_entrenamiento (nombre_grupo, dni_entrenador) values ('PRUEBA9', '99000001H'), ('PRUEBA9 OTRO', '99000002L');
insert into codigos_invitacion (codigo, rol, nombre_grupo) values ('PRUEBA9ATL', 'atleta', 'PRUEBA9');
select pg_temp.registrar('atl', '{"rol":"atleta","codigo":"PRUEBA9ATL"}');
insert into semanas (fecha_inicio, tipo_planificacion, nombre_grupo, numero_semana, fecha_fin)
  values ('2026-12-14', 'normal', 'PRUEBA9', 1, '2026-12-20'), ('2026-12-14', 'normal', 'PRUEBA9 OTRO', 1, '2026-12-20');
insert into ejercicios (id_ejercicio, dni_entrenador, nombre_ejercicio) values
  ('a9a9a9a9-0000-0000-0000-000000000001', '99000001H', 'carrera'),
  ('a9a9a9a9-0000-0000-0000-000000000002', '99000002L', 'sentadilla');
create temporary table resultado (id uuid);
grant all on resultado to authenticated;

-- 1. El entrenador crea una sesión con 2 tareas y sus parámetros
select pg_temp.como('ent');
insert into resultado select crear_sesion(
  '{"nombre_grupo":"PRUEBA9","fecha_inicio":"2026-12-14","tipo_planificacion":"normal",
    "nombre_sesion":"Series PRUEBA9","fecha":"2026-12-15","hora":"18:00","tipo_sesion":"series","volumen_km":6}',
  '[{"nombre_tarea":"Calentamiento","ejercicios":["a9a9a9a9-0000-0000-0000-000000000001"],"parte_sesion":"calentamiento","km":2.25,"porcentaje_vam":70},
    {"nombre_tarea":"400 m","ejercicios":["a9a9a9a9-0000-0000-0000-000000000001"],"parte_sesion":"parte principal","repeticiones":6,
     "km":0.4,"porcentaje_vam":105.5,"duracion_descanso":"00:01:30"}]');
do $$ begin
  set constraints all immediate;
  assert (select count(*) from tareas t join resultado r on t.id_sesion = r.id) = 2, 'no se guardaron las 2 tareas';
  assert (select count(*) from tareas_km k join tareas t using (id_tarea) join resultado r on t.id_sesion = r.id) = 2, 'faltan los km';
  assert exists (select 1 from parametros_espaciales where km = 2.25), 'no se añadió el valor nuevo de km';
  assert exists (select 1 from tareas_descansos), 'falta el descanso';
  raise notice 'OK 1: el entrenador guarda una sesión con sus tareas y parámetros (y los valores nuevos se añaden)';
end $$;
set constraints all deferred;

-- 2. Sin tareas no se guarda
do $$ begin
  begin
    perform crear_sesion('{"nombre_grupo":"PRUEBA9","fecha_inicio":"2026-12-14","tipo_planificacion":"normal","nombre_sesion":"Vacía"}', '[]');
    raise exception 'se guardó una sesión sin tareas';
  exception when others then
    if sqlerrm not like '%CRONOS_SESION_SIN_TAREAS%' then raise; end if;
  end;
  raise notice 'OK 2: una sesión sin tareas no se guarda';
end $$;

-- 3. Si una tarea falla, no se guarda nada (ni la sesión)
do $$ begin
  begin
    perform crear_sesion('{"nombre_grupo":"PRUEBA9","fecha_inicio":"2026-12-14","tipo_planificacion":"normal","nombre_sesion":"A medias"}',
      '[{"nombre_tarea":"Bien","ejercicios":["a9a9a9a9-0000-0000-0000-000000000001"]},{"nombre_tarea":"Sin ejercicio"}]');
    raise exception 'se guardó una tarea sin ejercicio';
  exception when others then
    if sqlerrm not like '%CRONOS_TAREA_SIN_EJERCICIOS%' then raise; end if;
  end;
  assert not exists (select 1 from sesiones where nombre_sesion = 'A medias'), 'quedó la sesión a medias';
  raise notice 'OK 3: si una tarea falla, no se guarda nada';
end $$;

-- 4. No puede usar ejercicios de otro entrenador
do $$ begin
  begin
    perform crear_sesion('{"nombre_grupo":"PRUEBA9","fecha_inicio":"2026-12-14","tipo_planificacion":"normal","nombre_sesion":"Ajena"}',
      '[{"nombre_tarea":"Sentadilla","ejercicios":["a9a9a9a9-0000-0000-0000-000000000002"]}]');
    raise exception 'usó un ejercicio de otro entrenador';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 4: no puede usar ejercicios de otro entrenador';
end $$;
reset role;

-- 5. Otro entrenador no puede crear sesiones en un grupo que no es suyo
select pg_temp.como('otro');
do $$ begin
  begin
    perform crear_sesion('{"nombre_grupo":"PRUEBA9","fecha_inicio":"2026-12-14","tipo_planificacion":"normal","nombre_sesion":"Intrusa"}',
      '[{"nombre_tarea":"Sentadilla","ejercicios":["a9a9a9a9-0000-0000-0000-000000000002"]}]');
    raise exception 'creó una sesión en un grupo ajeno';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 5: otro entrenador no puede crear sesiones en tu grupo';
end $$;
reset role;

-- 6. Un atleta no puede crear sesiones
select pg_temp.como('atl');
do $$ begin
  begin
    perform crear_sesion('{"nombre_grupo":"PRUEBA9","fecha_inicio":"2026-12-14","tipo_planificacion":"normal","nombre_sesion":"Del atleta"}',
      '[{"nombre_tarea":"Carrera","ejercicios":["a9a9a9a9-0000-0000-0000-000000000001"]}]');
    raise exception 'un atleta creó una sesión';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 6: un atleta no puede crear sesiones';
end $$;
reset role;

-- 7. Sin sesión iniciada no se puede ni llamar
do $$ begin
  assert not has_function_privilege('anon', 'public.crear_sesion(jsonb, jsonb, jsonb)', 'execute'), 'anon puede usarla';
  raise notice 'OK 7: sin iniciar sesión no se puede usar';
end $$;

rollback;
