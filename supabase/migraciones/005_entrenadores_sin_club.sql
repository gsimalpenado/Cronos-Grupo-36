-- =====================================================================
-- 005_entrenadores_sin_club.sql · CRONOS · La app es para entrenadores,
-- no para un club.
--
--   1. REGISTRO LIBRE DE ENTRENADORES: "Soy entrenador" crea la cuenta y
--      da el rol directamente (ya no hace falta código ni aprobación).
--   2. SOLICITUD DEL ATLETA → A SU ENTRENADOR: sin código, el atleta
--      escribe el correo de su entrenador; la solicitud le llega a él y
--      es él (no un admin) quien la aprueba metiéndolo en uno de sus grupos.
--   3. CATÁLOGOS PROPIOS: ejercicios, circuitos, competiciones y pruebas
--      tienen dueño (dni_entrenador). Cada entrenador ve y gestiona los
--      suyos; sus atletas los ven. Se identifican con un id aleatorio
--      (uuid) para que dos entrenadores puedan tener "Carrera" a la vez.
--   4. PARÁMETROS COMPARTIDOS: km, duración, %VAM, %1RM y descansos son
--      solo números. Todos los usan; un entrenador puede añadir valores
--      pero solo un admin puede cambiarlos o borrarlos.
--
-- Las tablas que se rehacen (paso 3) estaban VACÍAS al escribir esta
-- migración. Por seguridad, la migración comprueba que lo siguen estando
-- y, si no, se para sin cambiar nada.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 0. COMPROBACIÓN DE SEGURIDAD: las tablas que se rehacen están vacías
-- ---------------------------------------------------------------------
do $$
declare
  t text;
  n bigint;
begin
  foreach t in array array['ejercicios', 'circuitos', 'sesiones_circuitos', 'tareas', 'circuitos_tareas',
                           'tests_1rm', 'competiciones', 'atletas_competiciones', 'pruebas',
                           'pruebas_competicion', 'inscripciones_pruebas', 'clasificaciones_equipos',
                           'puntuaciones_equipo'] loop
    execute format('select count(*) from public.%I', t) into n;
    if n > 0 then
      raise exception 'CRONOS: la tabla % tiene % filas; esta migración solo puede aplicarse con esas tablas vacías', t, n;
    end if;
  end loop;
end $$;


-- =====================================================================
-- 1 y 2. REGISTRO: entrenador libre, solicitud del atleta a su entrenador
-- =====================================================================

-- La solicitud de un atleta va dirigida a un entrenador concreto
alter table public.solicitudes_alta
  add column dni_entrenador text references public.entrenadores (dni_entrenador)
    on update cascade on delete cascade;

-- ¿Hay un entrenador activo con este correo? Devuelve su DNI (o null).
-- Interna: la usa el registro.
create function public.dni_entrenador_por_email(p_email text)
returns text
language sql stable security definer set search_path = ''
as $$
  select p.dni
  from auth.users u
  join public.perfiles p on p.id = u.id and p.estado = 'activo'
  join public.roles_usuario r on r.id_usuario = u.id and r.rol = 'entrenador'
  where lower(u.email) = lower(trim(p_email))
  limit 1;
$$;

-- Para la pantalla de registro: ¿este correo es de un entrenador de Cronos?
-- Solo responde sí o no (no da nombres ni datos).
create function public.existe_entrenador(p_email text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.dni_entrenador_por_email(p_email) is not null;
$$;

-- El registro (sustituye a la versión de 003)
create or replace function public.registrar_nuevo_usuario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  m          jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_rol      text  := m ->> 'rol';
  v_dni      text  := upper(regexp_replace(coalesce(m ->> 'dni', ''), '[\s-]', '', 'g'));
  v_nombre   text  := trim(coalesce(m ->> 'nombre_apellidos', ''));
  v_fecha    date;
  v_menor    boolean;
  v_codigo   text  := nullif(upper(trim(coalesce(m ->> 'codigo', ''))), '');
  v_version  text  := coalesce(m ->> 'version_textos', 'sin-version');
  v_dni_ent  text;
begin
  -- Cuentas creadas por otras vías: sin perfil ni rol (sin acceso)
  if coalesce(m ->> 'origen', '') <> 'registro_cronos' then
    return new;
  end if;

  if coalesce((m ->> 'acepta_terminos')::boolean, false) is not true then
    raise exception 'CRONOS_FALTAN_TERMINOS';
  end if;
  if v_rol is null or v_rol not in ('atleta', 'entrenador') then
    raise exception 'CRONOS_ROL_NO_VALIDO';
  end if;
  if length(v_nombre) < 3 then
    raise exception 'CRONOS_FALTA_NOMBRE';
  end if;
  if v_dni !~ '^[0-9XYZ][0-9]{7}[A-Z]$' then
    raise exception 'CRONOS_DNI_NO_VALIDO';
  end if;

  v_fecha := (m ->> 'fecha_nacimiento')::date;
  if v_fecha is null or v_fecha > current_date or v_fecha < date '1900-01-01' then
    raise exception 'CRONOS_FECHA_NO_VALIDA';
  end if;

  v_menor := v_fecha > (current_date - interval '14 years');
  if v_menor and coalesce(m ->> 'email_tutor', '') = '' then
    raise exception 'CRONOS_FALTA_EMAIL_TUTOR';
  end if;

  -- Un atleta sin código tiene que decir quién es su entrenador
  if v_rol = 'atleta' and v_codigo is null then
    v_dni_ent := public.dni_entrenador_por_email(coalesce(m ->> 'email_entrenador', ''));
    if v_dni_ent is null then
      raise exception 'CRONOS_ENTRENADOR_NO_ENCONTRADO';
    end if;
  end if;

  insert into public.perfiles (id, dni, nombre_apellidos, fecha_nacimiento, estado)
  values (new.id, v_dni, v_nombre, v_fecha,
          case when v_menor then 'pendiente_consentimiento' else 'activo' end);

  insert into public.consentimientos (id_usuario, tipo, aceptado, version_texto)
  values (new.id, 'terminos_privacidad', true, v_version),
         (new.id, 'uso_imagen', coalesce((m ->> 'acepta_imagen')::boolean, false), v_version);

  if v_menor then
    insert into public.consentimientos_tutor (id_usuario, email_tutor)
    values (new.id, lower(trim(m ->> 'email_tutor')));
  end if;

  if v_codigo is not null then
    -- Con código (de atleta o, si alguien lo usa, de entrenador)
    perform public.aplicar_codigo(new.id, v_codigo, v_rol);
  elsif v_rol = 'entrenador' then
    -- NUEVO: un entrenador se registra libremente
    perform public.conceder_rol_con_ficha(new.id, 'entrenador', null, null);
  else
    -- NUEVO: la solicitud del atleta va a su entrenador
    insert into public.solicitudes_alta (id_usuario, rol_solicitado, dni_entrenador, mensaje)
    values (new.id, 'atleta', v_dni_ent, nullif(trim(coalesce(m ->> 'mensaje', '')), ''));
  end if;

  return new;
end;
$$;

-- Aprobar: un admin, o EL ENTRENADOR al que va dirigida, metiendo al
-- atleta en uno de SUS grupos (sustituye a la versión de 003)
create or replace function public.aprobar_solicitud(p_id_solicitud bigint, p_grupo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.solicitudes_alta;
  v_grupo text;
begin
  select * into s from public.solicitudes_alta
    where id_solicitud = p_id_solicitud and estado = 'pendiente'
    for update;
  if not found then
    raise exception 'CRONOS_SOLICITUD_NO_ENCONTRADA';
  end if;

  v_grupo := coalesce(p_grupo, s.nombre_grupo);
  if s.rol_solicitado = 'atleta' and v_grupo is null then
    raise exception 'CRONOS_FALTA_GRUPO';
  end if;
  if not (public.tiene_rol('admin')
          or (s.rol_solicitado = 'atleta'
              and s.dni_entrenador = public.mi_dni()
              and public.es_entrenador_del_grupo(v_grupo))) then
    raise exception 'CRONOS_SIN_PERMISO';
  end if;

  perform public.conceder_rol_con_ficha(s.id_usuario, s.rol_solicitado, v_grupo, (select auth.uid()));
  update public.solicitudes_alta
    set estado = 'aprobada', nombre_grupo = v_grupo,
        revisada_por = (select auth.uid()), revisada_en = now()
    where id_solicitud = p_id_solicitud;
end;
$$;

create or replace function public.rechazar_solicitud(p_id_solicitud bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.solicitudes_alta;
begin
  select * into s from public.solicitudes_alta
    where id_solicitud = p_id_solicitud and estado = 'pendiente';
  if not found then
    raise exception 'CRONOS_SOLICITUD_NO_ENCONTRADA';
  end if;
  if not (public.tiene_rol('admin')
          or (public.tiene_rol('entrenador') and s.dni_entrenador = public.mi_dni())) then
    raise exception 'CRONOS_SIN_PERMISO';
  end if;
  update public.solicitudes_alta
    set estado = 'rechazada', revisada_por = (select auth.uid()), revisada_en = now()
    where id_solicitud = p_id_solicitud;
end;
$$;

-- Quién ve cada solicitud: el que la envió, un admin y el entrenador al que va
drop policy "ver solicitudes" on public.solicitudes_alta;
create policy "ver solicitudes" on public.solicitudes_alta
  for select to authenticated
  using (
    id_usuario = (select auth.uid())
    or public.tiene_rol('admin')
    or (public.tiene_rol('entrenador') and dni_entrenador = public.mi_dni())
  );

-- El entrenador también ve el perfil (nombre, edad) de quien le pide entrar
drop policy "ver perfiles" on public.perfiles;
create policy "ver perfiles" on public.perfiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or public.tiene_rol('admin')
    or exists (
      select 1 from public.atletas a
      where a.dni_atleta = perfiles.dni
        and public.es_entrenador_del_grupo(a.nombre_grupo)
    )
    or exists (
      select 1 from public.solicitudes_alta s
      where s.id_usuario = perfiles.id
        and s.estado = 'pendiente'
        and public.tiene_rol('entrenador')
        and s.dni_entrenador = public.mi_dni()
    )
  );


-- =====================================================================
-- 3. CATÁLOGOS PROPIOS DE CADA ENTRENADOR
-- Se rehacen las tablas (vacías) para darles dueño e id aleatorio.
-- Al borrarlas desaparecen también sus políticas; se crean de nuevo abajo.
-- =====================================================================
drop table public.puntuaciones_equipo, public.clasificaciones_equipos,
           public.inscripciones_pruebas, public.pruebas_competicion, public.pruebas,
           public.atletas_competiciones, public.competiciones,
           public.tests_1rm, public.circuitos_tareas, public.tareas,
           public.sesiones_circuitos, public.circuitos, public.ejercicios;

-- Entrenador 1 ── N Ejercicio
create table public.ejercicios (
  id_ejercicio        uuid primary key default gen_random_uuid(),
  dni_entrenador      text not null references public.entrenadores (dni_entrenador)
                        on update cascade on delete cascade,
  nombre_ejercicio    text not null,               -- carrera, press de banca…
  video_demostracion  text,
  unique (dni_entrenador, nombre_ejercicio)        -- sin repetir dentro de cada entrenador
);

-- Entrenador 1 ── N Circuito
create table public.circuitos (
  id_circuito             uuid primary key default gen_random_uuid(),
  dni_entrenador          text not null references public.entrenadores (dni_entrenador)
                            on update cascade on delete cascade,
  nombre_circuito         text not null,
  numero_bloques          integer check (numero_bloques > 0),
  descanso_entre_bloques  interval,
  unique (dni_entrenador, nombre_circuito)
);

-- Sesión N ── M Circuito
create table public.sesiones_circuitos (
  id_sesion    uuid not null references public.sesiones (id_sesion) on delete cascade,
  id_circuito  uuid not null references public.circuitos (id_circuito) on delete cascade,
  primary key (id_sesion, id_circuito)
);

-- Sesión 1 ── N Tarea · Ejercicio 1 ── N Tarea · Tarea N ── 1 Parámetros
create table public.tareas (
  id_tarea           uuid primary key default gen_random_uuid(),
  nombre_tarea       text not null,
  id_ejercicio       uuid not null references public.ejercicios (id_ejercicio) on delete restrict,
  id_sesion          uuid not null references public.sesiones (id_sesion) on delete cascade,
  parte_sesion       text check (parte_sesion in
                       ('calentamiento', 'parte principal', 'descalentamiento')),
  repeticiones       integer check (repeticiones > 0),
  duracion_descanso  interval references public.descansos_entre_repes (duracion_descanso)
                       on update cascade on delete restrict,
  km                 numeric(6,3) references public.parametros_espaciales (km)
                       on update cascade on delete restrict,
  duracion           interval references public.parametros_temporales (duracion)
                       on update cascade on delete restrict,
  porcentaje_vam     numeric(5,2) references public.parametros_intensidad_vam (porcentaje_vam)
                       on update cascade on delete restrict,
  porcentaje_1rm     numeric(5,2) references public.parametros_intensidad_1rm (porcentaje_1rm)
                       on update cascade on delete restrict
);

-- Circuito N ── M Tarea
create table public.circuitos_tareas (
  id_circuito  uuid not null references public.circuitos (id_circuito) on delete cascade,
  id_tarea     uuid not null references public.tareas (id_tarea) on delete cascade,
  primary key (id_circuito, id_tarea)
);

-- Atleta 1 ── N Test 1RM (con un ejercicio de su entrenador)
create table public.tests_1rm (
  id_test_1rm   bigint generated always as identity primary key,
  dni_atleta    text not null references public.atletas (dni_atleta)
                  on update cascade on delete cascade,
  id_ejercicio  uuid not null references public.ejercicios (id_ejercicio) on delete restrict,
  fecha         date not null default current_date,
  carga_kg      numeric(6,2) not null check (carga_kg > 0),
  repeticiones  integer not null check (repeticiones between 1 and 10),
  valor_1rm     numeric(6,2) generated always as
                  (round(0.033 * repeticiones * carga_kg + carga_kg, 2)) stored
);

-- Entrenador 1 ── N Competición
create table public.competiciones (
  id_competicion            uuid primary key default gen_random_uuid(),
  dni_entrenador            text not null references public.entrenadores (dni_entrenador)
                              on update cascade on delete cascade,
  nombre_competicion        text not null,       -- p. ej. "Cross Atapuerca"
  temporada                 text not null,       -- p. ej. "2026"
  fecha_inicio              date,
  fecha_fin                 date,
  lugar                     text,
  tipo                      text check (tipo in ('AL', 'ST', 'XC', 'popular')),
  fecha_limite_inscripcion  date,
  check (fecha_fin >= fecha_inicio),
  unique (dni_entrenador, nombre_competicion, temporada)
);

-- Atleta N ── M Competición
create table public.atletas_competiciones (
  dni_atleta      text not null references public.atletas (dni_atleta)
                    on update cascade on delete cascade,
  id_competicion  uuid not null references public.competiciones (id_competicion) on delete cascade,
  dorsal          integer,
  bus_equipo      text check (bus_equipo in ('si', 'no', 'no ofertado')),
  alojamiento     text check (alojamiento in ('si', 'no', 'no ofertado')),
  primary key (dni_atleta, id_competicion)
);

-- Entrenador 1 ── N Prueba
create table public.pruebas (
  id_prueba       uuid primary key default gen_random_uuid(),
  dni_entrenador  text not null references public.entrenadores (dni_entrenador)
                    on update cascade on delete cascade,
  nombre_prueba   text not null,                  -- p. ej. "800ml AL fem absoluto"
  disciplina      text,
  categoria       text,
  tipo            text,
  unique (dni_entrenador, nombre_prueba)
);

-- Competición 1 ── N Prueba de competición · Prueba 1 ── N Prueba de competición
create table public.pruebas_competicion (
  id_prueba_competicion      uuid primary key default gen_random_uuid(),
  nombre_prueba_competicion  text not null,
  id_prueba                  uuid not null references public.pruebas (id_prueba) on delete restrict,
  id_competicion             uuid not null references public.competiciones (id_competicion) on delete cascade,
  fase                       text check (fase in ('unica', 'clasificatoria', 'semifinal', 'final')),
  hora_prueba                time
);

-- Atleta N ── M Prueba de competición
create table public.inscripciones_pruebas (
  dni_atleta             text not null references public.atletas (dni_atleta)
                           on update cascade on delete cascade,
  id_prueba_competicion  uuid not null references public.pruebas_competicion (id_prueba_competicion)
                           on delete cascade,
  resultado              text,
  puesto                 integer check (puesto > 0),
  primary key (dni_atleta, id_prueba_competicion)
);

-- Competición 1 ── N Clasificación por equipos
create table public.clasificaciones_equipos (
  id_clasificacion      uuid primary key default gen_random_uuid(),
  nombre_clasificacion  text not null,
  id_competicion        uuid not null references public.competiciones (id_competicion) on delete cascade,
  categoria             text,
  puesto                integer check (puesto > 0)
);

-- Atleta N ── M Clasificación por equipos
create table public.puntuaciones_equipo (
  dni_atleta             text not null references public.atletas (dni_atleta)
                           on update cascade on delete cascade,
  id_clasificacion       uuid not null references public.clasificaciones_equipos (id_clasificacion)
                           on delete cascade,
  id_prueba_competicion  uuid references public.pruebas_competicion (id_prueba_competicion)
                           on delete set null,
  primary key (dni_atleta, id_clasificacion)
);


-- ---------------------------------------------------------------------
-- Funciones de ayuda para los catálogos
-- ---------------------------------------------------------------------

-- Entrenador del grupo del atleta que ha entrado (null si no es atleta)
create function public.mi_entrenador()
returns text
language sql stable security definer set search_path = ''
as $$
  select g.dni_entrenador from public.grupos_entrenamiento g
  where g.nombre_grupo = public.mi_grupo_atleta();
$$;

-- ¿Puede ver un catálogo de este dueño? (el dueño, sus atletas o un admin)
create function public.puede_ver_de(p_dni_entrenador text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.tiene_rol('admin')
      or (public.tiene_rol('entrenador') and p_dni_entrenador = public.mi_dni())
      or (p_dni_entrenador is not null and p_dni_entrenador = public.mi_entrenador());
$$;

-- ¿Puede modificar algo de este dueño? (el propio entrenador o un admin)
create function public.es_mio(p_dni_entrenador text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.tiene_rol('admin')
      or (public.tiene_rol('entrenador') and p_dni_entrenador = public.mi_dni());
$$;

-- Dueño de cada cosa
create function public.dueno_ejercicio(p_id uuid) returns text
language sql stable security definer set search_path = ''
as $$ select dni_entrenador from public.ejercicios where id_ejercicio = p_id; $$;

create function public.dueno_circuito(p_id uuid) returns text
language sql stable security definer set search_path = ''
as $$ select dni_entrenador from public.circuitos where id_circuito = p_id; $$;

create function public.dueno_competicion(p_id uuid) returns text
language sql stable security definer set search_path = ''
as $$ select dni_entrenador from public.competiciones where id_competicion = p_id; $$;

create function public.dueno_prueba(p_id uuid) returns text
language sql stable security definer set search_path = ''
as $$ select dni_entrenador from public.pruebas where id_prueba = p_id; $$;

create function public.dueno_prueba_competicion(p_id uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select c.dni_entrenador from public.pruebas_competicion pc
  join public.competiciones c on c.id_competicion = pc.id_competicion
  where pc.id_prueba_competicion = p_id;
$$;

create function public.dueno_clasificacion(p_id uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select c.dni_entrenador from public.clasificaciones_equipos ce
  join public.competiciones c on c.id_competicion = ce.id_competicion
  where ce.id_clasificacion = p_id;
$$;

revoke execute on function
  public.dni_entrenador_por_email(text), public.existe_entrenador(text),
  public.mi_entrenador(), public.puede_ver_de(text), public.es_mio(text),
  public.dueno_ejercicio(uuid), public.dueno_circuito(uuid), public.dueno_competicion(uuid),
  public.dueno_prueba(uuid), public.dueno_prueba_competicion(uuid), public.dueno_clasificacion(uuid)
from public, anon, authenticated;
-- La pantalla de registro (sin sesión) comprueba el correo del entrenador
grant execute on function public.existe_entrenador(text) to anon, authenticated;
-- Funciones que usan las políticas
grant execute on function
  public.mi_entrenador(), public.puede_ver_de(text), public.es_mio(text),
  public.dueno_ejercicio(uuid), public.dueno_circuito(uuid), public.dueno_competicion(uuid),
  public.dueno_prueba(uuid), public.dueno_prueba_competicion(uuid), public.dueno_clasificacion(uuid)
to authenticated;


-- ---------------------------------------------------------------------
-- Políticas de las tablas rehechas (mismo patrón: "ver" + "gestionar")
-- Al usar algo de un catálogo (un ejercicio en una tarea, una prueba en
-- una competición…), el "with check" exige que ese algo sea TUYO.
-- ---------------------------------------------------------------------
alter table public.ejercicios              enable row level security;
alter table public.circuitos               enable row level security;
alter table public.sesiones_circuitos      enable row level security;
alter table public.tareas                  enable row level security;
alter table public.circuitos_tareas        enable row level security;
alter table public.tests_1rm               enable row level security;
alter table public.competiciones           enable row level security;
alter table public.atletas_competiciones   enable row level security;
alter table public.pruebas                 enable row level security;
alter table public.pruebas_competicion     enable row level security;
alter table public.inscripciones_pruebas   enable row level security;
alter table public.clasificaciones_equipos enable row level security;
alter table public.puntuaciones_equipo     enable row level security;

-- Catálogos con dueño: los ve el dueño y sus atletas; los gestiona el dueño
create policy "ver ejercicios" on public.ejercicios
  for select to authenticated using (public.puede_ver_de(dni_entrenador));
create policy "gestionar ejercicios" on public.ejercicios
  for all to authenticated using (public.es_mio(dni_entrenador)) with check (public.es_mio(dni_entrenador));

create policy "ver circuitos" on public.circuitos
  for select to authenticated using (public.puede_ver_de(dni_entrenador));
create policy "gestionar circuitos" on public.circuitos
  for all to authenticated using (public.es_mio(dni_entrenador)) with check (public.es_mio(dni_entrenador));

create policy "ver competiciones" on public.competiciones
  for select to authenticated using (public.puede_ver_de(dni_entrenador));
create policy "gestionar competiciones" on public.competiciones
  for all to authenticated using (public.es_mio(dni_entrenador)) with check (public.es_mio(dni_entrenador));

create policy "ver pruebas" on public.pruebas
  for select to authenticated using (public.puede_ver_de(dni_entrenador));
create policy "gestionar pruebas" on public.pruebas
  for all to authenticated using (public.es_mio(dni_entrenador)) with check (public.es_mio(dni_entrenador));

-- De una competición: su dueño es el de la competición
create policy "ver pruebas_competicion" on public.pruebas_competicion
  for select to authenticated using (public.puede_ver_de(public.dueno_competicion(id_competicion)));
create policy "gestionar pruebas_competicion" on public.pruebas_competicion
  for all to authenticated
  using (public.es_mio(public.dueno_competicion(id_competicion)))
  with check (public.es_mio(public.dueno_competicion(id_competicion))
              and public.es_mio(public.dueno_prueba(id_prueba)));

create policy "ver clasificaciones_equipos" on public.clasificaciones_equipos
  for select to authenticated using (public.puede_ver_de(public.dueno_competicion(id_competicion)));
create policy "gestionar clasificaciones_equipos" on public.clasificaciones_equipos
  for all to authenticated
  using (public.es_mio(public.dueno_competicion(id_competicion)))
  with check (public.es_mio(public.dueno_competicion(id_competicion)));

-- Planificación (por grupo, como en 004) + que el ejercicio/circuito sea tuyo
create policy "ver tareas" on public.tareas
  for select to authenticated using (public.puede_ver_grupo(public.grupo_de_sesion(id_sesion)));
create policy "gestionar tareas" on public.tareas
  for all to authenticated
  using (public.gestiona_grupo(public.grupo_de_sesion(id_sesion)))
  with check (public.gestiona_grupo(public.grupo_de_sesion(id_sesion))
              and public.es_mio(public.dueno_ejercicio(id_ejercicio)));

create policy "ver sesiones_circuitos" on public.sesiones_circuitos
  for select to authenticated using (public.puede_ver_grupo(public.grupo_de_sesion(id_sesion)));
create policy "gestionar sesiones_circuitos" on public.sesiones_circuitos
  for all to authenticated
  using (public.gestiona_grupo(public.grupo_de_sesion(id_sesion)))
  with check (public.gestiona_grupo(public.grupo_de_sesion(id_sesion))
              and public.es_mio(public.dueno_circuito(id_circuito)));

create policy "ver circuitos_tareas" on public.circuitos_tareas
  for select to authenticated using (public.puede_ver_grupo(public.grupo_de_tarea(id_tarea)));
create policy "gestionar circuitos_tareas" on public.circuitos_tareas
  for all to authenticated
  using (public.gestiona_grupo(public.grupo_de_tarea(id_tarea)))
  with check (public.gestiona_grupo(public.grupo_de_tarea(id_tarea))
              and public.es_mio(public.dueno_circuito(id_circuito)));

-- Datos de cada atleta (como en 004) + que el ejercicio/competición sea tuyo
create policy "ver tests_1rm" on public.tests_1rm
  for select to authenticated using (public.puede_ver_atleta(dni_atleta));
create policy "gestionar tests_1rm" on public.tests_1rm
  for all to authenticated
  using (public.gestiona_atleta(dni_atleta))
  with check (public.gestiona_atleta(dni_atleta) and public.es_mio(public.dueno_ejercicio(id_ejercicio)));

create policy "ver atletas_competiciones" on public.atletas_competiciones
  for select to authenticated using (public.puede_ver_atleta(dni_atleta));
create policy "gestionar atletas_competiciones" on public.atletas_competiciones
  for all to authenticated
  using (public.gestiona_atleta(dni_atleta))
  with check (public.gestiona_atleta(dni_atleta) and public.es_mio(public.dueno_competicion(id_competicion)));

create policy "ver inscripciones_pruebas" on public.inscripciones_pruebas
  for select to authenticated using (public.puede_ver_atleta(dni_atleta));
create policy "gestionar inscripciones_pruebas" on public.inscripciones_pruebas
  for all to authenticated
  using (public.gestiona_atleta(dni_atleta))
  with check (public.gestiona_atleta(dni_atleta)
              and public.es_mio(public.dueno_prueba_competicion(id_prueba_competicion)));

create policy "ver puntuaciones_equipo" on public.puntuaciones_equipo
  for select to authenticated using (public.puede_ver_atleta(dni_atleta));
create policy "gestionar puntuaciones_equipo" on public.puntuaciones_equipo
  for all to authenticated
  using (public.gestiona_atleta(dni_atleta))
  with check (public.gestiona_atleta(dni_atleta)
              and public.es_mio(public.dueno_clasificacion(id_clasificacion)));


-- =====================================================================
-- 4. PARÁMETROS COMPARTIDOS: todos ven; entrenadores añaden; solo un
--    admin cambia o borra (para que nadie estropee los de otro)
-- =====================================================================
drop policy "gestionar parametros_espaciales"     on public.parametros_espaciales;
drop policy "gestionar parametros_temporales"     on public.parametros_temporales;
drop policy "gestionar parametros_intensidad_vam" on public.parametros_intensidad_vam;
drop policy "gestionar parametros_intensidad_1rm" on public.parametros_intensidad_1rm;
drop policy "gestionar descansos_entre_repes"     on public.descansos_entre_repes;

create policy "añadir parametros_espaciales" on public.parametros_espaciales
  for insert to authenticated with check (public.gestiona_catalogos());
create policy "admin gestiona parametros_espaciales" on public.parametros_espaciales
  for all to authenticated using (public.tiene_rol('admin')) with check (public.tiene_rol('admin'));

create policy "añadir parametros_temporales" on public.parametros_temporales
  for insert to authenticated with check (public.gestiona_catalogos());
create policy "admin gestiona parametros_temporales" on public.parametros_temporales
  for all to authenticated using (public.tiene_rol('admin')) with check (public.tiene_rol('admin'));

create policy "añadir parametros_intensidad_vam" on public.parametros_intensidad_vam
  for insert to authenticated with check (public.gestiona_catalogos());
create policy "admin gestiona parametros_intensidad_vam" on public.parametros_intensidad_vam
  for all to authenticated using (public.tiene_rol('admin')) with check (public.tiene_rol('admin'));

create policy "añadir parametros_intensidad_1rm" on public.parametros_intensidad_1rm
  for insert to authenticated with check (public.gestiona_catalogos());
create policy "admin gestiona parametros_intensidad_1rm" on public.parametros_intensidad_1rm
  for all to authenticated using (public.tiene_rol('admin')) with check (public.tiene_rol('admin'));

create policy "añadir descansos_entre_repes" on public.descansos_entre_repes
  for insert to authenticated with check (public.gestiona_catalogos());
create policy "admin gestiona descansos_entre_repes" on public.descansos_entre_repes
  for all to authenticated using (public.tiene_rol('admin')) with check (public.tiene_rol('admin'));
