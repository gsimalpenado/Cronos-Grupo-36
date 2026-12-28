-- =====================================================================
-- 011_tareas_con_varios_ejercicios.sql · CRONOS · Sesiones y tareas
--
-- Cambio B del plan de implementación (sí cambia el modelo E-R):
--   1. Una tarea puede tener VARIOS ejercicios, en orden. La relación
--      Tarea N ── 1 Ejercicio pasa a ser N ── M (regla 3: tabla propia,
--      "tareas_ejercicios"), con un atributo: "orden".
--   2. Las tareas de una sesión tienen ORDEN: atributo nuevo "orden" en
--      "tareas". Antes salían en el orden que decidiera la base de datos.
--   3. Se puede EDITAR una sesión entera con sus tareas en una sola
--      operación (función editar_sesion), igual que ya se podía crear.
--
-- No se pierde ningún dato: el ejercicio de cada tarea se copia a la
-- tabla nueva ANTES de quitar la columna "tareas.id_ejercicio".
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Tarea N ── M Ejercicio
-- La clave es la pareja, así que un ejercicio no se repite dentro de la
-- misma tarea. Al borrar la tarea se van sus filas; un ejercicio que se
-- usa no se puede borrar (igual que antes).
-- ---------------------------------------------------------------------
create table public.tareas_ejercicios (
  id_tarea      uuid not null references public.tareas (id_tarea) on delete cascade,
  id_ejercicio  uuid not null references public.ejercicios (id_ejercicio) on delete restrict,
  orden         integer not null check (orden > 0),
  primary key (id_tarea, id_ejercicio),
  unique (id_tarea, orden)
);

-- Pasar los datos que hubiera: el ejercicio de cada tarea es ahora el nº 1
insert into public.tareas_ejercicios (id_tarea, id_ejercicio, orden)
  select id_tarea, id_ejercicio, 1 from public.tareas;

-- Seguridad: la ve quien ve el grupo; la gestiona su entrenador y solo
-- con ejercicios SUYOS (esto último antes lo decía la política de "tareas")
alter table public.tareas_ejercicios enable row level security;
create policy "ver tareas_ejercicios" on public.tareas_ejercicios
  for select to authenticated using (public.puede_ver_grupo(public.grupo_de_tarea(id_tarea)));
create policy "gestionar tareas_ejercicios" on public.tareas_ejercicios
  for all to authenticated
  using (public.gestiona_grupo(public.grupo_de_tarea(id_tarea)))
  with check (public.gestiona_grupo(public.grupo_de_tarea(id_tarea))
              and public.es_mio(public.dueno_ejercicio(id_ejercicio)));

-- Quitar la columna antigua. La política de "tareas" la nombraba, así
-- que se vuelve a crear sin ella.
drop policy "gestionar tareas" on public.tareas;
alter table public.tareas drop column id_ejercicio;
create policy "gestionar tareas" on public.tareas
  for all to authenticated
  using (public.gestiona_grupo(public.grupo_de_sesion(id_sesion)))
  with check (public.gestiona_grupo(public.grupo_de_sesion(id_sesion)));


-- ---------------------------------------------------------------------
-- 2. Orden de las tareas dentro de su sesión: 1, 2, 3…
-- "deferrable": al cambiar dos tareas de sitio hay un momento en que las
-- dos tienen el mismo número; se comprueba al final de la operación.
-- ---------------------------------------------------------------------
alter table public.tareas add column orden integer check (orden > 0);

-- Las que ya existen: calentamiento, parte principal y descalentamiento
update public.tareas t set orden = n.orden
from (select id_tarea, row_number() over (
               partition by id_sesion
               order by case parte_sesion when 'calentamiento' then 1 when 'descalentamiento' then 3 else 2 end, ctid) as orden
      from public.tareas) n
where n.id_tarea = t.id_tarea;

alter table public.tareas
  alter column orden set not null,
  add constraint tareas_orden_en_sesion unique (id_sesion, orden) deferrable initially deferred;


-- ---------------------------------------------------------------------
-- 3. Toda tarea tiene al menos un ejercicio
-- Antes lo aseguraba "id_ejercicio not null". Ahora, un trigger que se
-- comprueba al final de la operación, como el de las sesiones (007).
-- ---------------------------------------------------------------------
create function public.comprobar_tarea_con_ejercicios()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tarea uuid := case when tg_table_name = 'tareas' then new.id_tarea else old.id_tarea end;
begin
  if exists (select 1 from public.tareas where id_tarea = v_tarea)
     and not exists (select 1 from public.tareas_ejercicios where id_tarea = v_tarea) then
    raise exception 'CRONOS_TAREA_SIN_EJERCICIOS'
      using hint = 'Toda tarea tiene que tener al menos un ejercicio.';
  end if;
  return null;
end;
$$;

create constraint trigger tarea_con_ejercicios
  after insert on public.tareas
  deferrable initially deferred
  for each row execute function public.comprobar_tarea_con_ejercicios();

create constraint trigger tarea_con_ejercicios
  after delete or update of id_tarea on public.tareas_ejercicios
  deferrable initially deferred
  for each row execute function public.comprobar_tarea_con_ejercicios();

revoke execute on function public.comprobar_tarea_con_ejercicios() from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 4. Editar una sesión con sus tareas, todo o nada
--
-- Uso desde la web:
--   Cronos.db.rpc("editar_sesion", {
--     p_id_sesion: "…",
--     p_sesion: { nombre_grupo, fecha_inicio, tipo_planificacion,
--                 nombre_sesion, fecha, hora, tipo_sesion, volumen_km },
--     p_tareas: [ { id_tarea, nombre_tarea, ejercicios: ["id", "id"…],
--                   parte_sesion, repeticiones, km, duracion,
--                   porcentaje_vam, porcentaje_1rm, duracion_descanso }, … ]
--   })
-- La lista de tareas es cómo tiene que QUEDAR la sesión, en ese orden:
--   · con id_tarea → esa tarea se cambia (y sigue siendo la misma)
--   · sin id_tarea → tarea nueva
--   · las que ya no están en la lista → se borran
--
-- "security invoker": trabaja con los permisos de quien la llama, así
-- que las políticas RLS siguen mandando.
-- ---------------------------------------------------------------------
create function public.editar_sesion(p_id_sesion uuid, p_sesion jsonb, p_tareas jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_tarea  uuid;
  v_orden  integer;
  t        jsonb;
begin
  if p_tareas is null or jsonb_typeof(p_tareas) <> 'array' or jsonb_array_length(p_tareas) = 0 then
    raise exception 'CRONOS_SESION_SIN_TAREAS'
      using hint = 'Añade al menos una tarea a la sesión.';
  end if;

  update public.sesiones
  set nombre_sesion      = p_sesion->>'nombre_sesion',
      fecha              = (p_sesion->>'fecha')::date,
      hora               = (p_sesion->>'hora')::time,
      volumen_km         = (p_sesion->>'volumen_km')::numeric,
      tipo_sesion        = p_sesion->>'tipo_sesion',
      fecha_inicio       = (p_sesion->>'fecha_inicio')::date,
      tipo_planificacion = p_sesion->>'tipo_planificacion',
      nombre_grupo       = p_sesion->>'nombre_grupo'
  where id_sesion = p_id_sesion;
  if not found then
    raise exception 'CRONOS_SESION_NO_ENCONTRADA'
      using hint = 'La sesión ya no existe o no es de uno de tus grupos.';
  end if;

  -- Las tareas que ya no están en la lista se borran
  delete from public.tareas
  where id_sesion = p_id_sesion
    and id_tarea <> all (array(select (value->>'id_tarea')::uuid
                               from jsonb_array_elements(p_tareas)
                               where value->>'id_tarea' is not null));

  for t, v_orden in select value, ordinality from jsonb_array_elements(p_tareas) with ordinality loop
    if t->'ejercicios' is null or jsonb_typeof(t->'ejercicios') <> 'array' or jsonb_array_length(t->'ejercicios') = 0 then
      raise exception 'CRONOS_TAREA_SIN_EJERCICIOS'
        using hint = 'Elige al menos un ejercicio en cada tarea.';
    end if;

    v_tarea := (t->>'id_tarea')::uuid;
    if v_tarea is null then
      insert into public.tareas (nombre_tarea, id_sesion, parte_sesion, repeticiones, orden)
      values (t->>'nombre_tarea', p_id_sesion, t->>'parte_sesion', (t->>'repeticiones')::integer, v_orden)
      returning id_tarea into v_tarea;
    else
      update public.tareas
      set nombre_tarea = t->>'nombre_tarea',
          parte_sesion = t->>'parte_sesion',
          repeticiones = (t->>'repeticiones')::integer,
          orden        = v_orden
      where id_tarea = v_tarea and id_sesion = p_id_sesion;
      if not found then
        raise exception 'CRONOS_TAREA_NO_ENCONTRADA'
          using hint = 'Una de las tareas ya no está en esta sesión.';
      end if;
      -- Sus ejercicios y parámetros se vuelven a poner enteros, más abajo
      delete from public.tareas_ejercicios where id_tarea = v_tarea;
      delete from public.tareas_km         where id_tarea = v_tarea;
      delete from public.tareas_duracion   where id_tarea = v_tarea;
      delete from public.tareas_vam        where id_tarea = v_tarea;
      delete from public.tareas_1rm        where id_tarea = v_tarea;
      delete from public.tareas_descansos  where id_tarea = v_tarea;
    end if;

    insert into public.tareas_ejercicios (id_tarea, id_ejercicio, orden)
      select v_tarea, value::uuid, ordinality
      from jsonb_array_elements_text(t->'ejercicios') with ordinality;

    -- Cada parámetro: se asegura de que el valor existe y lo enlaza (regla 5)
    if t->>'km' is not null then
      insert into public.parametros_espaciales (km) values ((t->>'km')::numeric) on conflict do nothing;
      insert into public.tareas_km (id_tarea, km) values (v_tarea, (t->>'km')::numeric);
    end if;
    if t->>'duracion' is not null then
      insert into public.parametros_temporales (duracion) values ((t->>'duracion')::interval) on conflict do nothing;
      insert into public.tareas_duracion (id_tarea, duracion) values (v_tarea, (t->>'duracion')::interval);
    end if;
    if t->>'porcentaje_vam' is not null then
      insert into public.parametros_intensidad_vam (porcentaje_vam) values ((t->>'porcentaje_vam')::numeric) on conflict do nothing;
      insert into public.tareas_vam (id_tarea, porcentaje_vam) values (v_tarea, (t->>'porcentaje_vam')::numeric);
    end if;
    if t->>'porcentaje_1rm' is not null then
      insert into public.parametros_intensidad_1rm (porcentaje_1rm) values ((t->>'porcentaje_1rm')::numeric) on conflict do nothing;
      insert into public.tareas_1rm (id_tarea, porcentaje_1rm) values (v_tarea, (t->>'porcentaje_1rm')::numeric);
    end if;
    if t->>'duracion_descanso' is not null then
      insert into public.descansos_entre_repes (duracion_descanso) values ((t->>'duracion_descanso')::interval) on conflict do nothing;
      insert into public.tareas_descansos (id_tarea, duracion_descanso) values (v_tarea, (t->>'duracion_descanso')::interval);
    end if;
  end loop;
end;
$$;


-- ---------------------------------------------------------------------
-- 5. Crear una sesión: apunta la sesión y deja que editar_sesion ponga
--    lo demás. Así las tareas se guardan siempre de la misma manera.
--    Se llama igual que antes, pero cada tarea trae "ejercicios" (una
--    lista, en orden) en lugar de "id_ejercicio".
-- ---------------------------------------------------------------------
create or replace function public.crear_sesion(p_sesion jsonb, p_tareas jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_sesion uuid;
begin
  insert into public.sesiones (nombre_sesion, fecha_inicio, tipo_planificacion, nombre_grupo)
  values (p_sesion->>'nombre_sesion', (p_sesion->>'fecha_inicio')::date,
          p_sesion->>'tipo_planificacion', p_sesion->>'nombre_grupo')
  returning id_sesion into v_sesion;

  perform public.editar_sesion(v_sesion, p_sesion, p_tareas);
  return v_sesion;
end;
$$;

-- Solo las pueden usar cuentas con sesión iniciada (y RLS decide el resto).
-- crear_sesion ya tenía estos permisos y los conserva.
revoke execute on function public.editar_sesion(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.editar_sesion(uuid, jsonb, jsonb) to authenticated;
