-- =====================================================================
-- 001_tablas.sql · CRONOS · Modelo de datos inicial
-- Traducción de docs/modelo-er.png a PostgreSQL (Supabase).
--
-- Convenciones:
--   * Nombres en español, minúsculas, sin tildes, palabras separadas por _.
--   * Claves primarias naturales (DNI, nombres) tal como están en el diagrama,
--     salvo sesiones y tareas: usan un identificador aleatorio (uuid) porque
--     su nombre se puede repetir ("Calentamiento" en muchas sesiones).
--   * ON UPDATE CASCADE en todas las claves foráneas: si cambia un nombre o
--     un DNI, el cambio se propaga solo a las tablas que lo usan.
--   * Las tablas se crean en orden: primero las que no dependen de nadie.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. PERSONAS Y GRUPOS
-- ---------------------------------------------------------------------

create table entrenadores (
  dni_entrenador    text primary key,
  nombre_apellidos  text not null
);

-- Entrenador 1 ── Dirige ── N Grupo de entrenamiento
create table grupos_entrenamiento (
  nombre_grupo    text primary key,
  especialidad    text,
  dni_entrenador  text references entrenadores (dni_entrenador)
                    on update cascade on delete set null
);

-- Grupo 1 ── Pertenece ── N Atleta
create table atletas (
  dni_atleta           text primary key,
  nombre_apellidos     text not null,
  fecha_nacimiento     date,
  sexo                 text check (sexo in ('femenino', 'masculino')),
  categoria_deportiva  text,
  nombre_grupo         text references grupos_entrenamiento (nombre_grupo)
                         on update cascade on delete set null
);


-- ---------------------------------------------------------------------
-- 2. PLANIFICACIÓN: semanas, sesiones, circuitos y tareas
-- ---------------------------------------------------------------------

-- Grupo 1 ── Realiza ── N Semana
-- Clave primaria compuesta, como en el diagrama: fecha de inicio + tipo + grupo.
create table semanas (
  fecha_inicio        date not null,
  tipo_planificacion  text not null,  -- semana normal, semana lesionados, semana competición…
  nombre_grupo        text not null references grupos_entrenamiento (nombre_grupo)
                        on update cascade on delete cascade,
  volumen_km          numeric(6,2) check (volumen_km >= 0),
  primary key (fecha_inicio, tipo_planificacion, nombre_grupo)
);

-- Atleta N ── Sigue ── M Semana
create table atletas_semanas (
  dni_atleta          text not null references atletas (dni_atleta)
                        on update cascade on delete cascade,
  fecha_inicio        date not null,
  tipo_planificacion  text not null,
  nombre_grupo        text not null,
  primary key (dni_atleta, fecha_inicio, tipo_planificacion, nombre_grupo),
  foreign key (fecha_inicio, tipo_planificacion, nombre_grupo)
    references semanas (fecha_inicio, tipo_planificacion, nombre_grupo)
    on update cascade on delete cascade
);

-- Semana 1 ── Contiene ── N Sesión
create table sesiones (
  id_sesion           uuid primary key default gen_random_uuid(),
  nombre_sesion       text not null,
  fecha               date,
  hora                time,
  volumen_km          numeric(6,2) check (volumen_km >= 0),
  tipo_sesion         text,           -- gym, series, rodaje…
  fecha_inicio        date not null,
  tipo_planificacion  text not null,
  nombre_grupo        text not null,
  foreign key (fecha_inicio, tipo_planificacion, nombre_grupo)
    references semanas (fecha_inicio, tipo_planificacion, nombre_grupo)
    on update cascade on delete cascade
);

create table ejercicios (
  nombre_ejercicio    text primary key,  -- carrera, press de banca, rotación de cadera…
  video_demostracion  text               -- enlace al vídeo
);

create table circuitos (
  nombre_circuito         text primary key,
  numero_bloques          integer check (numero_bloques > 0),
  descanso_entre_bloques  interval
);

-- Sesión N ── Contiene ── M Circuito
create table sesiones_circuitos (
  id_sesion        uuid not null references sesiones (id_sesion)
                     on delete cascade,
  nombre_circuito  text not null references circuitos (nombre_circuito)
                     on update cascade on delete cascade,
  primary key (id_sesion, nombre_circuito)
);

-- Catálogos de parámetros de una tarea (cada uno: Tarea N ── tiene ── 1 Parámetro)
create table descansos_entre_repes (
  duracion_descanso  interval primary key
);

create table parametros_espaciales (
  km  numeric(6,3) primary key check (km > 0)
);

create table parametros_temporales (
  duracion  interval primary key
);

create table parametros_intensidad_vam (
  porcentaje_vam  numeric(5,2) primary key check (porcentaje_vam > 0)
);

create table parametros_intensidad_1rm (
  porcentaje_1rm  numeric(5,2) primary key check (porcentaje_1rm > 0)
);

-- Sesión 1 ── Contiene ── N Tarea (toda tarea es de una sesión, también
--                                   las que forman parte de un circuito)
-- Ejercicio 1 ── Contiene ── N Tarea
-- Tarea N ── tiene ── 1 de cada catálogo de parámetros (todos opcionales)
create table tareas (
  id_tarea           uuid primary key default gen_random_uuid(),
  nombre_tarea       text not null,
  nombre_ejercicio   text not null references ejercicios (nombre_ejercicio)
                       on update cascade on delete restrict,
  id_sesion          uuid not null references sesiones (id_sesion)
                       on delete cascade,
  parte_sesion       text check (parte_sesion in
                       ('calentamiento', 'parte principal', 'descalentamiento')),
  repeticiones       integer check (repeticiones > 0),
  duracion_descanso  interval references descansos_entre_repes (duracion_descanso)
                       on update cascade on delete restrict,
  km                 numeric(6,3) references parametros_espaciales (km)
                       on update cascade on delete restrict,
  duracion           interval references parametros_temporales (duracion)
                       on update cascade on delete restrict,
  porcentaje_vam     numeric(5,2) references parametros_intensidad_vam (porcentaje_vam)
                       on update cascade on delete restrict,
  porcentaje_1rm     numeric(5,2) references parametros_intensidad_1rm (porcentaje_1rm)
                       on update cascade on delete restrict
);

-- Circuito M ── Contiene ── N Tarea
create table circuitos_tareas (
  nombre_circuito  text not null references circuitos (nombre_circuito)
                     on update cascade on delete cascade,
  id_tarea         uuid not null references tareas (id_tarea)
                     on delete cascade,
  primary key (nombre_circuito, id_tarea)
);


-- ---------------------------------------------------------------------
-- 3. TESTS DE VALORACIÓN
-- ---------------------------------------------------------------------

-- Atleta 1 ── Realiza ── N Test VAM (test de Brue)
-- Los dos valores en azul del diagrama se calculan solos (columnas generadas):
--   % siguiente nivel = 100 · segundos aguantados / 60
--   VAM (km/h)        = velocidad último nivel + (% siguiente nivel / 100) · 0,5
create table tests_vam (
  id_test_vam                  bigint generated always as identity primary key,
  dni_atleta                   text not null references atletas (dni_atleta)
                                 on update cascade on delete cascade,
  fecha                        date not null default current_date,
  velocidad_ultimo_nivel       numeric(4,1) not null check (velocidad_ultimo_nivel > 0),
  segundos_aguantados          integer not null default 0
                                 check (segundos_aguantados between 0 and 59),
  porcentaje_siguiente_nivel   numeric(5,2) generated always as
                                 (round(segundos_aguantados * 100.0 / 60, 2)) stored,
  vam                          numeric(4,2) generated always as
                                 (round(velocidad_ultimo_nivel + segundos_aguantados / 60.0 * 0.5, 2)) stored
);

-- Test VAM 1 ── N Métricas VAM
create table metricas_vam (
  id_metrica   bigint generated always as identity primary key,
  id_test_vam  bigint not null references tests_vam (id_test_vam)
                 on delete cascade,
  tiempo       interval,
  vam          numeric(4,2),
  fcmax        integer check (fcmax between 60 and 250)
);

-- Atleta 1 ── Realiza ── N Test 1RM
-- Valor 1RM con la fórmula de Epley: 1RM = 0,033 · repeticiones · carga + carga
create table tests_1rm (
  id_test_1rm       bigint generated always as identity primary key,
  dni_atleta        text not null references atletas (dni_atleta)
                      on update cascade on delete cascade,
  nombre_ejercicio  text not null references ejercicios (nombre_ejercicio)
                      on update cascade on delete restrict,
  fecha             date not null default current_date,
  carga_kg          numeric(6,2) not null check (carga_kg > 0),
  repeticiones      integer not null check (repeticiones between 1 and 10),
  valor_1rm         numeric(6,2) generated always as
                      (round(0.033 * repeticiones * carga_kg + carga_kg, 2)) stored
);


-- ---------------------------------------------------------------------
-- 4. COMPETICIÓN
-- ---------------------------------------------------------------------

create table competiciones (
  nombre_competicion        text primary key,  -- nombre + temporada, p. ej. "Cross Atapuerca 2026"
  temporada                 text not null,
  fecha_inicio              date,
  fecha_fin                 date,
  lugar                     text,
  tipo                      text check (tipo in ('AL', 'ST', 'XC', 'popular')),
  fecha_limite_inscripcion  date,
  check (fecha_fin >= fecha_inicio)
);

-- Atleta N ── Participa en ── M Competición
create table atletas_competiciones (
  dni_atleta          text not null references atletas (dni_atleta)
                        on update cascade on delete cascade,
  nombre_competicion  text not null references competiciones (nombre_competicion)
                        on update cascade on delete cascade,
  dorsal              integer,
  bus_equipo          text check (bus_equipo in ('si', 'no', 'no ofertado')),
  alojamiento         text check (alojamiento in ('si', 'no', 'no ofertado')),
  primary key (dni_atleta, nombre_competicion)
);

create table pruebas (
  nombre_prueba  text primary key,  -- p. ej. "800ml AL fem absoluto"
  disciplina     text,              -- 800, altura, 400mh…
  categoria      text,
  tipo           text               -- campo a través, ST, AL…
);

-- Competición 1 ── Contiene ── N Pruebas de competición
-- Prueba      1 ── Pertenece a ── N Pruebas de competición
create table pruebas_competicion (
  nombre_prueba_competicion  text primary key,  -- p. ej. "Cross Atapuerca 2026 6313m sub23 fem"
  nombre_prueba              text not null references pruebas (nombre_prueba)
                               on update cascade on delete restrict,
  nombre_competicion         text not null references competiciones (nombre_competicion)
                               on update cascade on delete cascade,
  fase                       text check (fase in ('unica', 'clasificatoria', 'semifinal', 'final')),
  hora_prueba                time
);

-- Atleta N ── Está inscrita en ── M Pruebas de competición
create table inscripciones_pruebas (
  dni_atleta                 text not null references atletas (dni_atleta)
                               on update cascade on delete cascade,
  nombre_prueba_competicion  text not null references pruebas_competicion (nombre_prueba_competicion)
                               on update cascade on delete cascade,
  resultado                  text,     -- marca (00:00) o dnf, dns, dq
  puesto                     integer check (puesto > 0),
  primary key (dni_atleta, nombre_prueba_competicion)
);

-- Competición 1 ── Tiene ── N Clasificación por equipos
create table clasificaciones_equipos (
  nombre_clasificacion  text primary key,  -- p. ej. "Campeonato de Galicia masculino sub26 AL"
  nombre_competicion    text not null references competiciones (nombre_competicion)
                          on update cascade on delete cascade,
  categoria             text,
  puesto                integer check (puesto > 0)
);

-- Atleta N ── Puntúa en ── M Clasificación por equipos
-- (con la prueba de competición con la que puntúa)
create table puntuaciones_equipo (
  dni_atleta                 text not null references atletas (dni_atleta)
                               on update cascade on delete cascade,
  nombre_clasificacion       text not null references clasificaciones_equipos (nombre_clasificacion)
                               on update cascade on delete cascade,
  nombre_prueba_competicion  text references pruebas_competicion (nombre_prueba_competicion)
                               on update cascade on delete set null,
  primary key (dni_atleta, nombre_clasificacion)
);
