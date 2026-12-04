-- =====================================================================
-- 009_crear_sesion.sql · CRONOS · Guardar una sesión con sus tareas
--
-- Desde la 007, toda sesión tiene que tener al menos una tarea. La
-- página web guarda las cosas de una en una (primero la sesión, luego
-- cada tarea), así que la sesión se rechazaría por estar vacía.
--
-- Esta función recibe la sesión y la lista de sus tareas y lo guarda
-- TODO JUNTO en una sola operación: o se guarda todo, o nada.
-- No crea ni cambia tablas.
--
-- Seguridad: "security invoker" = la función trabaja CON LOS PERMISOS
-- DE QUIEN LA LLAMA. Las políticas RLS siguen mandando: un entrenador
-- solo puede crear sesiones en SUS grupos y con SUS ejercicios.
--
-- Uso desde la web:
--   Cronos.db.rpc("crear_sesion", {
--     p_sesion: { nombre_grupo, fecha_inicio, tipo_planificacion,
--                 nombre_sesion, fecha, hora, tipo_sesion, volumen_km },
--     p_tareas: [ { nombre_tarea, id_ejercicio, parte_sesion, repeticiones,
--                   km, duracion, porcentaje_vam, porcentaje_1rm,
--                   duracion_descanso }, … ]
--   })  → devuelve el id_sesion nuevo
-- Los parámetros (km, duración…) son opcionales. Si un valor todavía no
-- existe en su tabla de parámetros (por ejemplo 0.4 km), se añade.
-- =====================================================================

create function public.crear_sesion(p_sesion jsonb, p_tareas jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_sesion uuid;
  v_tarea  uuid;
  t        jsonb;
begin
  if p_tareas is null or jsonb_typeof(p_tareas) <> 'array' or jsonb_array_length(p_tareas) = 0 then
    raise exception 'CRONOS_SESION_SIN_TAREAS'
      using hint = 'Añade al menos una tarea a la sesión.';
  end if;

  insert into public.sesiones (nombre_sesion, fecha, hora, volumen_km, tipo_sesion,
                               fecha_inicio, tipo_planificacion, nombre_grupo)
  values (p_sesion->>'nombre_sesion',
          (p_sesion->>'fecha')::date,
          (p_sesion->>'hora')::time,
          (p_sesion->>'volumen_km')::numeric,
          p_sesion->>'tipo_sesion',
          (p_sesion->>'fecha_inicio')::date,
          p_sesion->>'tipo_planificacion',
          p_sesion->>'nombre_grupo')
  returning id_sesion into v_sesion;

  for t in select value from jsonb_array_elements(p_tareas) loop
    insert into public.tareas (nombre_tarea, id_ejercicio, id_sesion, parte_sesion, repeticiones)
    values (t->>'nombre_tarea', (t->>'id_ejercicio')::uuid, v_sesion,
            t->>'parte_sesion', (t->>'repeticiones')::integer)
    returning id_tarea into v_tarea;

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

  return v_sesion;
end;
$$;

-- Solo la pueden usar cuentas con sesión iniciada (y RLS decide el resto)
revoke execute on function public.crear_sesion(jsonb, jsonb) from public, anon;
grant execute on function public.crear_sesion(jsonb, jsonb) to authenticated;
