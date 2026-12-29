-- =====================================================================
-- 015_competiciones_del_entrenador.sql · CRONOS · Competiciones (cambio D)
--
-- Cambia el modelo E-R en un solo sitio: la entidad Competición gana dos
-- atributos obligatorios de sí o no.
--   · oferta_bus          → ¿hay bus del equipo para esta competición?
--   · oferta_alojamiento  → ¿hay alojamiento?
-- Antes «no ofertado» se guardaba atleta por atleta: no se podía decir en
-- la propia competición, ni saberlo antes de apuntar a alguien.
--
-- No crea tablas ni cambia políticas. Además de los dos atributos:
--   1. «Participa en» respeta siempre lo que oferta la competición.
--   2. Para puntuar en un equipo hay que estar inscrito en esa prueba.
--   3. Dos funciones guardan en una sola operación (todo o nada) lo que
--      toca varias tablas: una inscripción y una clasificación por equipos.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Atributos nuevos de Competición
-- ---------------------------------------------------------------------
alter table public.competiciones
  add column oferta_bus         boolean not null default false,
  add column oferta_alojamiento boolean not null default false;

-- Lo ya guardado: si algún atleta tenía «si» o «no», es que se ofertaba
update public.competiciones c
set oferta_bus = exists (select 1 from public.atletas_competiciones x
                         where x.id_competicion = c.id_competicion and x.bus_equipo in ('si', 'no')),
    oferta_alojamiento = exists (select 1 from public.atletas_competiciones x
                         where x.id_competicion = c.id_competicion and x.alojamiento in ('si', 'no'));


-- ---------------------------------------------------------------------
-- 2. El bus y el alojamiento de cada atleta siguen a la competición
--    · si no se oferta → siempre «no ofertado»
--    · si se oferta    → «si» o «no» (sin contestar cuenta como «no»)
-- ---------------------------------------------------------------------
create function public.ajustar_a_la_oferta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
begin
  select oferta_bus, oferta_alojamiento into c
  from public.competiciones where id_competicion = new.id_competicion;
  new.bus_equipo  := case when c.oferta_bus then coalesce(nullif(new.bus_equipo, 'no ofertado'), 'no') else 'no ofertado' end;
  new.alojamiento := case when c.oferta_alojamiento then coalesce(nullif(new.alojamiento, 'no ofertado'), 'no') else 'no ofertado' end;
  return new;
end;
$$;

create trigger ajustar_a_la_oferta
  before insert or update on public.atletas_competiciones
  for each row execute function public.ajustar_a_la_oferta();

-- Si la competición empieza o deja de ofertarlos, se ajustan sus atletas:
-- al "tocar" sus filas, el trigger de arriba las recalcula.
create function public.oferta_cambiada()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.atletas_competiciones set dorsal = dorsal where id_competicion = new.id_competicion;
  return null;
end;
$$;

create trigger oferta_cambiada
  after update on public.competiciones
  for each row
  when (old.oferta_bus is distinct from new.oferta_bus or old.oferta_alojamiento is distinct from new.oferta_alojamiento)
  execute function public.oferta_cambiada();

-- Poner al día las filas que ya hubiera
update public.atletas_competiciones set dorsal = dorsal;

-- Estas funciones solo las usan los triggers: nadie las llama desde la página
revoke execute on function public.ajustar_a_la_oferta(), public.oferta_cambiada() from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 3. «Puntúa en»: solo con una prueba en la que está inscrito
-- La clave ajena apunta a la inscripción (atleta + prueba). Si se le quita
-- de la prueba, deja de puntuar con ella.
-- "deferrable": se comprueba al terminar la operación, no a mitad.
-- ---------------------------------------------------------------------
delete from public.puntuaciones_equipo p
where not exists (select 1 from public.inscripciones_pruebas i
                  where i.dni_atleta = p.dni_atleta and i.id_prueba_competicion = p.id_prueba_competicion);

alter table public.puntuaciones_equipo
  add constraint puntuaciones_equipo_inscripcion_fkey
    foreign key (dni_atleta, id_prueba_competicion)
    references public.inscripciones_pruebas (dni_atleta, id_prueba_competicion)
    on update cascade on delete cascade
    deferrable initially deferred;


-- ---------------------------------------------------------------------
-- 4. Guardar la inscripción de un atleta, todo o nada
--
-- Uso desde la web:
--   Cronos.db.rpc("guardar_inscripcion", {
--     p_dni_atleta, p_id_competicion,
--     p_datos:   { dorsal, bus_equipo, alojamiento },
--     p_pruebas: ["id_prueba_competicion", …],   // cómo tiene que quedar
--   })
-- Sirve para apuntar y para editar. Las pruebas que ya tenía conservan su
-- resultado; las que faltan en la lista se borran.
--
-- "security invoker": trabaja con los permisos de quien la llama, así
-- que las políticas RLS siguen mandando.
-- ---------------------------------------------------------------------
create function public.guardar_inscripcion(p_dni_atleta text, p_id_competicion uuid, p_datos jsonb, p_pruebas uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if exists (select 1 from unnest(p_pruebas) as id
             where not exists (select 1 from public.pruebas_competicion pc
                               where pc.id_prueba_competicion = id and pc.id_competicion = p_id_competicion)) then
    raise exception 'CRONOS_PRUEBA_DE_OTRA_COMPETICION'
      using hint = 'Alguna de las pruebas ya no existe o es de otra competición.';
  end if;

  insert into public.atletas_competiciones as ac (dni_atleta, id_competicion, dorsal, bus_equipo, alojamiento)
  values (p_dni_atleta, p_id_competicion, (p_datos->>'dorsal')::integer, p_datos->>'bus_equipo', p_datos->>'alojamiento')
  on conflict (dni_atleta, id_competicion) do update
    set dorsal = excluded.dorsal, bus_equipo = excluded.bus_equipo, alojamiento = excluded.alojamiento;

  delete from public.inscripciones_pruebas i
  using public.pruebas_competicion pc
  where pc.id_prueba_competicion = i.id_prueba_competicion
    and pc.id_competicion = p_id_competicion
    and i.dni_atleta = p_dni_atleta
    and i.id_prueba_competicion <> all (p_pruebas);

  insert into public.inscripciones_pruebas (dni_atleta, id_prueba_competicion)
    select distinct p_dni_atleta, id from unnest(p_pruebas) as id
  on conflict do nothing;
end;
$$;


-- ---------------------------------------------------------------------
-- 5. Guardar una clasificación por equipos con quienes puntúan
--
-- Uso desde la web:
--   Cronos.db.rpc("guardar_clasificacion", {
--     p_id_clasificacion: null | "id",      // null = nueva
--     p_clasificacion: { id_competicion, nombre_clasificacion, categoria, puesto },
--     p_atletas: [{ dni_atleta, id_prueba_competicion }, …],
--   })
-- ---------------------------------------------------------------------
create function public.guardar_clasificacion(p_id_clasificacion uuid, p_clasificacion jsonb, p_atletas jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id          uuid := p_id_clasificacion;
  v_competicion uuid := (p_clasificacion->>'id_competicion')::uuid;
begin
  if coalesce(jsonb_array_length(p_atletas), 0) = 0 then
    raise exception 'CRONOS_CLASIFICACION_SIN_ATLETAS'
      using hint = 'En una clasificación por equipos tiene que puntuar al menos un atleta.';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_atletas) as a (id_prueba_competicion uuid)
             where not exists (select 1 from public.pruebas_competicion pc
                               where pc.id_prueba_competicion = a.id_prueba_competicion and pc.id_competicion = v_competicion)) then
    raise exception 'CRONOS_PRUEBA_DE_OTRA_COMPETICION'
      using hint = 'Alguna de las pruebas ya no existe o es de otra competición.';
  end if;

  if v_id is null then
    insert into public.clasificaciones_equipos (id_competicion, nombre_clasificacion, categoria, puesto)
    values (v_competicion, p_clasificacion->>'nombre_clasificacion', p_clasificacion->>'categoria', (p_clasificacion->>'puesto')::integer)
    returning id_clasificacion into v_id;
  else
    update public.clasificaciones_equipos
    set nombre_clasificacion = p_clasificacion->>'nombre_clasificacion',
        categoria = p_clasificacion->>'categoria',
        puesto = (p_clasificacion->>'puesto')::integer
    where id_clasificacion = v_id and id_competicion = v_competicion;
    if not found then
      raise exception 'CRONOS_CLASIFICACION_NO_ENCONTRADA'
        using hint = 'La clasificación ya no existe o no es de una de tus competiciones.';
    end if;
    delete from public.puntuaciones_equipo where id_clasificacion = v_id;
  end if;

  insert into public.puntuaciones_equipo (dni_atleta, id_clasificacion, id_prueba_competicion)
    select dni_atleta, v_id, id_prueba_competicion
    from jsonb_to_recordset(p_atletas) as a (dni_atleta text, id_prueba_competicion uuid);
  return v_id;
end;
$$;

-- Solo las pueden usar cuentas con sesión iniciada (y RLS decide el resto)
revoke execute on function public.guardar_inscripcion(text, uuid, jsonb, uuid[]),
                           public.guardar_clasificacion(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.guardar_inscripcion(text, uuid, jsonb, uuid[]),
                          public.guardar_clasificacion(uuid, jsonb, jsonb) to authenticated;
