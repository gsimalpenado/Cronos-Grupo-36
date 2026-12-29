-- =====================================================================
-- Pruebas de 015_competiciones_del_entrenador.sql
--
-- Cómo repetirlas en Supabase (no deja nada guardado):
--   SQL Editor → pegar este archivo entero → Run.
--   Cada prueba que pasa escribe "OK …"; al final, rollback.
-- =====================================================================
begin;

create temporary table u (alias text primary key, id uuid default gen_random_uuid(), dni text);
insert into u (alias, dni) values ('ent','91500001H'), ('otro','91500002L'), ('ana','91500003C'), ('leo','91500004K'), ('ajena','91500005E');
grant select on u to authenticated;

create function pg_temp.registrar(p_alias text, p_datos jsonb) returns void language sql as $$
  insert into auth.users (id, email, raw_user_meta_data)
  select id, alias || '@prueba15.cronos', jsonb_build_object('origen','registro_cronos','dni',dni,'nombre_apellidos','Prueba ' || alias,
         'fecha_nacimiento','1995-01-01','acepta_terminos',true,'version_textos','v2') || p_datos
  from u where alias = p_alias;
$$;
create function pg_temp.como(p_alias text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select id from u where alias = p_alias), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
-- Ids cortos: pg_temp.x(1) → c5c5c5c5-…-000000000001
create function pg_temp.x(n integer) returns uuid language sql immutable as $$ select ('c5c5c5c5-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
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
insert into grupos_entrenamiento (nombre_grupo, dni_entrenador) values ('P15', '91500001H'), ('P15 AJENO', '91500002L');
insert into codigos_invitacion (codigo, rol, nombre_grupo, usos_maximos) values ('PRUEBA15ATL', 'atleta', 'P15', 5), ('PRUEBA15AJE', 'atleta', 'P15 AJENO', 5);
select pg_temp.registrar('ana', '{"rol":"atleta","codigo":"PRUEBA15ATL"}');
select pg_temp.registrar('leo', '{"rol":"atleta","codigo":"PRUEBA15ATL"}');
select pg_temp.registrar('ajena', '{"rol":"atleta","codigo":"PRUEBA15AJE"}');

select pg_temp.como('ent');
insert into competiciones (id_competicion, dni_entrenador, nombre_competicion, temporada, oferta_bus) values
  (pg_temp.x(1), '91500001H', 'Liga', '2026', true), (pg_temp.x(2), '91500001H', 'Cross', '2026', false);
insert into pruebas (id_prueba, dni_entrenador, nombre_prueba) values (pg_temp.x(10), '91500001H', '1500 m AL'), (pg_temp.x(11), '91500001H', '800 m AL');
insert into pruebas_competicion (id_prueba_competicion, nombre_prueba_competicion, id_prueba, id_competicion) values
  (pg_temp.x(21), '1500', pg_temp.x(10), pg_temp.x(1)), (pg_temp.x(22), '800', pg_temp.x(11), pg_temp.x(1)), (pg_temp.x(23), 'cross', pg_temp.x(10), pg_temp.x(2));

-- 1. Apuntar a un atleta con sus pruebas
select guardar_inscripcion('91500003C', pg_temp.x(1), '{"dorsal":12,"bus_equipo":"si","alojamiento":"si"}', array[pg_temp.x(21), pg_temp.x(22)]);
select guardar_inscripcion('91500004K', pg_temp.x(1), '{}', array[pg_temp.x(21)]);
do $$ begin
  assert (select not oferta_alojamiento from competiciones where id_competicion = pg_temp.x(1)), 'por defecto no se oferta';
  assert pg_temp.inscritos(pg_temp.x(1)) = 'ana 12 si/no ofertado: 1500, 800 | leo - no/no ofertado: 1500', pg_temp.inscritos(pg_temp.x(1));
  raise notice 'OK 1: se guarda con sus pruebas, y lo que no se oferta queda «no ofertado»';
end $$;

-- 2. Editar conserva los resultados de las pruebas que siguen
update inscripciones_pruebas set resultado = '4:32.10', puesto = 2 where dni_atleta = '91500003C' and id_prueba_competicion = pg_temp.x(21);
select guardar_inscripcion('91500003C', pg_temp.x(1), '{"dorsal":15,"bus_equipo":"no"}', array[pg_temp.x(21)]);
do $$ begin
  assert pg_temp.inscritos(pg_temp.x(1)) = 'ana 15 no/no ofertado: 1500=4:32.10#2 | leo - no/no ofertado: 1500', pg_temp.inscritos(pg_temp.x(1));
  raise notice 'OK 2: al editar, las pruebas que siguen conservan su resultado y las demás se quitan';
end $$;

-- 3. Cambiar lo que oferta la competición ajusta a sus atletas, y solo a los suyos
select guardar_inscripcion('91500003C', pg_temp.x(2), '{"bus_equipo":"si"}', array[pg_temp.x(23)]);
update competiciones set oferta_alojamiento = true, oferta_bus = false where id_competicion = pg_temp.x(1);
do $$ begin
  assert pg_temp.inscritos(pg_temp.x(1)) = 'ana 15 no ofertado/no: 1500=4:32.10#2 | leo - no ofertado/no: 1500', pg_temp.inscritos(pg_temp.x(1));
  assert pg_temp.inscritos(pg_temp.x(2)) = 'ana - no ofertado/no ofertado: cross', pg_temp.inscritos(pg_temp.x(2));
  raise notice 'OK 3: al cambiar la oferta se ajustan sus atletas';
end $$;

-- 4. Una prueba de otra competición no entra, y no queda nada a medias
do $$ begin
  begin
    perform guardar_inscripcion('91500003C', pg_temp.x(1), '{"dorsal":99}', array[pg_temp.x(21), pg_temp.x(23)]);
    raise exception 'ha dejado';
  exception when others then assert sqlerrm = 'CRONOS_PRUEBA_DE_OTRA_COMPETICION', sqlerrm; end;
  assert (select dorsal = 15 from atletas_competiciones where dni_atleta = '91500003C' and id_competicion = pg_temp.x(1)), 'ha quedado a medias';
  raise notice 'OK 4: las pruebas son siempre de esa competición, y es todo o nada';
end $$;

-- 5. Clasificación por equipos: crear, editar y quién puntúa
do $$
declare v uuid; begin
  v := guardar_clasificacion(null, jsonb_build_object('id_competicion', pg_temp.x(1), 'nombre_clasificacion', 'Gallego', 'categoria', 'Sub-23 F', 'puesto', 3),
    jsonb_build_array(jsonb_build_object('dni_atleta', '91500003C', 'id_prueba_competicion', pg_temp.x(21)), jsonb_build_object('dni_atleta', '91500004K', 'id_prueba_competicion', pg_temp.x(21))));
  assert (select count(*) = 2 from puntuaciones_equipo where id_clasificacion = v), 'no puntúan los dos';
  assert guardar_clasificacion(v, jsonb_build_object('id_competicion', pg_temp.x(1), 'nombre_clasificacion', 'Gallego', 'categoria', 'Sub-23 F', 'puesto', 1),
    jsonb_build_array(jsonb_build_object('dni_atleta', '91500003C', 'id_prueba_competicion', pg_temp.x(21)))) = v, 'ha creado otra';
  assert (select puesto = 1 from clasificaciones_equipos where id_clasificacion = v) and (select count(*) = 1 from puntuaciones_equipo where id_clasificacion = v), 'no se ha editado';
  begin
    perform guardar_clasificacion(null, jsonb_build_object('id_competicion', pg_temp.x(1), 'nombre_clasificacion', 'Vacía'), '[]');
    raise exception 'ha dejado';
  exception when others then assert sqlerrm = 'CRONOS_CLASIFICACION_SIN_ATLETAS', sqlerrm; end;
  raise notice 'OK 5: la clasificación se crea y se edita con quienes puntúan, y nunca vacía';
end $$;

-- 6. Para puntuar hay que estar inscrito en esa prueba; al quitarlo de la prueba deja de puntuar
do $$ begin
  begin
    perform guardar_clasificacion(null, jsonb_build_object('id_competicion', pg_temp.x(1), 'nombre_clasificacion', 'Mala'),
      jsonb_build_array(jsonb_build_object('dni_atleta', '91500004K', 'id_prueba_competicion', pg_temp.x(22))));
    set constraints all immediate;
    raise exception 'ha dejado';
  exception when foreign_key_violation then null; end;
  set constraints all deferred;
  perform guardar_inscripcion('91500003C', pg_temp.x(1), '{}', array[pg_temp.x(22)]);
  assert (select count(*) = 0 from puntuaciones_equipo), 'sigue puntuando con una prueba que ya no corre';
  raise notice 'OK 6: solo se puntúa con una prueba en la que se está inscrito';
end $$;

-- 7. El atleta lo ve pero no lo cambia; otro entrenador ni lo ve ni lo toca
select pg_temp.como('ana');
do $$ begin
  assert (select count(*) = 2 from competiciones) and (select count(*) = 3 from pruebas_competicion) and (select count(*) = 2 from atletas_competiciones), 'no ve lo suyo';
  begin
    perform guardar_inscripcion('91500003C', pg_temp.x(1), '{"dorsal":1}', array[pg_temp.x(21)]);
    raise exception 'ha dejado';
  exception when insufficient_privilege then null; end;
  update competiciones set oferta_bus = true;
  assert (select bool_and(not oferta_bus) from competiciones), 'el atleta ha cambiado la oferta';
  raise notice 'OK 7: el atleta consulta sus competiciones, sin poder cambiarlas';
end $$;
select pg_temp.como('otro');
do $$ begin
  assert (select count(*) = 0 from competiciones), 'otro entrenador las ve';
  begin
    perform guardar_inscripcion('91500005E', pg_temp.x(1), '{}', '{}');
    raise exception 'ha dejado';
  exception when insufficient_privilege then null; end;
  begin
    perform guardar_clasificacion(null, jsonb_build_object('id_competicion', pg_temp.x(1), 'nombre_clasificacion', 'X'),
      jsonb_build_array(jsonb_build_object('dni_atleta', '91500005E', 'id_prueba_competicion', pg_temp.x(21))));
    raise exception 'ha dejado';
  exception when others then assert sqlerrm <> 'ha dejado', 'ha creado una clasificación ajena'; end;
  raise notice 'OK 8: otro entrenador no apunta a nadie en competiciones ajenas';
end $$;

-- 9. Cambiar un DNI y borrar la competición arrastran todo
reset role;
do $$ begin
  perform guardar_clasificacion(null, jsonb_build_object('id_competicion', pg_temp.x(1), 'nombre_clasificacion', 'Otra'),
    jsonb_build_array(jsonb_build_object('dni_atleta', '91500004K', 'id_prueba_competicion', pg_temp.x(21))));
  update atletas set dni_atleta = '91500009D' where dni_atleta = '91500004K';
  set constraints all immediate;
  assert (select count(*) = 1 from puntuaciones_equipo where dni_atleta = '91500009D'), 'el cambio de DNI no llega';
  delete from competiciones where id_competicion = pg_temp.x(1);
  assert (select count(*) = 0 from puntuaciones_equipo p where p.dni_atleta like '915%')
     and (select count(*) = 1 from inscripciones_pruebas i where i.dni_atleta like '915%'), 'quedan restos';
  assert (select count(*) = 2 from pruebas where dni_entrenador = '91500001H'), 'se ha borrado el catálogo de pruebas';
  assert not has_function_privilege('anon', 'guardar_inscripcion(text, uuid, jsonb, uuid[])', 'execute')
     and not has_function_privilege('anon', 'guardar_clasificacion(uuid, jsonb, jsonb)', 'execute'), 'anon puede llamarlas';
  raise notice 'OK 9: el DNI se arrastra, borrar la competición no deja restos y anon no puede usar las funciones';
end $$;

rollback;
