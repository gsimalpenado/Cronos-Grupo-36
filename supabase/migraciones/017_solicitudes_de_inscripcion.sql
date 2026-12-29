-- =====================================================================
-- 017_solicitudes_de_inscripcion.sql · CRONOS · Pedir plaza fuera de plazo
--
-- Cambia el modelo E-R (cambio E): entidad nueva SOLICITUD DE INSCRIPCIÓN
-- (fecha, bus, alojamiento, mensaje y estado) con tres relaciones:
--   Atleta      1 ── N Solicitud            → dni_atleta en la solicitud
--   Competición 1 ── N Solicitud            → id_competicion en la solicitud
--   Solicitud   N ── M Prueba de competición → tabla solicitudes_inscripcion_pruebas
--
-- Hace falta porque «Participa en» guarda a los ya inscritos: no puede
-- guardar una petición pendiente ni una rechazada.
-- Las tablas que ya existían no cambian.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Tablas
-- ---------------------------------------------------------------------
create table public.solicitudes_inscripcion (
  id_solicitud     uuid primary key default gen_random_uuid(),
  dni_atleta       text not null references public.atletas (dni_atleta) on update cascade on delete cascade,
  id_competicion   uuid not null references public.competiciones (id_competicion) on delete cascade,
  fecha_solicitud  timestamptz not null default now(),
  bus_equipo       text not null check (bus_equipo in ('si', 'no', 'no ofertado')),
  alojamiento      text not null check (alojamiento in ('si', 'no', 'no ofertado')),
  mensaje          text not null default '' check (length(mensaje) <= 500),
  estado           text not null default 'pendiente' check (estado in ('pendiente', 'aceptada', 'rechazada'))
);
create index on public.solicitudes_inscripcion (id_competicion);
-- Una sola pendiente por atleta y competición; si se rechaza, puede pedirla otra vez
create unique index solicitudes_inscripcion_una_pendiente
  on public.solicitudes_inscripcion (dni_atleta, id_competicion) where estado = 'pendiente';

create table public.solicitudes_inscripcion_pruebas (
  id_solicitud           uuid not null references public.solicitudes_inscripcion (id_solicitud) on delete cascade,
  id_prueba_competicion  uuid not null references public.pruebas_competicion (id_prueba_competicion) on delete cascade,
  primary key (id_solicitud, id_prueba_competicion)
);
create index on public.solicitudes_inscripcion_pruebas (id_prueba_competicion);


-- ---------------------------------------------------------------------
-- 2. Seguridad: el atleta ve las suyas; las gestiona su entrenador, y solo
--    en sus propias competiciones. El atleta escribe con las funciones de abajo.
-- ---------------------------------------------------------------------
alter table public.solicitudes_inscripcion         enable row level security;
alter table public.solicitudes_inscripcion_pruebas enable row level security;

create policy "ver solicitudes_inscripcion" on public.solicitudes_inscripcion
  for select to authenticated using (public.puede_ver_atleta(dni_atleta));
create policy "gestionar solicitudes_inscripcion" on public.solicitudes_inscripcion
  for all to authenticated
  using (public.gestiona_atleta(dni_atleta) and public.es_mio(public.dueno_competicion(id_competicion)))
  with check (public.gestiona_atleta(dni_atleta) and public.es_mio(public.dueno_competicion(id_competicion)));

-- Las pruebas de una solicitud las ve quien ve la solicitud
create policy "ver solicitudes_inscripcion_pruebas" on public.solicitudes_inscripcion_pruebas
  for select to authenticated
  using (exists (select 1 from public.solicitudes_inscripcion s where s.id_solicitud = solicitudes_inscripcion_pruebas.id_solicitud));
create policy "gestionar solicitudes_inscripcion_pruebas" on public.solicitudes_inscripcion_pruebas
  for all to authenticated
  using (exists (select 1 from public.solicitudes_inscripcion s
                 where s.id_solicitud = solicitudes_inscripcion_pruebas.id_solicitud
                   and public.gestiona_atleta(s.dni_atleta) and public.es_mio(public.dueno_competicion(s.id_competicion))))
  with check (exists (select 1 from public.solicitudes_inscripcion s
                 where s.id_solicitud = solicitudes_inscripcion_pruebas.id_solicitud
                   and public.gestiona_atleta(s.dni_atleta) and public.es_mio(public.dueno_competicion(s.id_competicion))));

revoke all on public.solicitudes_inscripcion, public.solicitudes_inscripcion_pruebas from anon;
grant select, insert, update, delete on public.solicitudes_inscripcion, public.solicitudes_inscripcion_pruebas to authenticated;


-- ---------------------------------------------------------------------
-- 3. Inscribir a un atleta acepta su solicitud pendiente
-- Así, aceptar es inscribirlo (guardar_inscripcion): no puede quedar
-- aceptado sin inscribir, ni inscrito con la solicitud pendiente.
-- ---------------------------------------------------------------------
create function public.aceptar_solicitud_al_inscribir()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.solicitudes_inscripcion set estado = 'aceptada'
  where dni_atleta = new.dni_atleta and id_competicion = new.id_competicion and estado = 'pendiente';
  return null;
end;
$$;

create trigger aceptar_solicitud_al_inscribir
  after insert on public.atletas_competiciones
  for each row execute function public.aceptar_solicitud_al_inscribir();

revoke execute on function public.aceptar_solicitud_al_inscribir() from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 4. El atleta pide plaza, con el plazo ya cerrado
--   Cronos.db.rpc("solicitar_inscripcion", { p_id_competicion, p_bus, p_alojamiento, p_mensaje, p_pruebas })
-- ---------------------------------------------------------------------
create function public.solicitar_inscripcion(p_id_competicion uuid, p_bus boolean, p_alojamiento boolean, p_mensaje text, p_pruebas uuid[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dni text := public.mi_dni();
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_id  uuid;
  c     record;
begin
  if not public.tiene_rol('atleta') or v_dni is null then
    raise exception 'CRONOS_SOLO_ATLETAS' using errcode = '42501';
  end if;
  select * into c from public.competiciones
  where id_competicion = p_id_competicion and dni_entrenador = public.mi_entrenador();
  if not found then
    raise exception 'CRONOS_COMPETICION_NO_ENCONTRADA' using errcode = '42501', hint = 'Solo puedes pedir plaza en competiciones de tu entrenador.';
  end if;
  if coalesce(c.fecha_fin, c.fecha_inicio) < v_hoy then
    raise exception 'CRONOS_COMPETICION_PASADA' using hint = 'Esa competición ya ha terminado.';
  end if;
  if c.fecha_limite_inscripcion >= v_hoy then
    raise exception 'CRONOS_PLAZO_ABIERTO' using hint = 'El plazo sigue abierto: puedes inscribirte directamente.';
  end if;
  if exists (select 1 from public.atletas_competiciones where dni_atleta = v_dni and id_competicion = p_id_competicion) then
    raise exception 'CRONOS_YA_INSCRITO' using hint = 'Ya estás inscrito en esta competición.';
  end if;
  if exists (select 1 from public.solicitudes_inscripcion where dni_atleta = v_dni and id_competicion = p_id_competicion and estado = 'pendiente') then
    raise exception 'CRONOS_YA_SOLICITADA' using hint = 'Ya tienes una solicitud esperando respuesta.';
  end if;
  if coalesce(cardinality(p_pruebas), 0) = 0
     and exists (select 1 from public.pruebas_competicion where id_competicion = p_id_competicion) then
    raise exception 'CRONOS_FALTA_PRUEBA' using hint = 'Elige al menos una prueba.';
  end if;
  if exists (select 1 from unnest(p_pruebas) as id
             where not exists (select 1 from public.pruebas_competicion pc
                               where pc.id_prueba_competicion = id and pc.id_competicion = p_id_competicion)) then
    raise exception 'CRONOS_PRUEBA_DE_OTRA_COMPETICION' using hint = 'Alguna de las pruebas ya no existe o es de otra competición.';
  end if;

  insert into public.solicitudes_inscripcion (dni_atleta, id_competicion, bus_equipo, alojamiento, mensaje)
  values (v_dni, p_id_competicion,
          case when not c.oferta_bus then 'no ofertado' when p_bus then 'si' else 'no' end,
          case when not c.oferta_alojamiento then 'no ofertado' when p_alojamiento then 'si' else 'no' end,
          btrim(coalesce(p_mensaje, '')))
  returning id_solicitud into v_id;
  insert into public.solicitudes_inscripcion_pruebas (id_solicitud, id_prueba_competicion)
    select distinct v_id, id from unnest(p_pruebas) as id;
  return v_id;
end;
$$;

-- Retirar una solicitud propia que aún no tiene respuesta
create function public.anular_mi_solicitud(p_id_solicitud uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.solicitudes_inscripcion
  where id_solicitud = p_id_solicitud and dni_atleta = public.mi_dni() and estado = 'pendiente' and public.tiene_rol('atleta');
  if not found then
    raise exception 'CRONOS_SOLICITUD_NO_ENCONTRADA' using hint = 'Esa solicitud ya tiene respuesta o no es tuya.';
  end if;
end;
$$;

-- Solo las pueden usar cuentas con sesión iniciada
revoke execute on function public.solicitar_inscripcion(uuid, boolean, boolean, text, uuid[]), public.anular_mi_solicitud(uuid) from public, anon;
grant execute on function public.solicitar_inscripcion(uuid, boolean, boolean, text, uuid[]), public.anular_mi_solicitud(uuid) to authenticated;
