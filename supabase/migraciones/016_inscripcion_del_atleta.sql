-- =====================================================================
-- 016_inscripcion_del_atleta.sql · CRONOS · El atleta se inscribe solo
--
-- NO cambia el modelo E-R: usa «Participa en» y «Está inscrita en».
--
-- Hasta ahora un atleta solo podía leer. No se le abre la escritura en las
-- tablas, porque entonces también podría cambiarse el dorsal o el resultado.
-- En su lugar hay dos funciones que hacen solo lo permitido:
--   · inscribirme          → apuntarse o cambiar sus pruebas, bus y alojamiento
--   · anular_mi_inscripcion → borrarse
-- "security definer": actúan con permisos propios, y por eso comprueban ellas
-- quién llama, de quién es la competición y si el plazo sigue abierto.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. ¿Puede el atleta que ha entrado cambiar su inscripción aquí?
-- Devuelve su DNI o para con un error que explica por qué no.
-- El último día del plazo cuenta entero, con la hora de España.
-- ---------------------------------------------------------------------
create function public.comprobar_mi_inscripcion(p_id_competicion uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_dni    text := public.mi_dni();
  v_limite date;
begin
  if not public.tiene_rol('atleta') or v_dni is null then
    raise exception 'CRONOS_SOLO_ATLETAS' using errcode = '42501';
  end if;
  select fecha_limite_inscripcion into v_limite
  from public.competiciones
  where id_competicion = p_id_competicion and dni_entrenador = public.mi_entrenador();
  if not found then
    raise exception 'CRONOS_COMPETICION_NO_ENCONTRADA'
      using errcode = '42501', hint = 'Solo puedes inscribirte en competiciones de tu entrenador.';
  end if;
  if v_limite is null or v_limite < (now() at time zone 'Europe/Madrid')::date then
    raise exception 'CRONOS_PLAZO_CERRADO'
      using hint = 'El plazo de inscripción está cerrado: habla con tu entrenador.';
  end if;
  return v_dni;
end;
$$;


-- ---------------------------------------------------------------------
-- 2. Inscribirse, o cambiar la inscripción, dentro de plazo
--   Cronos.db.rpc("inscribirme", { p_id_competicion, p_bus, p_alojamiento, p_pruebas })
-- El dorsal no se toca: lo pone el entrenador. El bus y el alojamiento los
-- ajusta a lo que se oferta el trigger de la 015.
-- ---------------------------------------------------------------------
create function public.inscribirme(p_id_competicion uuid, p_bus boolean, p_alojamiento boolean, p_pruebas uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dni text := public.comprobar_mi_inscripcion(p_id_competicion);
begin
  if coalesce(cardinality(p_pruebas), 0) = 0
     and exists (select 1 from public.pruebas_competicion where id_competicion = p_id_competicion) then
    raise exception 'CRONOS_FALTA_PRUEBA' using hint = 'Elige al menos una prueba.';
  end if;
  if exists (select 1 from public.inscripciones_pruebas i
             join public.pruebas_competicion pc on pc.id_prueba_competicion = i.id_prueba_competicion
             where pc.id_competicion = p_id_competicion and i.dni_atleta = v_dni and i.resultado is not null
               and i.id_prueba_competicion <> all (coalesce(p_pruebas, '{}'))) then
    raise exception 'CRONOS_YA_TIENE_RESULTADO' using hint = 'Ya tienes un resultado en esa prueba.';
  end if;

  perform public.guardar_inscripcion(v_dni, p_id_competicion,
    jsonb_build_object(
      'dorsal', (select dorsal from public.atletas_competiciones where dni_atleta = v_dni and id_competicion = p_id_competicion),
      'bus_equipo', case when p_bus then 'si' else 'no' end,
      'alojamiento', case when p_alojamiento then 'si' else 'no' end),
    coalesce(p_pruebas, '{}'));
end;
$$;


-- ---------------------------------------------------------------------
-- 3. Anular la inscripción dentro de plazo
-- Sus pruebas se quitan solas (trigger de la 006).
-- ---------------------------------------------------------------------
create function public.anular_mi_inscripcion(p_id_competicion uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dni text := public.comprobar_mi_inscripcion(p_id_competicion);
begin
  if exists (select 1 from public.inscripciones_pruebas i
             join public.pruebas_competicion pc on pc.id_prueba_competicion = i.id_prueba_competicion
             where pc.id_competicion = p_id_competicion and i.dni_atleta = v_dni and i.resultado is not null) then
    raise exception 'CRONOS_YA_TIENE_RESULTADO' using hint = 'Ya tienes un resultado en esta competición.';
  end if;
  delete from public.atletas_competiciones where dni_atleta = v_dni and id_competicion = p_id_competicion;
end;
$$;

-- La de comprobar solo la usan las otras dos; esas, solo con sesión iniciada
revoke execute on function public.comprobar_mi_inscripcion(uuid) from public, anon, authenticated;
revoke execute on function public.inscribirme(uuid, boolean, boolean, uuid[]), public.anular_mi_inscripcion(uuid) from public, anon;
grant execute on function public.inscribirme(uuid, boolean, boolean, uuid[]), public.anular_mi_inscripcion(uuid) to authenticated;
