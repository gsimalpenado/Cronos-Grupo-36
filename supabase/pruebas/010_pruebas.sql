-- =====================================================================
-- Pruebas de 010_ejercicios_categoria_e_indicaciones.sql
--
-- Cómo repetirlas en Supabase (no deja nada guardado):
--   SQL Editor → pegar este archivo entero → Run.
--   Cada prueba que pasa escribe "OK …"; al final, rollback.
-- =====================================================================
begin;

create temporary table u (alias text primary key, id uuid default gen_random_uuid(), dni text);
insert into u (alias, dni) values ('ent','91000001H'), ('otro','91000002L'), ('atl','91000003C');
grant select on u to authenticated;

create function pg_temp.registrar(p_alias text, p_datos jsonb) returns void language sql as $$
  insert into auth.users (id, email, raw_user_meta_data)
  select id, alias || '@prueba10.cronos', jsonb_build_object('origen','registro_cronos','dni',dni,'nombre_apellidos','Prueba ' || alias,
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
insert into grupos_entrenamiento (nombre_grupo, dni_entrenador) values ('PRUEBA10', '91000001H');
insert into codigos_invitacion (codigo, rol, nombre_grupo) values ('PRUEBA10ATL', 'atleta', 'PRUEBA10');
select pg_temp.registrar('atl', '{"rol":"atleta","codigo":"PRUEBA10ATL"}');

-- 1 y 2. El entrenador crea y edita ejercicios
select pg_temp.como('ent');
do $$ begin
  insert into ejercicios (id_ejercicio, dni_entrenador, nombre_ejercicio)
    values ('a1010101-0000-0000-0000-000000000001', '91000001H', 'comba');
  assert (select categoria = 'Sin categoría' and indicaciones is null from ejercicios
          where id_ejercicio = 'a1010101-0000-0000-0000-000000000001'), 'el valor por defecto no es el esperado';
  raise notice 'OK 1: un ejercicio sin categoría se guarda como «Sin categoría» (como hace Planificar)';

  update ejercicios set categoria = 'Pliometría', indicaciones = 'Apoyos de antepié.'
    where id_ejercicio = 'a1010101-0000-0000-0000-000000000001';
  assert (select categoria from ejercicios where id_ejercicio = 'a1010101-0000-0000-0000-000000000001') = 'Pliometría', 'no se editó';
  raise notice 'OK 2: el entrenador pone categoría e indicaciones a su ejercicio';

  begin
    insert into ejercicios (dni_entrenador, nombre_ejercicio, categoria) values ('91000001H', 'x', 'Natación');
    raise exception 'se guardó una categoría que no está en la lista';
  exception when check_violation then null; end;
  begin
    insert into ejercicios (dni_entrenador, nombre_ejercicio, categoria) values ('91000001H', 'x', null);
    raise exception 'se guardó una categoría vacía';
  exception when not_null_violation then null; end;
  raise notice 'OK 3: solo valen las categorías de la lista';
end $$;

-- 4. Su atleta los lee, pero no los cambia
select pg_temp.como('atl');
do $$ declare n integer; begin
  assert (select indicaciones from ejercicios where id_ejercicio = 'a1010101-0000-0000-0000-000000000001') = 'Apoyos de antepié.', 'el atleta no ve las indicaciones';
  update ejercicios set indicaciones = 'cambiado';
  get diagnostics n = row_count;
  assert n = 0, 'un atleta ha cambiado un ejercicio';
  raise notice 'OK 4: el atleta lee las indicaciones de su entrenador y no puede cambiarlas';
end $$;

-- 5. Otro entrenador ni los ve ni los toca
select pg_temp.como('otro');
do $$ declare n integer; begin
  assert not exists (select 1 from ejercicios where dni_entrenador = '91000001H'), 've ejercicios de otro entrenador';
  update ejercicios set categoria = 'Fuerza' where dni_entrenador = '91000001H';
  get diagnostics n = row_count;
  assert n = 0, 'ha cambiado un ejercicio de otro entrenador';
  delete from ejercicios where dni_entrenador = '91000001H';
  get diagnostics n = row_count;
  assert n = 0, 'ha borrado un ejercicio de otro entrenador';
  raise notice 'OK 5: otro entrenador no ve, no cambia y no borra ese ejercicio';
end $$;

-- 6. Un ejercicio en uso no se puede borrar; sin usar, sí
reset role;
insert into tests_1rm (dni_atleta, id_ejercicio, carga_kg, repeticiones)
  values ('91000003C', 'a1010101-0000-0000-0000-000000000001', 50, 3);
select pg_temp.como('ent');
do $$ declare n integer; begin
  begin
    delete from ejercicios where id_ejercicio = 'a1010101-0000-0000-0000-000000000001';
    raise exception 'se borró un ejercicio que se usa en un test';
  exception when foreign_key_violation then null; end;
  delete from tests_1rm where id_ejercicio = 'a1010101-0000-0000-0000-000000000001';
  delete from ejercicios where id_ejercicio = 'a1010101-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  assert n = 1, 'no se pudo borrar un ejercicio sin usar';
  raise notice 'OK 6: un ejercicio en uso no se borra; sin usar, sí';
end $$;

rollback;
