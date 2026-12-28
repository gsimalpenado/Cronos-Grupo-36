-- =====================================================================
-- 013_guardar_semana.sql · CRONOS · Semanas completas
--
-- NO cambia el modelo E-R: ni tablas, ni columnas, ni permisos nuevos.
-- Añade una función que guarda una semana ENTERA en una sola operación
-- (o todo o nada), igual que crear_sesion y editar_sesion con las sesiones.
--
-- Hace falta porque guardar una semana toca varias tablas a la vez:
--   · semanas          → fechas, tipo, número y km previstos
--   · atletas_semanas  → qué atletas la siguen (rombo Sigue, N:M)
--   · sesiones         → si la semana cambia de fechas, se mueven con ella;
--                        y al copiar otra semana, se crean con sus tareas
-- Si se hiciera en pasos sueltos y fallara uno, quedaría a medias.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Nombre de una sesión que cambia de fecha
-- La web las llama ella sola "Sesión del jueves 10". Al moverlas o copiarlas,
-- ese nombre se vuelve a poner con el día nuevo; los nombres propios no
-- se tocan.
-- ---------------------------------------------------------------------
create function public.nombre_sesion_en(p_nombre text, p_fecha date)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_fecha is not null and p_nombre ~ '^Sesión del (lunes|martes|miércoles|jueves|viernes|sábado|domingo) [0-9]{1,2}$'
    then 'Sesión del ' || (array['lunes','martes','miércoles','jueves','viernes','sábado','domingo'])[extract(isodow from p_fecha)::integer]
         || ' ' || extract(day from p_fecha)::integer
    else p_nombre
  end;
$$;


-- ---------------------------------------------------------------------
-- 2. Guardar una semana, todo o nada
--
-- Uso desde la web:
--   Cronos.db.rpc("guardar_semana", {
--     p_semana:   { nombre_grupo, fecha_inicio, fecha_fin, tipo_planificacion,
--                   numero_semana, volumen_km },
--     p_atletas:  ["dni", "dni"…],        // los que la siguen; puede ir vacía
--     p_anterior: { fecha_inicio, tipo_planificacion },   // al editar: su clave de antes
--     p_copiar:   { fecha_inicio, tipo_planificacion },   // al crear: copiar sus sesiones
--   })
--
-- En unas mismas fechas un atleta sigue UNA sola semana de su grupo: si ya
-- seguía otra, pasa a esta.
--
-- "security invoker": trabaja con los permisos de quien la llama, así
-- que las políticas RLS siguen mandando.
-- ---------------------------------------------------------------------
create function public.guardar_semana(p_semana jsonb, p_atletas text[], p_anterior jsonb default null, p_copiar jsonb default null)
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
  v_nueva   uuid;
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
      v_nueva := public.crear_sesion(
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
         where t.id_sesion = s.id_sesion));
      insert into public.sesiones_circuitos (id_sesion, id_circuito)
        select v_nueva, id_circuito from public.sesiones_circuitos where id_sesion = s.id_sesion;
    end loop;
  end if;
end;
$$;

-- Solo las pueden usar cuentas con sesión iniciada (y RLS decide el resto)
revoke execute on function public.guardar_semana(jsonb, text[], jsonb, jsonb), public.nombre_sesion_en(text, date) from public, anon;
grant execute on function public.guardar_semana(jsonb, text[], jsonb, jsonb), public.nombre_sesion_en(text, date) to authenticated;


-- ---------------------------------------------------------------------
-- 3. Semanas que ya estaban y no sigue nadie
-- Desde ahora el atleta ve solo las semanas que sigue. Las que se crearon
-- antes sin apuntar a nadie quedan para todo el grupo, que es quien las
-- veía; si coinciden en fechas con otra, las reparte el entrenador.
-- ---------------------------------------------------------------------
insert into public.atletas_semanas (dni_atleta, fecha_inicio, tipo_planificacion, nombre_grupo)
select a.dni_atleta, s.fecha_inicio, s.tipo_planificacion, s.nombre_grupo
from public.atletas a
join public.semanas s on s.nombre_grupo = a.nombre_grupo
where not exists (
    select 1 from public.semanas otra
    where otra.nombre_grupo = s.nombre_grupo
      and (otra.fecha_inicio, otra.tipo_planificacion) <> (s.fecha_inicio, s.tipo_planificacion)
      and otra.fecha_inicio <= s.fecha_fin and otra.fecha_fin >= s.fecha_inicio)
  and not exists (
    select 1 from public.atletas_semanas x
    where (x.fecha_inicio, x.tipo_planificacion, x.nombre_grupo) = (s.fecha_inicio, s.tipo_planificacion, s.nombre_grupo));
