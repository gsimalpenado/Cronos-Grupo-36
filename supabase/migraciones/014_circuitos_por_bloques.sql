-- =====================================================================
-- 014_circuitos_por_bloques.sql · CRONOS · Circuitos
--
-- Cambio C del plan de implementación (sí cambia el modelo E-R):
--   1. La relación Circuito N ── M Tarea gana dos atributos: "bloque" (en
--      qué bloque se hace la tarea) y "orden" (su puesto en ese bloque).
--      El bloque entra en la clave: una tarea puede repetirse en varios.
--   2. Un control nuevo: un circuito de 3 bloques tiene tareas en el 1, en
--      el 2 y en el 3, y ninguna en un bloque 4.
--
-- Lo demás no cambia el diagrama:
--   3. Dos circuitos de un entrenador se pueden llamar igual: cada sesión
--      tiene el suyo ("Circuito de fuerza" de este lunes y del que viene).
--   4. Al borrar una sesión se van también sus circuitos.
--   5. crear_sesion, editar_sesion y guardar_semana guardan los circuitos.
--
-- No se pierde ningún dato: si hubiera circuitos, sus tareas pasan a estar
-- en todos sus bloques, que es lo que significaban hasta ahora.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. En qué bloque y en qué orden se hace cada tarea del circuito
-- ---------------------------------------------------------------------
alter table public.circuitos_tareas
  add column bloque integer check (bloque > 0),
  add column orden  integer check (orden > 0);

update public.circuitos set numero_bloques = 1 where numero_bloques is null;
alter table public.circuitos alter column numero_bloques set not null;

update public.circuitos_tareas ct set bloque = 1, orden = n.orden
from (select x.id_circuito, x.id_tarea, row_number() over (partition by x.id_circuito order by t.id_sesion, t.orden) as orden
      from public.circuitos_tareas x join public.tareas t on t.id_tarea = x.id_tarea) n
where (n.id_circuito, n.id_tarea) = (ct.id_circuito, ct.id_tarea);

alter table public.circuitos_tareas
  drop constraint circuitos_tareas_pkey,
  alter column bloque set not null,
  alter column orden  set not null,
  add primary key (id_circuito, bloque, id_tarea),
  add constraint circuitos_tareas_orden_en_bloque unique (id_circuito, bloque, orden);

insert into public.circuitos_tareas (id_circuito, bloque, id_tarea, orden)
  select ct.id_circuito, b, ct.id_tarea, ct.orden
  from public.circuitos_tareas ct
  join public.circuitos c on c.id_circuito = ct.id_circuito
  cross join lateral generate_series(2, c.numero_bloques) as b;


-- ---------------------------------------------------------------------
-- 2. Ningún bloque vacío ni de más
-- Amplía la comprobación de la 007 (circuito con al menos una tarea). Se
-- hace al FINAL de la operación: el circuito se crea antes que sus tareas.
-- ---------------------------------------------------------------------
create or replace function public.comprobar_circuito_con_tareas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_circuito uuid := case when tg_op = 'DELETE' then old.id_circuito else new.id_circuito end;
  v_bloques  integer;
  v_llenos   integer;
  v_ultimo   integer;
begin
  -- Si una tarea cambia de circuito, no puede dejar mal el de antes
  if tg_op = 'UPDATE' and old.id_circuito <> new.id_circuito then
    raise exception 'CRONOS_CIRCUITO_FIJO' using hint = 'Quita la tarea de un circuito y añádela al otro.';
  end if;

  select numero_bloques into v_bloques from public.circuitos where id_circuito = v_circuito;
  if not found then return null; end if;      -- se ha borrado el circuito entero

  select count(distinct bloque), max(bloque) into v_llenos, v_ultimo
  from public.circuitos_tareas where id_circuito = v_circuito;
  if v_llenos = 0 then
    raise exception 'CRONOS_CIRCUITO_SIN_TAREAS'
      using hint = 'Todo circuito tiene que contener al menos una tarea.';
  elsif v_llenos <> v_bloques or v_ultimo <> v_bloques then
    raise exception 'CRONOS_CIRCUITO_BLOQUES'
      using hint = 'Cada bloque del circuito tiene que tener al menos una tarea.';
  end if;
  return null;
end;
$$;

drop trigger circuito_con_tareas on public.circuitos;
create constraint trigger circuito_con_tareas
  after insert or update on public.circuitos
  deferrable initially deferred
  for each row execute function public.comprobar_circuito_con_tareas();

drop trigger circuito_con_tareas on public.circuitos_tareas;
create constraint trigger circuito_con_tareas
  after insert or update or delete on public.circuitos_tareas
  deferrable initially deferred
  for each row execute function public.comprobar_circuito_con_tareas();


-- ---------------------------------------------------------------------
-- 3. El nombre de un circuito se puede repetir
-- ---------------------------------------------------------------------
alter table public.circuitos drop constraint circuitos_dni_entrenador_nombre_circuito_key;


-- ---------------------------------------------------------------------
-- 4. Al borrar una sesión, sus circuitos se van con ella
-- Las tareas de un circuito son de su sesión. Sin esto, borrarla dejaría
-- el circuito sin tareas y la base de datos no permitiría borrarla.
-- (Si otra sesión también lo usara, no se borra.)
-- ---------------------------------------------------------------------
create function public.borrar_circuitos_de_sesion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.circuitos c
  using public.sesiones_circuitos x
  where x.id_sesion = old.id_sesion and x.id_circuito = c.id_circuito
    and not exists (select 1 from public.sesiones_circuitos y
                    where y.id_circuito = c.id_circuito and y.id_sesion <> old.id_sesion);
  return old;
end;
$$;

create trigger borrar_circuitos_de_sesion
  before delete on public.sesiones
  for each row execute function public.borrar_circuitos_de_sesion();

revoke execute on function public.borrar_circuitos_de_sesion() from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 5. Editar una sesión con sus tareas Y sus circuitos, todo o nada
--
-- Es la función de la 011 con un dato más, "p_circuitos":
--     p_circuitos: [ { id_circuito, nombre_circuito, descanso_entre_bloques,
--                      bloques: [ [1, 2], [1, 3] ] }, … ]
-- "bloques" tiene una lista por bloque, con el número de cada tarea dentro
-- de p_tareas: aquí el bloque 1 lleva la 1ª y la 2ª, y el 2 la 1ª y la 3ª.
--   · con id_circuito → ese circuito se cambia · sin él → circuito nuevo
--   · los que ya no están en la lista → se borran (sus tareas, no)
--   · sin p_circuitos → los circuitos no se tocan
-- Se borra la versión anterior porque tener dos funciones con el mismo
-- nombre haría que Supabase no supiera cuál usar.
-- ---------------------------------------------------------------------
drop function public.editar_sesion(uuid, jsonb, jsonb);
create function public.editar_sesion(p_id_sesion uuid, p_sesion jsonb, p_tareas jsonb, p_circuitos jsonb default null)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_tarea  uuid;
  v_orden  integer;
  v_ids      uuid[] := '{}';   -- id de cada tarea, por su posición en la lista
  v_circuito uuid;
  t        jsonb;
  c        jsonb;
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

    v_ids := v_ids || v_tarea;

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

  -- Circuitos: null = no tocarlos; una lista = así tienen que quedar
  if p_circuitos is null then return; end if;

  delete from public.circuitos
  where id_circuito in (select id_circuito from public.sesiones_circuitos where id_sesion = p_id_sesion)
    and id_circuito <> all (array(select (value->>'id_circuito')::uuid
                                  from jsonb_array_elements(p_circuitos)
                                  where value->>'id_circuito' is not null));

  for c in select value from jsonb_array_elements(p_circuitos) loop
    v_circuito := (c->>'id_circuito')::uuid;
    if v_circuito is null then
      -- El dueño del circuito es el entrenador del grupo
      insert into public.circuitos (dni_entrenador, nombre_circuito, numero_bloques, descanso_entre_bloques)
      select dni_entrenador, c->>'nombre_circuito', jsonb_array_length(c->'bloques'), (c->>'descanso_entre_bloques')::interval
      from public.grupos_entrenamiento where nombre_grupo = p_sesion->>'nombre_grupo'
      returning id_circuito into v_circuito;
      insert into public.sesiones_circuitos (id_sesion, id_circuito) values (p_id_sesion, v_circuito);
    else
      update public.circuitos
      set nombre_circuito        = c->>'nombre_circuito',
          numero_bloques         = jsonb_array_length(c->'bloques'),
          descanso_entre_bloques = (c->>'descanso_entre_bloques')::interval
      where id_circuito = v_circuito
        and exists (select 1 from public.sesiones_circuitos where id_sesion = p_id_sesion and id_circuito = v_circuito);
      if not found then
        raise exception 'CRONOS_CIRCUITO_NO_ENCONTRADO'
          using hint = 'Uno de los circuitos ya no está en esta sesión.';
      end if;
      delete from public.circuitos_tareas where id_circuito = v_circuito;
    end if;

    -- Cada bloque trae la POSICIÓN de sus tareas en p_tareas (1, 2, 3…)
    insert into public.circuitos_tareas (id_circuito, bloque, id_tarea, orden)
      select v_circuito, b.bloque, v_ids[p.posicion::integer], p.orden
      from jsonb_array_elements(c->'bloques') with ordinality as b (tareas, bloque)
      cross join lateral jsonb_array_elements_text(b.tareas) with ordinality as p (posicion, orden);
  end loop;
end;
$$;


-- ---------------------------------------------------------------------
-- 6. Crear una sesión: igual que antes, y le pasa los circuitos
-- ---------------------------------------------------------------------
drop function public.crear_sesion(jsonb, jsonb);
create function public.crear_sesion(p_sesion jsonb, p_tareas jsonb, p_circuitos jsonb default null)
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

  perform public.editar_sesion(v_sesion, p_sesion, p_tareas, p_circuitos);
  return v_sesion;
end;
$$;

-- Solo las pueden usar cuentas con sesión iniciada (y RLS decide el resto)
revoke execute on function public.editar_sesion(uuid, jsonb, jsonb, jsonb), public.crear_sesion(jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.editar_sesion(uuid, jsonb, jsonb, jsonb), public.crear_sesion(jsonb, jsonb, jsonb) to authenticated;


-- ---------------------------------------------------------------------
-- 7. Guardar una semana (013): al copiar otra, copia también los circuitos.
--    Lo demás es igual. Al reemplazarla conserva sus permisos.
-- ---------------------------------------------------------------------
create or replace function public.guardar_semana(p_semana jsonb, p_atletas text[], p_anterior jsonb default null, p_copiar jsonb default null)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_grupo   text := p_semana->>'nombre_grupo';
  v_inicio  date := (p_semana->>'fecha_inicio')::date;
  v_fin     date := (p_semana->>'fecha_fin')::date;
  v_tipo    text := p_semana->>'tipo_planificacion';
  v_dias    integer;
  s         record;
begin
  if p_anterior is null then
    insert into public.semanas (nombre_grupo, fecha_inicio, fecha_fin, tipo_planificacion, numero_semana, volumen_km)
    values (v_grupo, v_inicio, v_fin, v_tipo, (p_semana->>'numero_semana')::integer, (p_semana->>'volumen_km')::numeric);
  else
    -- Cambiar la clave actualiza sola la de sus sesiones y sus atletas (on update cascade)
    update public.semanas
    set fecha_inicio       = v_inicio,
        fecha_fin          = v_fin,
        tipo_planificacion = v_tipo,
        numero_semana      = (p_semana->>'numero_semana')::integer,
        volumen_km         = (p_semana->>'volumen_km')::numeric
    where nombre_grupo = v_grupo
      and fecha_inicio = (p_anterior->>'fecha_inicio')::date
      and tipo_planificacion = p_anterior->>'tipo_planificacion';
    if not found then
      raise exception 'CRONOS_SEMANA_NO_ENCONTRADA'
        using hint = 'La semana ya no existe o no es de uno de tus grupos.';
    end if;

    -- Si se ha movido de fechas, sus sesiones se mueven los mismos días
    v_dias := v_inicio - (p_anterior->>'fecha_inicio')::date;
    if v_dias <> 0 then
      update public.sesiones
      set fecha = fecha + v_dias,
          nombre_sesion = public.nombre_sesion_en(nombre_sesion, fecha + v_dias)
      where nombre_grupo = v_grupo and fecha_inicio = v_inicio and tipo_planificacion = v_tipo;
    end if;
  end if;

  -- Atletas: se quitan de esta semana los que ya no están en la lista, y los
  -- que sí están dejan cualquier otra semana del grupo en esas fechas
  delete from public.atletas_semanas x
  using public.semanas w
  where (w.fecha_inicio, w.tipo_planificacion, w.nombre_grupo) = (x.fecha_inicio, x.tipo_planificacion, x.nombre_grupo)
    and x.nombre_grupo = v_grupo
    and case when x.fecha_inicio = v_inicio and x.tipo_planificacion = v_tipo
             then x.dni_atleta <> all (p_atletas)
             else x.dni_atleta = any (p_atletas) and w.fecha_inicio <= v_fin and w.fecha_fin >= v_inicio end;
  insert into public.atletas_semanas (dni_atleta, fecha_inicio, tipo_planificacion, nombre_grupo)
    select distinct dni, v_inicio, v_tipo, v_grupo from unnest(p_atletas) as dni
  on conflict do nothing;

  -- Copiar las sesiones de otra semana del grupo, el mismo día de la semana
  if p_copiar is not null then
    v_dias := v_inicio - (p_copiar->>'fecha_inicio')::date;
    for s in
      select * from public.sesiones
      where nombre_grupo = v_grupo
        and fecha_inicio = (p_copiar->>'fecha_inicio')::date
        and tipo_planificacion = p_copiar->>'tipo_planificacion'
        and not (fecha_inicio = v_inicio and tipo_planificacion = v_tipo)
    loop
      perform public.crear_sesion(
        jsonb_build_object('nombre_grupo', v_grupo, 'fecha_inicio', v_inicio, 'tipo_planificacion', v_tipo,
          'nombre_sesion', public.nombre_sesion_en(s.nombre_sesion, s.fecha + v_dias), 'fecha', s.fecha + v_dias,
          'hora', s.hora, 'tipo_sesion', s.tipo_sesion, 'volumen_km', s.volumen_km),
        (select jsonb_agg(jsonb_build_object(
            'nombre_tarea', t.nombre_tarea, 'parte_sesion', t.parte_sesion, 'repeticiones', t.repeticiones,
            'ejercicios', (select jsonb_agg(e.id_ejercicio order by e.orden) from public.tareas_ejercicios e where e.id_tarea = t.id_tarea),
            'km', k.km, 'duracion', d.duracion::text, 'porcentaje_vam', v.porcentaje_vam,
            'porcentaje_1rm', r.porcentaje_1rm, 'duracion_descanso', c.duracion_descanso::text) order by t.orden)
         from public.tareas t
         left join public.tareas_km k        on k.id_tarea = t.id_tarea
         left join public.tareas_duracion d  on d.id_tarea = t.id_tarea
         left join public.tareas_vam v       on v.id_tarea = t.id_tarea
         left join public.tareas_1rm r       on r.id_tarea = t.id_tarea
         left join public.tareas_descansos c on c.id_tarea = t.id_tarea
         where t.id_sesion = s.id_sesion),
        -- Sus circuitos: copias nuevas, con cada bloque apuntando a las tareas copiadas
        (select jsonb_agg(jsonb_build_object(
            'nombre_circuito', c.nombre_circuito, 'descanso_entre_bloques', c.descanso_entre_bloques::text,
            'bloques', (select jsonb_agg(b.tareas order by b.bloque)
                        from (select ct.bloque, jsonb_agg(p.posicion order by ct.orden) as tareas
                              from public.circuitos_tareas ct
                              join (select id_tarea, row_number() over (order by orden) as posicion
                                    from public.tareas where id_sesion = s.id_sesion) p on p.id_tarea = ct.id_tarea
                              where ct.id_circuito = c.id_circuito
                              group by ct.bloque) b)))
         from public.sesiones_circuitos sc
         join public.circuitos c on c.id_circuito = sc.id_circuito
         where sc.id_sesion = s.id_sesion));
    end loop;
  end if;
end;
$$;
