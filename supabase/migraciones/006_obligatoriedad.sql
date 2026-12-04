-- =====================================================================
-- 006_obligatoriedad.sql · CRONOS · Relaciones obligatorias
--
-- Aprobado por el grupo tras revisar la obligatoriedad del modelo E-R:
--   1. Un GRUPO siempre tiene ENTRENADOR (Dirige: Grupo (1,1)).
--      Se borra antes el grupo de prueba "Medio Fondo", que no tenía.
--   2. SIGUE: un atleta solo puede seguir semanas de SU grupo.
--   3. Toda SOLICITUD de un atleta va dirigida a un ENTRENADOR
--      (Entrenador–Solicitud: Solicitud (1,1) para atletas).
--   4. ESTÁ INSCRITA EN: para inscribirse en una prueba hay que
--      participar en su competición. Si se quita la participación, se
--      quitan también sus inscripciones en las pruebas de esa competición.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Grupo con entrenador obligatorio
-- ---------------------------------------------------------------------

-- Borrar los grupos sin entrenador (solo "Medio Fondo", grupo de prueba
-- sin atletas ni semanas; su código de invitación se borra en cascada).
delete from public.grupos_entrenamiento where dni_entrenador is null;

alter table public.grupos_entrenamiento
  alter column dni_entrenador set not null;

-- Si se borra un entrenador, se borran sus grupos (y en cascada su
-- planificación). Sus atletas se quedan, sin grupo.
alter table public.grupos_entrenamiento
  drop constraint grupos_entrenamiento_dni_entrenador_fkey,
  add constraint grupos_entrenamiento_dni_entrenador_fkey
    foreign key (dni_entrenador) references public.entrenadores (dni_entrenador)
    on update cascade on delete cascade;


-- ---------------------------------------------------------------------
-- 2. Sigue: solo semanas del grupo del atleta
-- Un CHECK no puede mirar otra tabla, así que se usa un trigger: una
-- función que se ejecuta antes de guardar cada fila y la rechaza si no
-- cumple la regla. Así vale para todos (también para el admin).
-- ---------------------------------------------------------------------
create function public.comprobar_atleta_semana()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.atletas
    where dni_atleta = new.dni_atleta and nombre_grupo = new.nombre_grupo
  ) then
    raise exception 'CRONOS_SEMANA_DE_OTRO_GRUPO'
      using hint = 'Un atleta solo puede seguir semanas de su propio grupo.';
  end if;
  return new;
end;
$$;

create trigger comprobar_atleta_semana
  before insert or update on public.atletas_semanas
  for each row execute function public.comprobar_atleta_semana();


-- ---------------------------------------------------------------------
-- 3. Solicitud de atleta: siempre dirigida a un entrenador
-- ---------------------------------------------------------------------
alter table public.solicitudes_alta
  add constraint solicitud_atleta_con_entrenador
    check (rol_solicitado <> 'atleta' or dni_entrenador is not null);


-- ---------------------------------------------------------------------
-- 4. Está inscrita en: hay que participar en la competición
-- ---------------------------------------------------------------------
create function public.comprobar_inscripcion_prueba()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.pruebas_competicion pc
    join public.atletas_competiciones ac
      on ac.id_competicion = pc.id_competicion and ac.dni_atleta = new.dni_atleta
    where pc.id_prueba_competicion = new.id_prueba_competicion
  ) then
    raise exception 'CRONOS_NO_PARTICIPA_EN_LA_COMPETICION'
      using hint = 'Primero hay que apuntar al atleta a la competición (Participa en).';
  end if;
  return new;
end;
$$;

create trigger comprobar_inscripcion_prueba
  before insert or update on public.inscripciones_pruebas
  for each row execute function public.comprobar_inscripcion_prueba();

-- Al quitar a un atleta de una competición, se quitan sus inscripciones
-- en las pruebas de esa competición (si no, quedarían "colgadas").
create function public.quitar_inscripciones_al_dejar_competicion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.inscripciones_pruebas ip
  using public.pruebas_competicion pc
  where pc.id_prueba_competicion = ip.id_prueba_competicion
    and pc.id_competicion = old.id_competicion
    and ip.dni_atleta = old.dni_atleta;
  return old;
end;
$$;

create trigger quitar_inscripciones_al_dejar_competicion
  after delete on public.atletas_competiciones
  for each row execute function public.quitar_inscripciones_al_dejar_competicion();

-- Estas funciones solo las usan los triggers: nadie las llama desde la página
revoke execute on function
  public.comprobar_atleta_semana(),
  public.comprobar_inscripcion_prueba(),
  public.quitar_inscripciones_al_dejar_competicion()
from public, anon, authenticated;
