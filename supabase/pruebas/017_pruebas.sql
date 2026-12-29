-- =====================================================================
-- Pruebas de 017_solicitudes_de_inscripcion.sql
--
-- Cómo repetirlas en Supabase (no deja nada guardado):
--   SQL Editor → pegar este archivo entero → Run.
--   Cada prueba que pasa escribe "OK …"; al final, rollback.
-- =====================================================================
begin;

create temporary table u (alias text primary key, id uuid default gen_random_uuid(), dni text);
insert into u (alias, dni) values ('ent','91700001H'), ('otro','91700002L'), ('ana','91700003C'), ('leo','91700004K'), ('ajena','91700005E');
grant select on u to authenticated;

create function pg_temp.registrar(p_alias text, p_datos jsonb) returns void language sql as $$
  insert into auth.users (id, email, raw_user_meta_data)
  select id, alias || '@prueba17.cronos', jsonb_build_object('origen','registro_cronos','dni',dni,'nombre_apellidos','Prueba ' || alias,
         'fecha_nacimiento','1995-01-01','acepta_terminos',true,'version_textos','v2') || p_datos
  from u where alias = p_alias;
$$;
create function pg_temp.como(p_alias text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select id from u where alias = p_alias), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
-- Ids cortos: pg_temp.x(1) → c7c7c7c7-…-000000000001
create function pg_temp.x(n integer) returns uuid language sql immutable as $$ select ('c7c7c7c7-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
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
insert into grupos_entrenamiento (nombre_grupo, dni_entrenador) values ('P17', '91700001H'), ('P17 AJENO', '91700002L');
insert into codigos_invitacion (codigo, rol, nombre_grupo, usos_maximos) values ('PRUEBA17ATL', 'atleta', 'P17', 5), ('PRUEBA17AJE', 'atleta', 'P17 AJENO', 5);
select pg_temp.registrar('ana', '{"rol":"atleta","codigo":"PRUEBA17ATL"}');
select pg_temp.registrar('leo', '{"rol":"atleta","codigo":"PRUEBA17ATL"}');
select pg_temp.registrar('ajena', '{"rol":"atleta","codigo":"PRUEBA17AJE"}');

select pg_temp.como('ent');
insert into competiciones (id_competicion, dni_entrenador, nombre_competicion, temporada, oferta_bus, fecha_limite_inscripcion) values
  (pg_temp.x(1), '91700001H', 'Liga', '2026', true, (now() at time zone 'Europe/Madrid')::date), (pg_temp.x(2), '91700001H', 'Cross', '2026', false, (now() at time zone 'Europe/Madrid')::date - 1);
insert into pruebas (id_prueba, dni_entrenador, nombre_prueba) values (pg_temp.x(10), '91700001H', '1500 m AL'), (pg_temp.x(11), '91700001H', '800 m AL');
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

create function pg_temp.solicitudes() returns text language sql as $$
  select string_agg(u.alias || ' ' || s.estado || ' ' || s.bus_equipo || '/' || s.alojamiento || ' «' || s.mensaje || '» ' ||
    (select count(*) from solicitudes_inscripcion_pruebas p where p.id_solicitud = s.id_solicitud), ' | ' order by u.alias, s.estado)
  from solicitudes_inscripcion s join u on u.dni = s.dni_atleta;
$$;

-- 1. Fuera de plazo pide plaza, y no queda inscrito
select pg_temp.como('ent');
update competiciones set oferta_bus = true where id_competicion = pg_temp.x(2);
select pg_temp.como('ana');
select solicitar_inscripcion(pg_temp.x(2), true, true, '  Se me pasó  ', array[pg_temp.x(23)]);
do $$ begin
  assert pg_temp.solicitudes() = 'ana pendiente si/no ofertado «Se me pasó» 1', pg_temp.solicitudes();
  assert (select count(*) = 0 from atletas_competiciones), 'ya está inscrita';
  raise notice 'OK 1: pide plaza fuera de plazo y queda pendiente';
end $$;

-- 2. Lo que no puede
select pg_temp.falla(format('select solicitar_inscripcion(%L, true, true, %L, array[%L]::uuid[])', pg_temp.x(2), '', pg_temp.x(23)), 'CRONOS_YA_SOLICITADA');
select pg_temp.falla(format('select solicitar_inscripcion(%L, true, true, %L, array[%L]::uuid[])', pg_temp.x(1), '', pg_temp.x(21)), 'CRONOS_PLAZO_ABIERTO');
select pg_temp.como('leo');
select pg_temp.falla(format('select solicitar_inscripcion(%L, true, true, %L, array[%L]::uuid[])', pg_temp.x(2), '', pg_temp.x(21)), 'CRONOS_PRUEBA_DE_OTRA_COMPETICION');
select pg_temp.falla(format('select solicitar_inscripcion(%L, true, true, null, null)', pg_temp.x(2)), 'CRONOS_FALTA_PRUEBA');
select pg_temp.como('ent');
update competiciones set fecha_inicio = '2020-01-01', fecha_fin = '2020-01-01' where id_competicion = pg_temp.x(2);
select pg_temp.falla(format('select solicitar_inscripcion(%L, true, true, %L, array[%L]::uuid[])', pg_temp.x(2), '', pg_temp.x(23)), 'CRONOS_SOLO_ATLETAS');
select pg_temp.como('leo');
select pg_temp.falla(format('select solicitar_inscripcion(%L, true, true, %L, array[%L]::uuid[])', pg_temp.x(2), '', pg_temp.x(23)), 'CRONOS_COMPETICION_PASADA');
select pg_temp.como('ent');
update competiciones set fecha_inicio = null, fecha_fin = null where id_competicion = pg_temp.x(2);
do $$ begin raise notice 'OK 2: ni repetida, ni en plazo, ni ya pasada, ni con pruebas de otra'; end $$;

-- 3. Cada uno ve lo suyo, y el atleta no se acepta a sí mismo
select pg_temp.como('leo');
do $$ begin
  assert pg_temp.solicitudes() is null and (select count(*) = 0 from solicitudes_inscripcion_pruebas), 'leo ve la de ana';
end $$;
select pg_temp.falla(format('select anular_mi_solicitud(%L)', gen_random_uuid()), 'CRONOS_SOLICITUD_NO_ENCONTRADA');
select pg_temp.como('ana');
do $$ declare n integer; begin
  update solicitudes_inscripcion set estado = 'aceptada'; get diagnostics n = row_count; assert n = 0, 'se acepta sola';
  begin
    insert into solicitudes_inscripcion (dni_atleta, id_competicion, bus_equipo, alojamiento) values ('91700003C', pg_temp.x(1), 'no', 'no');
    raise exception 'ha dejado';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.como('otro');
do $$ declare n integer; begin
  update solicitudes_inscripcion set estado = 'rechazada'; get diagnostics n = row_count; assert n = 0, 'otro entrenador responde';
  assert pg_temp.solicitudes() is null, 'otro entrenador la ve';
  raise notice 'OK 3: la ven el atleta y su entrenador, y solo responde el entrenador';
end $$;

-- 4. Rechazar, y volver a pedir
select pg_temp.como('ent');
update solicitudes_inscripcion set estado = 'rechazada' where estado = 'pendiente';
select pg_temp.como('ana');
select solicitar_inscripcion(pg_temp.x(2), false, false, null, array[pg_temp.x(23)]);
do $$ begin
  assert pg_temp.solicitudes() = 'ana pendiente no/no ofertado «» 1 | ana rechazada si/no ofertado «Se me pasó» 1', pg_temp.solicitudes();
  raise notice 'OK 4: tras un rechazo puede pedirla otra vez';
end $$;

-- 5. Inscribirlo la acepta
select pg_temp.como('ent');
select guardar_inscripcion('91700003C', pg_temp.x(2), '{"dorsal":5}', array[pg_temp.x(23)]);
do $$ begin
  assert pg_temp.solicitudes() like 'ana aceptada%| ana rechazada%', pg_temp.solicitudes();
end $$;
select pg_temp.como('ana');
select pg_temp.falla(format('select solicitar_inscripcion(%L, true, true, %L, array[%L]::uuid[])', pg_temp.x(2), '', pg_temp.x(23)), 'CRONOS_YA_INSCRITO');
do $$ begin raise notice 'OK 5: inscribir al atleta acepta su solicitud'; end $$;

-- 6. Retirar la propia mientras está pendiente
select pg_temp.como('leo');
select anular_mi_solicitud(solicitar_inscripcion(pg_temp.x(2), false, false, 'x', array[pg_temp.x(23)]));
do $$ begin
  assert pg_temp.solicitudes() is null, 'no se ha retirado';
end $$;
select pg_temp.como('ana');
select pg_temp.falla(format('select anular_mi_solicitud(%L)', (select id_solicitud from solicitudes_inscripcion where estado = 'rechazada')), 'CRONOS_SOLICITUD_NO_ENCONTRADA');
do $$ begin raise notice 'OK 6: retira la suya mientras no tenga respuesta'; end $$;

-- 7. Permisos y borrado
reset role;
delete from competiciones where id_competicion = pg_temp.x(2);
do $$ begin
  assert pg_temp.solicitudes() is null, 'quedan restos';
  assert not has_table_privilege('anon', 'solicitudes_inscripcion', 'select') and not has_function_privilege('anon', 'solicitar_inscripcion(uuid, boolean, boolean, text, uuid[])', 'execute')
     and not has_function_privilege('anon', 'anular_mi_solicitud(uuid)', 'execute'), 'anon puede';
  assert (select bool_and(relrowsecurity) from pg_class where relname like 'solicitudes_inscripcion%' and relkind = 'r'), 'falta RLS';
  raise notice 'OK 7: sin sesión nada, y borrar la competición borra sus solicitudes';
end $$;

rollback;
