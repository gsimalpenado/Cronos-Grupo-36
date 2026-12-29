-- =====================================================================
-- Pruebas de 016_inscripcion_del_atleta.sql
--
-- Cómo repetirlas en Supabase (no deja nada guardado):
--   SQL Editor → pegar este archivo entero → Run.
--   Cada prueba que pasa escribe "OK …"; al final, rollback.
-- =====================================================================
begin;

create temporary table u (alias text primary key, id uuid default gen_random_uuid(), dni text);
insert into u (alias, dni) values ('ent','91600001H'), ('otro','91600002L'), ('ana','91600003C'), ('leo','91600004K'), ('ajena','91600005E');
grant select on u to authenticated;

create function pg_temp.registrar(p_alias text, p_datos jsonb) returns void language sql as $$
  insert into auth.users (id, email, raw_user_meta_data)
  select id, alias || '@prueba16.cronos', jsonb_build_object('origen','registro_cronos','dni',dni,'nombre_apellidos','Prueba ' || alias,
         'fecha_nacimiento','1995-01-01','acepta_terminos',true,'version_textos','v2') || p_datos
  from u where alias = p_alias;
$$;
create function pg_temp.como(p_alias text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select id from u where alias = p_alias), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
-- Ids cortos: pg_temp.x(1) → c6c6c6c6-…-000000000001
create function pg_temp.x(n integer) returns uuid language sql immutable as $$ select ('c6c6c6c6-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
-- "ana 12 si no: 1500=4:32#2, 800" de una competición
create function pg_temp.inscritos(p uuid) returns text language sql as $$
  select string_agg(u.alias || ' ' || coalesce(a.dorsal::text, '-') || ' ' || a.bus_equipo || '/' || a.alojamiento || ': ' ||
    coalesce((select string_agg(pc.nombre_prueba_competicion || coalesce('=' || i.resultado || '#' || i.puesto, ''), ', ' order by pc.nombre_prueba_competicion)
              from inscripciones_pruebas i join pruebas_competicion pc using (id_prueba_competicion)
              where i.dni_atleta = a.dni_atleta and pc.id_competicion = p), 'ninguna'), ' | ' order by u.alias)
  from atletas_competiciones a join u on u.dni = a.dni_atleta where a.id_competicion = p;
$$;

select pg_temp.registrar('ent', '{"rol":"entrenador"}');
select pg_temp.registrar('otro', '{"rol":"entrenador"}');
insert into grupos_entrenamiento (nombre_grupo, dni_entrenador) values ('P16', '91600001H'), ('P16 AJENO', '91600002L');
insert into codigos_invitacion (codigo, rol, nombre_grupo, usos_maximos) values ('PRUEBA16ATL', 'atleta', 'P16', 5), ('PRUEBA16AJE', 'atleta', 'P16 AJENO', 5);
select pg_temp.registrar('ana', '{"rol":"atleta","codigo":"PRUEBA16ATL"}');
select pg_temp.registrar('leo', '{"rol":"atleta","codigo":"PRUEBA16ATL"}');
select pg_temp.registrar('ajena', '{"rol":"atleta","codigo":"PRUEBA16AJE"}');

select pg_temp.como('ent');
insert into competiciones (id_competicion, dni_entrenador, nombre_competicion, temporada, oferta_bus, fecha_limite_inscripcion) values
  (pg_temp.x(1), '91600001H', 'Liga', '2026', true, (now() at time zone 'Europe/Madrid')::date), (pg_temp.x(2), '91600001H', 'Cross', '2026', false, (now() at time zone 'Europe/Madrid')::date - 1);
insert into pruebas (id_prueba, dni_entrenador, nombre_prueba) values (pg_temp.x(10), '91600001H', '1500 m AL'), (pg_temp.x(11), '91600001H', '800 m AL');
insert into pruebas_competicion (id_prueba_competicion, nombre_prueba_competicion, id_prueba, id_competicion) values
  (pg_temp.x(21), '1500', pg_temp.x(10), pg_temp.x(1)), (pg_temp.x(22), '800', pg_temp.x(11), pg_temp.x(1)), (pg_temp.x(23), 'cross', pg_temp.x(10), pg_temp.x(2));

-- Lo que tiene que dar error, con su nombre
create function pg_temp.falla(p_sql text, p_error text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'ha dejado: %', p_sql;
exception when others then
  if sqlerrm <> p_error then raise exception 'esperaba % y ha salido %', p_error, sqlerrm; end if;
end $$;

-- 1. El último día del plazo se inscribe él solo
select pg_temp.como('ana');
select inscribirme(pg_temp.x(1), true, true, array[pg_temp.x(21)]);
do $$ begin
  assert pg_temp.inscritos(pg_temp.x(1)) = 'ana - si/no ofertado: 1500', pg_temp.inscritos(pg_temp.x(1));
  raise notice 'OK 1: el atleta se inscribe solo, también el último día';
end $$;

-- 2. Cambia pruebas y bus; el dorsal que puso su entrenador se conserva
select pg_temp.como('ent');
update atletas_competiciones set dorsal = 77;
select pg_temp.como('ana');
select inscribirme(pg_temp.x(1), false, false, array[pg_temp.x(22), pg_temp.x(21)]);
do $$ begin
  assert pg_temp.inscritos(pg_temp.x(1)) = 'ana 77 no/no ofertado: 1500, 800', pg_temp.inscritos(pg_temp.x(1));
  raise notice 'OK 2: puede cambiar sus pruebas y el bus, sin perder el dorsal';
end $$;

-- 3. Lo que no puede
select pg_temp.falla(format('select inscribirme(%L, false, false, array[%L]::uuid[])', pg_temp.x(2), pg_temp.x(23)), 'CRONOS_PLAZO_CERRADO');
select pg_temp.falla(format('select inscribirme(%L, false, false, %L)', pg_temp.x(1), '{}'), 'CRONOS_FALTA_PRUEBA');
select pg_temp.falla(format('select inscribirme(%L, false, false, null)', pg_temp.x(1)), 'CRONOS_FALTA_PRUEBA');
select pg_temp.falla(format('select inscribirme(%L, false, false, array[%L]::uuid[])', pg_temp.x(1), pg_temp.x(23)), 'CRONOS_PRUEBA_DE_OTRA_COMPETICION');
do $$ begin raise notice 'OK 3: fuera de plazo, sin pruebas o con pruebas de otra competición no se guarda'; end $$;

-- 4. Las tablas siguen cerradas: ni dorsal ni resultado por su cuenta
do $$ declare n integer; begin
  update atletas_competiciones set dorsal = 1; get diagnostics n = row_count; assert n = 0, 'cambia el dorsal';
  update inscripciones_pruebas set resultado = '3:30'; get diagnostics n = row_count; assert n = 0, 'cambia el resultado';
  begin
    insert into atletas_competiciones (dni_atleta, id_competicion) values ('91600004K', pg_temp.x(1));
    raise exception 'ha dejado';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 4: no puede ponerse dorsal ni resultado, ni apuntar a otro';
end $$;

-- 5. Con un resultado ya no se puede borrar de esa prueba
select pg_temp.como('ent');
update inscripciones_pruebas set resultado = '4:32', puesto = 2 where id_prueba_competicion = pg_temp.x(21);
select pg_temp.como('ana');
select pg_temp.falla(format('select anular_mi_inscripcion(%L)', pg_temp.x(1)), 'CRONOS_YA_TIENE_RESULTADO');
select pg_temp.falla(format('select inscribirme(%L, false, false, array[%L]::uuid[])', pg_temp.x(1), pg_temp.x(22)), 'CRONOS_YA_TIENE_RESULTADO');
select inscribirme(pg_temp.x(1), true, false, array[pg_temp.x(21)]);
do $$ begin
  assert (select resultado = '4:32' from inscripciones_pruebas where id_prueba_competicion = pg_temp.x(21)), 'se ha perdido el resultado';
  raise notice 'OK 5: un resultado no se pierde';
end $$;

-- 6. Anular: borra lo suyo y nada más
select pg_temp.como('leo');
select inscribirme(pg_temp.x(1), false, false, array[pg_temp.x(21)]);
select anular_mi_inscripcion(pg_temp.x(1));
select pg_temp.como('ent');
do $$ begin
  assert pg_temp.inscritos(pg_temp.x(1)) = 'ana 77 si/no ofertado: 1500=4:32#2', coalesce(pg_temp.inscritos(pg_temp.x(1)), 'nadie');
  raise notice 'OK 6: al anular se borra solo su inscripción';
end $$;

-- 7. Ni el entrenador, ni un atleta de otro, ni sin sesión
select pg_temp.falla(format('select inscribirme(%L, false, false, array[%L]::uuid[])', pg_temp.x(1), pg_temp.x(21)), 'CRONOS_SOLO_ATLETAS');
select pg_temp.como('ajena');
select pg_temp.falla(format('select inscribirme(%L, false, false, array[%L]::uuid[])', pg_temp.x(1), pg_temp.x(21)), 'CRONOS_COMPETICION_NO_ENCONTRADA');
do $$ begin
  assert not has_function_privilege('anon', 'inscribirme(uuid, boolean, boolean, uuid[])', 'execute') and not has_function_privilege('anon', 'anular_mi_inscripcion(uuid)', 'execute')
     and not has_function_privilege('authenticated', 'comprobar_mi_inscripcion(uuid)', 'execute'), 'sobran permisos';
  raise notice 'OK 7: solo atletas, y solo en competiciones de su entrenador';
end $$;

rollback;
