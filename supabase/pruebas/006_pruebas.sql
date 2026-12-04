-- =====================================================================
-- Pruebas de 006_obligatoriedad.sql
--
-- Cómo repetirlas en Supabase (no deja nada guardado):
--   SQL Editor → pegar este archivo entero → Run.
--   Cada prueba que pasa escribe "OK …"; al final, rollback.
-- =====================================================================
begin;

create temporary table u (alias text primary key, id uuid default gen_random_uuid(), dni text);
insert into u (alias, dni) values ('ent_a','96000001H'), ('ent_b','96000002L'), ('atl_a','96000003C'), ('atl_b','96000004K');
grant select on u to authenticated;

create function pg_temp.registrar(p_alias text, p_datos jsonb) returns void language sql as $$
  insert into auth.users (id, email, raw_user_meta_data)
  select id, alias || '@prueba6.cronos', jsonb_build_object('origen','registro_cronos','dni',dni,'nombre_apellidos','Prueba ' || alias,
         'fecha_nacimiento','1995-01-01','acepta_terminos',true,'version_textos','v2') || p_datos
  from u where alias = p_alias;
$$;

select pg_temp.registrar('ent_a', '{"rol":"entrenador"}');
select pg_temp.registrar('ent_b', '{"rol":"entrenador"}');
insert into grupos_entrenamiento (nombre_grupo, dni_entrenador) values
  ('PRUEBA6 A', '96000001H'), ('PRUEBA6 B', '96000002L');
insert into codigos_invitacion (codigo, rol, nombre_grupo, usos_maximos) values
  ('PRUEBA6ATA', 'atleta', 'PRUEBA6 A', 1), ('PRUEBA6ATB', 'atleta', 'PRUEBA6 B', 1);
select pg_temp.registrar('atl_a', '{"rol":"atleta","codigo":"PRUEBA6ATA"}');
select pg_temp.registrar('atl_b', '{"rol":"atleta","codigo":"PRUEBA6ATB"}');


-- 1. Grupo sin entrenador
do $$ begin
  begin
    insert into grupos_entrenamiento (nombre_grupo) values ('PRUEBA6 huérfano');
    raise exception 'se creó un grupo sin entrenador';
  exception when not_null_violation then null; end;
  assert not exists (select 1 from grupos_entrenamiento where dni_entrenador is null), 'quedan grupos sin entrenador';
  raise notice 'OK 1: no puede haber grupos sin entrenador';
end $$;

-- 2. Sigue: solo semanas del propio grupo
insert into semanas values ('2026-12-07', 'normal', 'PRUEBA6 A', 30, 1, date '2026-12-07' + 6), ('2026-12-07', 'normal', 'PRUEBA6 B', 30, 1, date '2026-12-07' + 6);
do $$ begin
  insert into atletas_semanas values ('96000003C', '2026-12-07', 'normal', 'PRUEBA6 A');
  begin
    insert into atletas_semanas values ('96000003C', '2026-12-07', 'normal', 'PRUEBA6 B');
    raise exception 'un atleta siguió la semana de otro grupo';
  exception when others then
    if sqlerrm not like '%CRONOS_SEMANA_DE_OTRO_GRUPO%' then raise; end if;
  end;
  raise notice 'OK 2: un atleta sigue semanas de su grupo, pero no de otro';
end $$;

-- 3. Solicitud de atleta sin entrenador
do $$ begin
  begin
    insert into solicitudes_alta (id_usuario, rol_solicitado)
      select id, 'atleta' from u where alias = 'atl_a';
    raise exception 'se guardó una solicitud de atleta sin entrenador';
  exception when check_violation then null; end;
  raise notice 'OK 3: una solicitud de atleta siempre va dirigida a un entrenador';
end $$;

-- 4. Inscripción en prueba: hay que participar en la competición
insert into competiciones (id_competicion, dni_entrenador, nombre_competicion, temporada)
  values ('c6c6c6c6-0000-0000-0000-000000000001', '96000001H', 'Cross PRUEBA6', '2026');
insert into pruebas (id_prueba, dni_entrenador, nombre_prueba)
  values ('d6d6d6d6-0000-0000-0000-000000000001', '96000001H', '3000 m');
insert into pruebas_competicion (id_prueba_competicion, nombre_prueba_competicion, id_prueba, id_competicion)
  values ('e6e6e6e6-0000-0000-0000-000000000001', 'Cross PRUEBA6 3000 m', 'd6d6d6d6-0000-0000-0000-000000000001', 'c6c6c6c6-0000-0000-0000-000000000001');
do $$ begin
  begin
    insert into inscripciones_pruebas (dni_atleta, id_prueba_competicion) values ('96000003C', 'e6e6e6e6-0000-0000-0000-000000000001');
    raise exception 'se inscribió en una prueba sin participar en la competición';
  exception when others then
    if sqlerrm not like '%CRONOS_NO_PARTICIPA_EN_LA_COMPETICION%' then raise; end if;
  end;
  insert into atletas_competiciones (dni_atleta, id_competicion) values ('96000003C', 'c6c6c6c6-0000-0000-0000-000000000001');
  insert into inscripciones_pruebas (dni_atleta, id_prueba_competicion) values ('96000003C', 'e6e6e6e6-0000-0000-0000-000000000001');
  assert (select count(*) from inscripciones_pruebas where dni_atleta = '96000003C') = 1, 'no se inscribió';
  raise notice 'OK 4: para inscribirse en una prueba hay que participar en su competición';

  delete from atletas_competiciones where dni_atleta = '96000003C';
  assert (select count(*) from inscripciones_pruebas where dni_atleta = '96000003C') = 0, 'quedaron inscripciones colgadas';
  raise notice 'OK 5: al quitarle de la competición, se quitan sus inscripciones en esas pruebas';
end $$;

-- 6. Borrar un entrenador borra sus grupos
-- (desde la 007 un grupo con atletas no se puede borrar: primero se
--  borra o se cambia de grupo al atleta)
do $$ begin
  begin
    delete from entrenadores where dni_entrenador = '96000002L';
    raise exception 'se borró un entrenador con atletas en sus grupos';
  exception when foreign_key_violation then null; end;
  delete from atletas where dni_atleta = '96000004K';
  delete from entrenadores where dni_entrenador = '96000002L';
  assert not exists (select 1 from grupos_entrenamiento where nombre_grupo = 'PRUEBA6 B'), 'el grupo sigue';
  raise notice 'OK 6: al borrar un entrenador se borran sus grupos (si ya no tienen atletas)';
end $$;

rollback;
