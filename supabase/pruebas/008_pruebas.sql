-- =====================================================================
-- Pruebas de 008_semanas_numero_y_fin.sql
--
-- Cómo repetirlas en Supabase (no deja nada guardado):
--   SQL Editor → pegar este archivo entero → Run.
--   Cada prueba que pasa escribe "OK …"; al final, rollback.
-- =====================================================================
begin;

insert into entrenadores values ('98000001H', 'Entrenadora PRUEBA8');
insert into grupos_entrenamiento (nombre_grupo, dni_entrenador) values ('PRUEBA8', '98000001H');

do $$ begin
  insert into semanas (fecha_inicio, tipo_planificacion, nombre_grupo, volumen_km, numero_semana, fecha_fin)
    values ('2026-12-07', 'normal', 'PRUEBA8', 30, 1, '2026-12-13');
  raise notice 'OK 1: una semana se guarda con su nº y su fecha de fin';

  begin
    insert into semanas (fecha_inicio, tipo_planificacion, nombre_grupo, numero_semana)
      values ('2026-12-14', 'normal', 'PRUEBA8', 2);
    raise exception 'se guardó una semana sin fecha de fin';
  exception when not_null_violation then null; end;

  begin
    insert into semanas (fecha_inicio, tipo_planificacion, nombre_grupo, fecha_fin)
      values ('2026-12-14', 'normal', 'PRUEBA8', '2026-12-20');
    raise exception 'se guardó una semana sin nº';
  exception when not_null_violation then null; end;
  raise notice 'OK 2: el nº de semana y la fecha de fin son obligatorios';

  begin
    insert into semanas (fecha_inicio, tipo_planificacion, nombre_grupo, numero_semana, fecha_fin)
      values ('2026-12-14', 'normal', 'PRUEBA8', 0, '2026-12-20');
    raise exception 'se guardó la semana nº 0';
  exception when check_violation then null; end;

  begin
    insert into semanas (fecha_inicio, tipo_planificacion, nombre_grupo, numero_semana, fecha_fin)
      values ('2026-12-14', 'normal', 'PRUEBA8', 2, '2026-12-10');
    raise exception 'se guardó una semana que acaba antes de empezar';
  exception when check_violation then null; end;
  raise notice 'OK 3: el nº es positivo y la semana no acaba antes de empezar';
end $$;

rollback;
