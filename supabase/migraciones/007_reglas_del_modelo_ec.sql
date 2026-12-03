-- =====================================================================
-- 007_reglas_del_modelo_ec.sql · CRONOS · Tablas según las reglas de clase
--
-- Las reglas de "Obtención de relaciones a partir del modelo EC" dicen:
--   · Regla 4: 1:N con la entidad N OBLIGATORIA → la clave del "1" va
--     como atributo (clave foránea) en la tabla del "N".
--   · Regla 5: 1:N con la entidad N OPCIONAL → una tabla más para el rombo.
-- y piden evitar los valores nulos.
--
-- Cambios (decididos por el grupo):
--   1. Los 5 «tiene» de Tarea con los parámetros: Tarea es opcional
--      (regla 5) → 5 tablas nuevas, una por rombo. Se quitan las 5
--      columnas que podían quedar vacías en "tareas".
--   2. «Pertenece»: todo atleta pertenece a un grupo (regla 4) →
--      atletas.nombre_grupo obligatorio. Se borran las 2 fichas de
--      prueba sin grupo (issue #10). No se puede borrar un grupo (ni su
--      entrenador) mientras tenga atletas.
--   3. «Puntúa en»: la prueba de competición es obligatoria.
--   4. Toda SESIÓN contiene al menos una tarea y todo CIRCUITO contiene
--      al menos una tarea (punto dentro en el diagrama).
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Los cinco «tiene» de Tarea: una tabla por rombo
-- Cada tarea tiene como mucho un valor de cada parámetro, así que la
-- clave primaria es id_tarea. Al borrar la tarea se borra su fila.
-- ---------------------------------------------------------------------
create table public.tareas_descansos (
  id_tarea           uuid primary key references public.tareas (id_tarea) on delete cascade,
  duracion_descanso  interval not null references public.descansos_entre_repes (duracion_descanso)
                       on update cascade on delete restrict
);

create table public.tareas_km (
  id_tarea  uuid primary key references public.tareas (id_tarea) on delete cascade,
  km        numeric(6,3) not null references public.parametros_espaciales (km)
              on update cascade on delete restrict
);

create table public.tareas_duracion (
  id_tarea  uuid primary key references public.tareas (id_tarea) on delete cascade,
  duracion  interval not null references public.parametros_temporales (duracion)
              on update cascade on delete restrict
);

create table public.tareas_vam (
  id_tarea        uuid primary key references public.tareas (id_tarea) on delete cascade,
  porcentaje_vam  numeric(5,2) not null references public.parametros_intensidad_vam (porcentaje_vam)
                    on update cascade on delete restrict
);

create table public.tareas_1rm (
  id_tarea        uuid primary key references public.tareas (id_tarea) on delete cascade,
  porcentaje_1rm  numeric(5,2) not null references public.parametros_intensidad_1rm (porcentaje_1rm)
                    on update cascade on delete restrict
);

-- Pasar los datos que hubiera y quitar las columnas
insert into public.tareas_descansos select id_tarea, duracion_descanso from public.tareas where duracion_descanso is not null;
insert into public.tareas_km        select id_tarea, km                from public.tareas where km is not null;
insert into public.tareas_duracion  select id_tarea, duracion          from public.tareas where duracion is not null;
insert into public.tareas_vam       select id_tarea, porcentaje_vam    from public.tareas where porcentaje_vam is not null;
insert into public.tareas_1rm       select id_tarea, porcentaje_1rm    from public.tareas where porcentaje_1rm is not null;

alter table public.tareas
  drop column duracion_descanso,
  drop column km,
  drop column duracion,
  drop column porcentaje_vam,
  drop column porcentaje_1rm;

-- Seguridad: como las tareas (ve quien ve el grupo; gestiona su entrenador)
do $$
declare
  t text;
begin
  foreach t in array array['tareas_descansos', 'tareas_km', 'tareas_duracion', 'tareas_vam', 'tareas_1rm'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated
                      using (public.puede_ver_grupo(public.grupo_de_tarea(id_tarea)))', 'ver ' || t, t);
    execute format('create policy %I on public.%I for all to authenticated
                      using (public.gestiona_grupo(public.grupo_de_tarea(id_tarea)))
                      with check (public.gestiona_grupo(public.grupo_de_tarea(id_tarea)))', 'gestionar ' || t, t);
  end loop;
end $$;


-- ---------------------------------------------------------------------
-- 2. Todo atleta pertenece a un grupo
-- ---------------------------------------------------------------------

-- Fichas sin grupo: solo las 2 de prueba (Anele y Gael, issue #10).
-- No tienen tests, competiciones ni semanas. Sus cuentas no se tocan.
delete from public.atletas where nombre_grupo is null;

alter table public.atletas
  alter column nombre_grupo set not null;

-- Antes, al borrar el grupo el atleta se quedaba sin grupo. Ahora no
-- se puede borrar un grupo con atletas: primero hay que cambiarlos de
-- grupo o borrarlos.
alter table public.atletas
  drop constraint atletas_nombre_grupo_fkey,
  add constraint atletas_nombre_grupo_fkey
    foreign key (nombre_grupo) references public.grupos_entrenamiento (nombre_grupo)
    on update cascade on delete restrict;


-- ---------------------------------------------------------------------
-- 3. «Puntúa en»: la prueba de competición es obligatoria
-- ---------------------------------------------------------------------
alter table public.puntuaciones_equipo
  alter column id_prueba_competicion set not null,
  drop constraint puntuaciones_equipo_id_prueba_competicion_fkey,
  add constraint puntuaciones_equipo_id_prueba_competicion_fkey
    foreign key (id_prueba_competicion) references public.pruebas_competicion (id_prueba_competicion)
    on delete cascade;


-- ---------------------------------------------------------------------
-- 4. Sesión y circuito con al menos una tarea
-- Problema: la sesión se crea ANTES que sus tareas. Por eso la
-- comprobación se hace al FINAL de la operación completa (transacción),
-- con triggers "diferidos" (deferrable initially deferred): se puede
-- crear la sesión y sus tareas juntas, y solo entonces se comprueba.
-- ---------------------------------------------------------------------
create function public.comprobar_sesion_con_tareas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sesion uuid := case when tg_table_name = 'sesiones' then new.id_sesion else old.id_sesion end;
begin
  if exists (select 1 from public.sesiones where id_sesion = v_sesion)
     and not exists (select 1 from public.tareas where id_sesion = v_sesion) then
    raise exception 'CRONOS_SESION_SIN_TAREAS'
      using hint = 'Toda sesión tiene que contener al menos una tarea.';
  end if;
  return null;
end;
$$;

create constraint trigger sesion_con_tareas
  after insert on public.sesiones
  deferrable initially deferred
  for each row execute function public.comprobar_sesion_con_tareas();

create constraint trigger sesion_con_tareas
  after delete or update of id_sesion on public.tareas
  deferrable initially deferred
  for each row execute function public.comprobar_sesion_con_tareas();

create function public.comprobar_circuito_con_tareas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_circuito uuid := case when tg_table_name = 'circuitos' then new.id_circuito else old.id_circuito end;
begin
  if exists (select 1 from public.circuitos where id_circuito = v_circuito)
     and not exists (select 1 from public.circuitos_tareas where id_circuito = v_circuito) then
    raise exception 'CRONOS_CIRCUITO_SIN_TAREAS'
      using hint = 'Todo circuito tiene que contener al menos una tarea.';
  end if;
  return null;
end;
$$;

create constraint trigger circuito_con_tareas
  after insert on public.circuitos
  deferrable initially deferred
  for each row execute function public.comprobar_circuito_con_tareas();

create constraint trigger circuito_con_tareas
  after delete or update of id_circuito on public.circuitos_tareas
  deferrable initially deferred
  for each row execute function public.comprobar_circuito_con_tareas();

revoke execute on function
  public.comprobar_sesion_con_tareas(),
  public.comprobar_circuito_con_tareas()
from public, anon, authenticated;
