-- =====================================================================
-- 004_seguridad_por_rol.sql · CRONOS · Cada rol ve y toca solo lo suyo
--
-- Sustituye las 26 políticas de 002 ("cualquiera con sesión puede hacerlo
-- todo") por políticas según el rol (migración 003):
--
--   ADMIN       → todo, en todas las tablas.
--   ENTRENADOR  → sus grupos: atletas, planificación, tests e inscripciones
--                 de esos grupos. Puede crear grupos nuevos (suyos).
--                 Catálogos compartidos (ejercicios, parámetros, circuitos,
--                 competiciones, pruebas): leer y modificar.
--   ATLETA      → solo lectura: su ficha, sus tests, sus inscripciones y
--                 resultados, la planificación de su grupo y los catálogos.
--   SIN ROL     → nada (solicitud pendiente, menor sin consentimiento…).
--   SIN SESIÓN  → nada.
--
-- Después de aplicar esta migración ya se puede activar el registro
-- público en Supabase (Authentication → Allow new users to sign up).
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. FUNCIONES DE AYUDA NUEVAS
-- Todas son "security definer": leen las tablas sin pasar por sus propias
-- políticas. Así una política de "atletas" puede consultar "atletas" sin
-- entrar en un bucle infinito.
-- ---------------------------------------------------------------------

-- ¿Tiene la cuenta actual al menos un rol y está activa?
create function public.tiene_algun_rol()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.roles_usuario ru
    join public.perfiles p on p.id = ru.id_usuario
    where ru.id_usuario = (select auth.uid()) and p.estado = 'activo'
  );
$$;

-- Grupo de la cuenta actual como atleta (null si no es atleta)
create function public.mi_grupo_atleta()
returns text
language sql stable security definer set search_path = ''
as $$
  select a.nombre_grupo from public.atletas a
  where public.tiene_rol('atleta') and a.dni_atleta = public.mi_dni();
$$;

-- ¿Puede la cuenta actual VER los datos de este grupo?
create function public.puede_ver_grupo(p_grupo text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.tiene_rol('admin')
      or public.es_entrenador_del_grupo(p_grupo)
      or (p_grupo is not null and p_grupo = public.mi_grupo_atleta());
$$;

-- ¿Puede la cuenta actual MODIFICAR los datos de este grupo?
create function public.gestiona_grupo(p_grupo text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.tiene_rol('admin') or public.es_entrenador_del_grupo(p_grupo);
$$;

-- ¿Puede ver los datos personales de este atleta? (él mismo, su entrenador o admin)
create function public.puede_ver_atleta(p_dni text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.tiene_rol('admin')
      or (public.tiene_rol('atleta') and p_dni = public.mi_dni())
      or exists (select 1 from public.atletas a
                 where a.dni_atleta = p_dni and public.es_entrenador_del_grupo(a.nombre_grupo));
$$;

-- ¿Puede modificar los datos de este atleta? (su entrenador o admin)
create function public.gestiona_atleta(p_dni text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.tiene_rol('admin')
      or exists (select 1 from public.atletas a
                 where a.dni_atleta = p_dni and public.es_entrenador_del_grupo(a.nombre_grupo));
$$;

-- Grupo al que pertenece una sesión, una tarea o un test VAM
create function public.grupo_de_sesion(p_id_sesion uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select nombre_grupo from public.sesiones where id_sesion = p_id_sesion;
$$;

create function public.grupo_de_tarea(p_id_tarea uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select s.nombre_grupo from public.tareas t
  join public.sesiones s on s.id_sesion = t.id_sesion
  where t.id_tarea = p_id_tarea;
$$;

create function public.atleta_de_test_vam(p_id_test bigint)
returns text
language sql stable security definer set search_path = ''
as $$
  select dni_atleta from public.tests_vam where id_test_vam = p_id_test;
$$;

-- ¿Es entrenador (de algún grupo o no) o admin? Para los catálogos compartidos.
create function public.gestiona_catalogos()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.tiene_rol('admin') or public.tiene_rol('entrenador');
$$;

revoke execute on function
  public.tiene_algun_rol(), public.mi_grupo_atleta(), public.puede_ver_grupo(text),
  public.gestiona_grupo(text), public.puede_ver_atleta(text), public.gestiona_atleta(text),
  public.grupo_de_sesion(uuid), public.grupo_de_tarea(uuid), public.atleta_de_test_vam(bigint),
  public.gestiona_catalogos()
from public, anon;
grant execute on function
  public.tiene_algun_rol(), public.mi_grupo_atleta(), public.puede_ver_grupo(text),
  public.gestiona_grupo(text), public.puede_ver_atleta(text), public.gestiona_atleta(text),
  public.grupo_de_sesion(uuid), public.grupo_de_tarea(uuid), public.atleta_de_test_vam(bigint),
  public.gestiona_catalogos()
to authenticated;


-- ---------------------------------------------------------------------
-- 2. QUITAR LAS POLÍTICAS DE 002
-- ---------------------------------------------------------------------
drop policy "usuarios con sesion gestionan entrenadores"              on public.entrenadores;
drop policy "usuarios con sesion gestionan grupos_entrenamiento"      on public.grupos_entrenamiento;
drop policy "usuarios con sesion gestionan atletas"                   on public.atletas;
drop policy "usuarios con sesion gestionan semanas"                   on public.semanas;
drop policy "usuarios con sesion gestionan atletas_semanas"           on public.atletas_semanas;
drop policy "usuarios con sesion gestionan sesiones"                  on public.sesiones;
drop policy "usuarios con sesion gestionan ejercicios"                on public.ejercicios;
drop policy "usuarios con sesion gestionan circuitos"                 on public.circuitos;
drop policy "usuarios con sesion gestionan sesiones_circuitos"        on public.sesiones_circuitos;
drop policy "usuarios con sesion gestionan tareas"                    on public.tareas;
drop policy "usuarios con sesion gestionan circuitos_tareas"          on public.circuitos_tareas;
drop policy "usuarios con sesion gestionan descansos_entre_repes"     on public.descansos_entre_repes;
drop policy "usuarios con sesion gestionan parametros_espaciales"     on public.parametros_espaciales;
drop policy "usuarios con sesion gestionan parametros_temporales"     on public.parametros_temporales;
drop policy "usuarios con sesion gestionan parametros_intensidad_vam" on public.parametros_intensidad_vam;
drop policy "usuarios con sesion gestionan parametros_intensidad_1rm" on public.parametros_intensidad_1rm;
drop policy "usuarios con sesion gestionan tests_vam"                 on public.tests_vam;
drop policy "usuarios con sesion gestionan metricas_vam"              on public.metricas_vam;
drop policy "usuarios con sesion gestionan tests_1rm"                 on public.tests_1rm;
drop policy "usuarios con sesion gestionan competiciones"             on public.competiciones;
drop policy "usuarios con sesion gestionan atletas_competiciones"     on public.atletas_competiciones;
drop policy "usuarios con sesion gestionan pruebas"                   on public.pruebas;
drop policy "usuarios con sesion gestionan pruebas_competicion"       on public.pruebas_competicion;
drop policy "usuarios con sesion gestionan inscripciones_pruebas"     on public.inscripciones_pruebas;
drop policy "usuarios con sesion gestionan clasificaciones_equipos"   on public.clasificaciones_equipos;
drop policy "usuarios con sesion gestionan puntuaciones_equipo"       on public.puntuaciones_equipo;


-- ---------------------------------------------------------------------
-- 3. POLÍTICAS NUEVAS
-- Patrón: en cada tabla hay
--   * una política de LECTURA  (for select) → quién la ve
--   * una política de GESTIÓN  (for all)    → quién crea, modifica y borra
-- "using" decide sobre las filas que ya existen; "with check", sobre las
-- filas nuevas o modificadas (que no puedas "mover" una fila a un grupo
-- que no es tuyo).
-- ---------------------------------------------------------------------

-- ===== PERSONAS Y GRUPOS =====

-- ENTRENADORES: todos los que tienen rol ven los nombres de los entrenadores.
-- Cada entrenador modifica su propia ficha; el admin, todas.
create policy "ver entrenadores" on public.entrenadores
  for select to authenticated using (public.tiene_algun_rol());
create policy "gestionar entrenadores" on public.entrenadores
  for all to authenticated
  using (public.tiene_rol('admin') or (public.tiene_rol('entrenador') and dni_entrenador = public.mi_dni()))
  with check (public.tiene_rol('admin') or (public.tiene_rol('entrenador') and dni_entrenador = public.mi_dni()));

-- GRUPOS: los ve su entrenador, sus atletas y el admin. Un entrenador puede
-- crear grupos nuevos, pero solo a su nombre.
create policy "ver grupos" on public.grupos_entrenamiento
  for select to authenticated using (public.puede_ver_grupo(nombre_grupo));
create policy "gestionar grupos" on public.grupos_entrenamiento
  for all to authenticated
  using (public.gestiona_grupo(nombre_grupo))
  with check (public.tiene_rol('admin')
              or (public.tiene_rol('entrenador') and dni_entrenador = public.mi_dni()));

-- ATLETAS: datos personales (DNI, nacimiento…). Cada atleta ve solo SU ficha
-- (no la de sus compañeros); su entrenador ve las de su grupo.
create policy "ver atletas" on public.atletas
  for select to authenticated using (public.puede_ver_atleta(dni_atleta));
create policy "gestionar atletas" on public.atletas
  for all to authenticated
  using (public.gestiona_grupo(nombre_grupo))
  with check (public.gestiona_grupo(nombre_grupo));


-- ===== PLANIFICACIÓN (por grupo) =====

-- SEMANAS y SESIONES llevan el grupo en la propia fila.
create policy "ver semanas" on public.semanas
  for select to authenticated using (public.puede_ver_grupo(nombre_grupo));
create policy "gestionar semanas" on public.semanas
  for all to authenticated
  using (public.gestiona_grupo(nombre_grupo)) with check (public.gestiona_grupo(nombre_grupo));

create policy "ver sesiones" on public.sesiones
  for select to authenticated using (public.puede_ver_grupo(nombre_grupo));
create policy "gestionar sesiones" on public.sesiones
  for all to authenticated
  using (public.gestiona_grupo(nombre_grupo)) with check (public.gestiona_grupo(nombre_grupo));

-- QUÉ ATLETA SIGUE QUÉ SEMANA: el atleta ve solo las suyas.
create policy "ver atletas_semanas" on public.atletas_semanas
  for select to authenticated
  using (public.gestiona_grupo(nombre_grupo)
         or (public.tiene_rol('atleta') and dni_atleta = public.mi_dni()));
create policy "gestionar atletas_semanas" on public.atletas_semanas
  for all to authenticated
  using (public.gestiona_grupo(nombre_grupo)) with check (public.gestiona_grupo(nombre_grupo));

-- TAREAS y SESIONES_CIRCUITOS: el grupo se saca de su sesión.
create policy "ver tareas" on public.tareas
  for select to authenticated using (public.puede_ver_grupo(public.grupo_de_sesion(id_sesion)));
create policy "gestionar tareas" on public.tareas
  for all to authenticated
  using (public.gestiona_grupo(public.grupo_de_sesion(id_sesion)))
  with check (public.gestiona_grupo(public.grupo_de_sesion(id_sesion)));

create policy "ver sesiones_circuitos" on public.sesiones_circuitos
  for select to authenticated using (public.puede_ver_grupo(public.grupo_de_sesion(id_sesion)));
create policy "gestionar sesiones_circuitos" on public.sesiones_circuitos
  for all to authenticated
  using (public.gestiona_grupo(public.grupo_de_sesion(id_sesion)))
  with check (public.gestiona_grupo(public.grupo_de_sesion(id_sesion)));

-- CIRCUITOS_TAREAS: el grupo se saca de la tarea.
create policy "ver circuitos_tareas" on public.circuitos_tareas
  for select to authenticated using (public.puede_ver_grupo(public.grupo_de_tarea(id_tarea)));
create policy "gestionar circuitos_tareas" on public.circuitos_tareas
  for all to authenticated
  using (public.gestiona_grupo(public.grupo_de_tarea(id_tarea)))
  with check (public.gestiona_grupo(public.grupo_de_tarea(id_tarea)));


-- ===== CATÁLOGOS COMPARTIDOS =====
-- Los ve cualquiera con rol; los modifican los entrenadores y el admin.

create policy "ver circuitos" on public.circuitos
  for select to authenticated using (public.tiene_algun_rol());
create policy "gestionar circuitos" on public.circuitos
  for all to authenticated using (public.gestiona_catalogos()) with check (public.gestiona_catalogos());

create policy "ver ejercicios" on public.ejercicios
  for select to authenticated using (public.tiene_algun_rol());
create policy "gestionar ejercicios" on public.ejercicios
  for all to authenticated using (public.gestiona_catalogos()) with check (public.gestiona_catalogos());

create policy "ver descansos_entre_repes" on public.descansos_entre_repes
  for select to authenticated using (public.tiene_algun_rol());
create policy "gestionar descansos_entre_repes" on public.descansos_entre_repes
  for all to authenticated using (public.gestiona_catalogos()) with check (public.gestiona_catalogos());

create policy "ver parametros_espaciales" on public.parametros_espaciales
  for select to authenticated using (public.tiene_algun_rol());
create policy "gestionar parametros_espaciales" on public.parametros_espaciales
  for all to authenticated using (public.gestiona_catalogos()) with check (public.gestiona_catalogos());

create policy "ver parametros_temporales" on public.parametros_temporales
  for select to authenticated using (public.tiene_algun_rol());
create policy "gestionar parametros_temporales" on public.parametros_temporales
  for all to authenticated using (public.gestiona_catalogos()) with check (public.gestiona_catalogos());

create policy "ver parametros_intensidad_vam" on public.parametros_intensidad_vam
  for select to authenticated using (public.tiene_algun_rol());
create policy "gestionar parametros_intensidad_vam" on public.parametros_intensidad_vam
  for all to authenticated using (public.gestiona_catalogos()) with check (public.gestiona_catalogos());

create policy "ver parametros_intensidad_1rm" on public.parametros_intensidad_1rm
  for select to authenticated using (public.tiene_algun_rol());
create policy "gestionar parametros_intensidad_1rm" on public.parametros_intensidad_1rm
  for all to authenticated using (public.gestiona_catalogos()) with check (public.gestiona_catalogos());

create policy "ver competiciones" on public.competiciones
  for select to authenticated using (public.tiene_algun_rol());
create policy "gestionar competiciones" on public.competiciones
  for all to authenticated using (public.gestiona_catalogos()) with check (public.gestiona_catalogos());

create policy "ver pruebas" on public.pruebas
  for select to authenticated using (public.tiene_algun_rol());
create policy "gestionar pruebas" on public.pruebas
  for all to authenticated using (public.gestiona_catalogos()) with check (public.gestiona_catalogos());

create policy "ver pruebas_competicion" on public.pruebas_competicion
  for select to authenticated using (public.tiene_algun_rol());
create policy "gestionar pruebas_competicion" on public.pruebas_competicion
  for all to authenticated using (public.gestiona_catalogos()) with check (public.gestiona_catalogos());

create policy "ver clasificaciones_equipos" on public.clasificaciones_equipos
  for select to authenticated using (public.tiene_algun_rol());
create policy "gestionar clasificaciones_equipos" on public.clasificaciones_equipos
  for all to authenticated using (public.gestiona_catalogos()) with check (public.gestiona_catalogos());


-- ===== DATOS DE CADA ATLETA (tests, inscripciones, resultados) =====
-- Los ve el propio atleta, su entrenador y el admin. Los registra el entrenador.

create policy "ver tests_vam" on public.tests_vam
  for select to authenticated using (public.puede_ver_atleta(dni_atleta));
create policy "gestionar tests_vam" on public.tests_vam
  for all to authenticated
  using (public.gestiona_atleta(dni_atleta)) with check (public.gestiona_atleta(dni_atleta));

create policy "ver metricas_vam" on public.metricas_vam
  for select to authenticated using (public.puede_ver_atleta(public.atleta_de_test_vam(id_test_vam)));
create policy "gestionar metricas_vam" on public.metricas_vam
  for all to authenticated
  using (public.gestiona_atleta(public.atleta_de_test_vam(id_test_vam)))
  with check (public.gestiona_atleta(public.atleta_de_test_vam(id_test_vam)));

create policy "ver tests_1rm" on public.tests_1rm
  for select to authenticated using (public.puede_ver_atleta(dni_atleta));
create policy "gestionar tests_1rm" on public.tests_1rm
  for all to authenticated
  using (public.gestiona_atleta(dni_atleta)) with check (public.gestiona_atleta(dni_atleta));

create policy "ver atletas_competiciones" on public.atletas_competiciones
  for select to authenticated using (public.puede_ver_atleta(dni_atleta));
create policy "gestionar atletas_competiciones" on public.atletas_competiciones
  for all to authenticated
  using (public.gestiona_atleta(dni_atleta)) with check (public.gestiona_atleta(dni_atleta));

create policy "ver inscripciones_pruebas" on public.inscripciones_pruebas
  for select to authenticated using (public.puede_ver_atleta(dni_atleta));
create policy "gestionar inscripciones_pruebas" on public.inscripciones_pruebas
  for all to authenticated
  using (public.gestiona_atleta(dni_atleta)) with check (public.gestiona_atleta(dni_atleta));

create policy "ver puntuaciones_equipo" on public.puntuaciones_equipo
  for select to authenticated using (public.puede_ver_atleta(dni_atleta));
create policy "gestionar puntuaciones_equipo" on public.puntuaciones_equipo
  for all to authenticated
  using (public.gestiona_atleta(dni_atleta)) with check (public.gestiona_atleta(dni_atleta));
