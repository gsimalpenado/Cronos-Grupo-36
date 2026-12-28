-- =====================================================================
-- Pruebas de 012_semanas_al_entrar_en_un_grupo.sql
--
-- Cómo repetirlas en Supabase (no deja nada guardado):
--   SQL Editor → pegar este archivo entero → Run.
--   Cada prueba que pasa escribe "OK …"; al final, rollback.
-- =====================================================================
begin;

create temporary table u (alias text primary key, id uuid default gen_random_uuid(), dni text);
insert into u (alias, dni) values ('ent','91200001H'), ('otro','91200002L'), ('atl','91200003C');
grant select on u to authenticated;

create function pg_temp.registrar(p_alias text, p_datos jsonb) returns void language sql as $$
  insert into auth.users (id, email, raw_user_meta_data)
  select id, alias || '@prueba12.cronos', jsonb_build_object('origen','registro_cronos','dni',dni,'nombre_apellidos','Prueba ' || alias,
         'fecha_nacimiento','1995-01-01','acepta_terminos',true,'version_textos','v2') || p_datos
  from u where alias = p_alias;
$$;
create function pg_temp.como(p_alias text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select id from u where alias = p_alias), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
-- Semanas que sigue la atleta: "P12 A:normal+0 …" (+0 = esta semana, -7 = la pasada)
create function pg_temp.sigue() returns text language sql as $$
  select coalesce(string_agg(nombre_grupo || ':' || tipo_planificacion || (case when d >= 0 then '+' else '' end) || d, ' ' order by d, tipo_planificacion), 'nada')
  from (select *, fecha_inicio - date_trunc('week', now() at time zone 'Europe/Madrid')::date as d
        from atletas_semanas where dni_atleta = '91200003C') x;
$$;

select pg_temp.registrar('ent', '{"rol":"entrenador"}');
select pg_temp.registrar('otro', '{"rol":"entrenador"}');
insert into grupos_entrenamiento (nombre_grupo, dni_entrenador) values ('P12 A', '91200001H'), ('P12 B', '91200001H'), ('P12 AJENO', '91200002L');
insert into codigos_invitacion (codigo, rol, nombre_grupo) values ('PRUEBA12ATL', 'atleta', 'P12 A');
-- A y B: semana pasada, esta y la siguiente. B tiene además «lesionados» la semana siguiente.
insert into semanas (fecha_inicio, tipo_planificacion, nombre_grupo, numero_semana, fecha_fin)
  select lunes + d, tipo, g, 1, lunes + d + 6
  from (select date_trunc('week', now() at time zone 'Europe/Madrid')::date as lunes) l,
       (values ('P12 A','normal',-7), ('P12 A','normal',0), ('P12 A','normal',7),
               ('P12 B','normal',-7), ('P12 B','normal',0), ('P12 B','normal',7), ('P12 B','lesionados',7)) v(g, tipo, d);

-- 1. Al registrarse con el código, sigue la semana en curso y las futuras
select pg_temp.registrar('atl', '{"rol":"atleta","codigo":"PRUEBA12ATL"}');
do $$ begin
  assert pg_temp.sigue() = 'P12 A:normal+0 P12 A:normal+7', pg_temp.sigue();
  raise notice 'OK 1: quien entra en un grupo sigue sus semanas desde la actual';
end $$;

-- 2. Cambiar otros datos de la ficha no toca sus semanas
select pg_temp.como('ent');
delete from atletas_semanas where dni_atleta = '91200003C' and fecha_inicio > current_date;
update atletas set categoria_deportiva = 'Sub-23', nombre_grupo = 'P12 A' where dni_atleta = '91200003C';
do $$ begin
  assert (select categoria_deportiva from atletas where dni_atleta = '91200003C') = 'Sub-23', 'no se guardó';
  assert pg_temp.sigue() = 'P12 A:normal+0', pg_temp.sigue();
  raise notice 'OK 2: editar la ficha sin cambiar de grupo no toca sus semanas';
end $$;

-- 3. Al cambiar de grupo deja las del anterior; donde hay dos semanas a la vez, ninguna
update atletas set nombre_grupo = 'P12 B' where dni_atleta = '91200003C';
do $$ begin
  assert pg_temp.sigue() = 'P12 B:normal+0', pg_temp.sigue();
  raise notice 'OK 3: al cambiar de grupo sigue las del nuevo, salvo si hay varias a la vez';
end $$;

-- 4. Cambiar el nombre del grupo no le quita ni le añade semanas
reset role;
update grupos_entrenamiento set nombre_grupo = 'P12 BB' where nombre_grupo = 'P12 B';
do $$ begin
  assert pg_temp.sigue() = 'P12 BB:normal+0', pg_temp.sigue();
  raise notice 'OK 4: cambiar el nombre del grupo conserva sus semanas';
end $$;

-- 5. Nadie mueve a un atleta a un grupo ajeno, ni toca los de otro entrenador
select pg_temp.como('ent');
do $$ begin
  begin
    update atletas set nombre_grupo = 'P12 AJENO' where dni_atleta = '91200003C';
    raise exception 'movió al atleta a un grupo ajeno';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.como('otro');
do $$ declare n integer; begin
  update atletas set nombre_grupo = 'P12 AJENO' where dni_atleta = '91200003C';
  get diagnostics n = row_count;
  assert n = 0, 'otro entrenador se llevó al atleta';
end $$;
select pg_temp.como('atl');
do $$ declare n integer; begin
  update atletas set nombre_grupo = 'P12 A' where dni_atleta = '91200003C';
  get diagnostics n = row_count;
  assert n = 0, 'el atleta se cambió de grupo él solo';
  raise notice 'OK 5: solo su entrenador le cambia, y solo entre sus grupos';
end $$;
reset role;

-- 6. La función no se puede llamar desde la página
do $$ begin
  assert not has_function_privilege('authenticated', 'public.seguir_semanas_del_grupo()', 'execute'), 'se puede llamar';
  assert not has_function_privilege('anon', 'public.seguir_semanas_del_grupo()', 'execute'), 'anon puede llamarla';
  raise notice 'OK 6: solo la usa el trigger';
end $$;

rollback;
