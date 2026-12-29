-- =====================================================================
-- Pruebas de 018_convocatorias_de_test.sql
--
-- Cómo repetirlas en Supabase (no deja nada guardado):
--   SQL Editor → pegar este archivo entero → Run.
--   Cada prueba que pasa escribe "OK …"; al final, rollback.
-- =====================================================================
begin;

create temporary table u (alias text primary key, id uuid default gen_random_uuid(), dni text);
insert into u (alias, dni) values ('ent','91800001H'), ('otro','91800002L'), ('ana','91800003C'), ('leo','91800004K'), ('ajena','91800005E');
grant select on u to authenticated;

create function pg_temp.registrar(p_alias text, p_datos jsonb) returns void language sql as $$
  insert into auth.users (id, email, raw_user_meta_data)
  select id, alias || '@prueba18.cronos', jsonb_build_object('origen','registro_cronos','dni',dni,'nombre_apellidos','Prueba ' || alias,
         'fecha_nacimiento','1995-01-01','acepta_terminos',true,'version_textos','v2') || p_datos
  from u where alias = p_alias;
$$;
create function pg_temp.como(p_alias text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select id from u where alias = p_alias), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
-- Ids cortos: pg_temp.x(1) → c8c8c8c8-…-000000000001
create function pg_temp.x(n integer) returns uuid language sql immutable as $$ select ('c8c8c8c8-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
select pg_temp.registrar('ent', '{"rol":"entrenador"}');
select pg_temp.registrar('otro', '{"rol":"entrenador"}');
insert into grupos_entrenamiento (nombre_grupo, dni_entrenador) values ('P18', '91800001H'), ('P18 AJENO', '91800002L');
insert into codigos_invitacion (codigo, rol, nombre_grupo, usos_maximos) values ('PRUEBA18ATL', 'atleta', 'P18', 5), ('PRUEBA18AJE', 'atleta', 'P18 AJENO', 5);
select pg_temp.registrar('ana', '{"rol":"atleta","codigo":"PRUEBA18ATL"}');
select pg_temp.registrar('leo', '{"rol":"atleta","codigo":"PRUEBA18ATL"}');
select pg_temp.registrar('ajena', '{"rol":"atleta","codigo":"PRUEBA18AJE"}');

-- Lo que tiene que dar error, con su nombre
create function pg_temp.falla(p_sql text, p_error text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'ha dejado: %', p_sql;
exception when others then
  if sqlerrm <> p_error then raise exception 'esperaba % y ha salido %', p_error, sqlerrm; end if;
end $$;

create function pg_temp.hoy(n integer default 0) returns date language sql as $$ select (now() at time zone 'Europe/Madrid')::date + n $$;
-- Lo que ve quien pregunta: "+3 VAM ana,leo | +5 1RM sentadilla ana"
create function pg_temp.programados() returns text language sql as $$
  select string_agg(to_char(c.fecha - pg_temp.hoy(), 'FMSG990') || ' ' || c.tipo || coalesce(' ' || j.nombre_ejercicio, '') || ' ' ||
    coalesce((select string_agg(u.alias, ',' order by u.alias) from atletas_convocatorias a join u on u.dni = a.dni_atleta where a.id_convocatoria = c.id_convocatoria), '-'),
    ' | ' order by c.fecha, c.tipo)
  from convocatorias_test c left join convocatorias_ejercicio e using (id_convocatoria) left join ejercicios j using (id_ejercicio);
$$;
create function pg_temp.la(p_tipo text) returns uuid language sql as $$ select id_convocatoria from convocatorias_test where tipo = p_tipo limit 1 $$;

select pg_temp.como('otro');
insert into ejercicios (id_ejercicio, dni_entrenador, nombre_ejercicio) values (pg_temp.x(2), '91800002L', 'ajeno');
select pg_temp.como('ent');
insert into ejercicios (id_ejercicio, dni_entrenador, nombre_ejercicio) values (pg_temp.x(1), '91800001H', 'sentadilla');

-- 1. Programar un test VAM y uno de 1RM
select guardar_convocatoria(null, 'VAM', pg_temp.hoy(3), null, array['91800003C']);
select guardar_convocatoria(null, '1RM', pg_temp.hoy(5), pg_temp.x(1), array['91800003C', '91800004K', '91800004K']);
do $$ begin
  assert pg_temp.programados() = '+3 VAM ana | +5 1RM sentadilla ana,leo', pg_temp.programados();
  raise notice 'OK 1: programa los dos tests';
end $$;

-- 2. Uno igual el mismo día se junta con el que ya había
select guardar_convocatoria(null, 'VAM', pg_temp.hoy(3), null, array['91800004K']);
do $$ begin
  assert pg_temp.programados() = '+3 VAM ana,leo | +5 1RM sentadilla ana,leo', pg_temp.programados();
  raise notice 'OK 2: el mismo test en la misma fecha sale una sola vez';
end $$;

-- 3. Cambiar fecha y atletas; mover encima de otro igual los junta
select guardar_convocatoria(pg_temp.la('VAM'), null, pg_temp.hoy(4), null, array['91800003C']);
do $$ begin assert pg_temp.programados() = '+4 VAM ana | +5 1RM sentadilla ana,leo', pg_temp.programados(); end $$;
select guardar_convocatoria(null, 'VAM', pg_temp.hoy(6), null, array['91800004K']);
select guardar_convocatoria((select id_convocatoria from convocatorias_test where fecha = pg_temp.hoy(6)), null, pg_temp.hoy(4), null, array['91800004K']);
do $$ begin
  assert pg_temp.programados() = '+4 VAM ana,leo | +5 1RM sentadilla ana,leo', pg_temp.programados();
  raise notice 'OK 3: cambia la fecha y los atletas';
end $$;

-- 4. Lo que no se puede
select pg_temp.falla('select guardar_convocatoria(null, ''VAM'', pg_temp.hoy(-1), null, array[''91800003C''])', 'CRONOS_FECHA_PASADA');
select pg_temp.falla('select guardar_convocatoria(null, ''VAM'', null, null, array[''91800003C''])', 'CRONOS_FECHA_PASADA');
select pg_temp.falla('select guardar_convocatoria(null, ''VAM'', pg_temp.hoy(), null, ''{}'')', 'CRONOS_CONVOCATORIA_SIN_ATLETAS');
select pg_temp.falla('select guardar_convocatoria(gen_random_uuid(), null, pg_temp.hoy(), null, array[''91800003C''])', 'CRONOS_CONVOCATORIA_NO_ENCONTRADA');
select pg_temp.falla('select guardar_convocatoria(null, ''1RM'', pg_temp.hoy(), null, array[''91800003C'']); set constraints all immediate', 'CRONOS_CONVOCATORIA_EJERCICIO');
set constraints all deferred;
select pg_temp.falla('select guardar_convocatoria(null, ''VAM'', pg_temp.hoy(), pg_temp.x(1), array[''91800003C'']); set constraints all immediate', 'CRONOS_CONVOCATORIA_EJERCICIO');
set constraints all deferred;
select pg_temp.falla('insert into convocatorias_test (dni_entrenador, tipo, fecha) values (''91800001H'', ''VAM'', now()); set constraints all immediate', 'CRONOS_CONVOCATORIA_SIN_ATLETAS');
set constraints all deferred;
do $$ begin
  begin
    perform guardar_convocatoria(null, 'VAM', pg_temp.hoy(9), null, array['91800005E']); raise exception 'convoca a una atleta ajena';
  exception when insufficient_privilege then null; end;
  begin
    perform guardar_convocatoria(null, '1RM', pg_temp.hoy(9), pg_temp.x(2), array['91800003C']); raise exception 'usa un ejercicio ajeno';
  exception when insufficient_privilege then null; end;
  begin
    delete from ejercicios where id_ejercicio = pg_temp.x(1); raise exception 'borra un ejercicio en uso';
  exception when foreign_key_violation then null; end;
  raise notice 'OK 4: ni en el pasado, ni sin atletas, ni con atletas o ejercicios de otro entrenador';
end $$;

-- 5. Cada uno ve lo suyo
select pg_temp.como('ana');
do $$ declare n integer; begin
  assert pg_temp.programados() = '+4 VAM ana | +5 1RM sentadilla ana', pg_temp.programados();
  delete from convocatorias_test; get diagnostics n = row_count; assert n = 0, 'la atleta la borra';
  delete from atletas_convocatorias; get diagnostics n = row_count; assert n = 0, 'la atleta se quita';
  begin
    perform guardar_convocatoria(null, 'VAM', pg_temp.hoy(9), null, array['91800003C']); raise exception 'la atleta programa';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.falla(format('select guardar_convocatoria(%L, null, pg_temp.hoy(9), null, array[''91800003C''])', pg_temp.la('VAM')), 'CRONOS_CONVOCATORIA_NO_ENCONTRADA');
select pg_temp.como('ajena');
do $$ begin assert pg_temp.programados() is null, 'una atleta ajena lo ve'; end $$;
select pg_temp.como('otro');
do $$ declare n integer; begin
  assert pg_temp.programados() is null, 'otro entrenador lo ve';
  update convocatorias_test set fecha = '2030-01-01'; get diagnostics n = row_count; assert n = 0, 'otro entrenador lo cambia';
  raise notice 'OK 5: el atleta ve las suyas, sin sus compañeros, y solo las gestiona su entrenador';
end $$;

-- 6. Apuntar el resultado saca al atleta, y sin atletas se borra
select pg_temp.como('ent');
select guardar_tests('VAM', jsonb_build_array(jsonb_build_object('dni_atleta', '91800003C', 'fecha', pg_temp.hoy(), 'velocidad_ultimo_nivel', 17, 'segundos_aguantados', 45)), pg_temp.la('VAM'));
do $$ begin
  assert pg_temp.programados() = '+4 VAM leo | +5 1RM sentadilla ana,leo', pg_temp.programados();
  assert (select vam = 17.38 from tests_vam where dni_atleta = '91800003C'), 'no se ha guardado';
end $$;
-- sin decir la convocatoria y otro día: se guarda y sigue convocado; el mismo día: sale
select guardar_tests('VAM', jsonb_build_array(jsonb_build_object('dni_atleta', '91800004K', 'fecha', pg_temp.hoy(), 'velocidad_ultimo_nivel', 15, 'segundos_aguantados', 0)));
do $$ begin assert pg_temp.programados() like '+4 VAM leo |%', pg_temp.programados(); end $$;
select guardar_tests('VAM', jsonb_build_array(jsonb_build_object('dni_atleta', '91800004K', 'fecha', pg_temp.hoy(4), 'velocidad_ultimo_nivel', 15, 'segundos_aguantados', 0)));
select guardar_tests('1RM', jsonb_build_array(jsonb_build_object('dni_atleta', '91800003C', 'fecha', pg_temp.hoy(5), 'id_ejercicio', pg_temp.x(1), 'carga_kg', 100, 'repeticiones', 5)));
do $$ begin
  assert pg_temp.programados() = '+5 1RM sentadilla leo', pg_temp.programados();
  assert (select valor_1rm = 116.5 from tests_1rm where dni_atleta = '91800003C'), 'no se ha guardado el 1RM';
end $$;
select pg_temp.falla('select guardar_tests(''otro'', ''[]'')', 'CRONOS_TIPO_DE_TEST');
do $$ begin
  begin
    perform guardar_tests('VAM', '[{"dni_atleta":"91800005E","fecha":"2026-01-01","velocidad_ultimo_nivel":15,"segundos_aguantados":0}]'); raise exception 'apunta a una ajena';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 6: al apuntar el resultado sale de la convocatoria, y vacía se borra';
end $$;

-- 7. Cambiar de grupo: con el mismo entrenador sigue; con otro, sale
reset role;
insert into grupos_entrenamiento (nombre_grupo, dni_entrenador) values ('P18 B', '91800001H');
update atletas set nombre_grupo = 'P18 B' where dni_atleta = '91800004K';
do $$ begin assert pg_temp.programados() like '%sentadilla leo%', pg_temp.programados(); end $$;
update atletas set nombre_grupo = 'P18 AJENO' where dni_atleta = '91800004K';
do $$ begin
  assert not exists (select 1 from convocatorias_test where dni_entrenador = '91800001H'), 'sigue convocado';
  raise notice 'OK 7: al irse con otro entrenador deja sus convocatorias';
end $$;

-- 8. Permisos, y nada queda a medias
set constraints all immediate;
do $$ begin
  assert (select bool_and(relrowsecurity) from pg_class where relname in ('convocatorias_test', 'convocatorias_ejercicio', 'atletas_convocatorias')), 'falta RLS';
  assert not has_table_privilege('anon', 'convocatorias_test', 'select') and not has_table_privilege('anon', 'atletas_convocatorias', 'select')
     and not has_function_privilege('anon', 'guardar_convocatoria(uuid, text, date, uuid, text[])', 'execute')
     and not has_function_privilege('anon', 'guardar_tests(text, jsonb, uuid)', 'execute')
     and not has_function_privilege('authenticated', 'comprobar_convocatoria()', 'execute'), 'permisos de más';
  raise notice 'OK 8: sin sesión nada';
end $$;

rollback;
