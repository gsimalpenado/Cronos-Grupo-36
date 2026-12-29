# CRONOS · App de planificación de entrenamientos de atletismo

Proyecto del grupo 36 de *Métodos científicos de la Actividad Física y del Deporte*.

## Qué es la app

Una app para que **entrenadores de atletismo** creen grupos de entrenamiento con
sus atletas. **No es para un club**: cada entrenador se registra solo y gestiona
sus grupos, sus atletas y sus propios catálogos. Los atletas consultan sus
entrenamientos planificados y sus competiciones y tests, pasados y futuros.

- **Entrenamiento:** entrenadores, grupos de entrenamiento y atletas. Cada grupo
  planifica semanas, las semanas tienen sesiones, y las sesiones se componen de
  tareas (uno o varios ejercicios con repeticiones, distancia, duración, intensidad…) y circuitos.
- **Valoración:** tests de VAM (test de Brue) y de 1RM de cada atleta, con los
  valores calculados automáticamente.
- **Competición:** competiciones de cada entrenador, sus pruebas, las inscripciones
  de los atletas (dorsal, bus, alojamiento, resultado y puesto) y las
  clasificaciones por equipos.

## Grupo

- Ezequiel Calvo Castro
- Anele Franqueira Lamas
- Gael Simal Penado

## Tecnología

- Página estática con **HTML, CSS y JavaScript**, sin paso de compilación
  (nada de npm, bundlers ni frameworks).
- Base de datos en **Supabase** (PostgreSQL), usando **supabase-js cargado desde CDN**.
- Publicada en **Cloudflare** (Workers con archivos estáticos, proyecto
  `cronos-grupo-36`). Cada cambio que entra en `main` se publica solo.
- **Dirección de la web:** https://cronos-grupo-36.gsimalpenado.workers.dev
- **La web vive en `public/`**: solo esa carpeta se publica (lo indica
  `wrangler.jsonc`). El SQL, la documentación y este archivo no son públicos.
  Toda página, imagen, CSS o JS nuevo va dentro de `public/`.

### Estructura de la web (`public/`)

| Archivo | Qué es |
|---|---|
| `index.html` + `js/acceso.js` | Acceso: entrar (contraseña, enlace mágico, contraseña olvidada) y crear cuenta (con código o solicitud) |
| `atleta.html` | Panel del atleta: saludo, tarjeta «Tu grupo de entrenamiento» y calendario semanal (solo lectura) con todas sus sesiones y tareas, «Tus competiciones» y «Tus tests» (`docs/atleta.md`) |
| `js/calendario.js` | Común a los calendarios (planificar, inicio del entrenador y atleta): fechas, los 7 días y la tarjeta de sesión (`Cronos.cal`) |
| `entrenador.html` + `js/inicio-entrenador.js` | Inicio del entrenador o admin: saludo y estado del día, calendario de la semana con las sesiones de sus grupos, resumen, accesos rápidos; debajo, solicitudes, «Mis grupos» y códigos de invitación (`docs/inicio-entrenador.md`) |
| `mis-atletas.html` + `js/mis-atletas.js` | Lista de los atletas por grupo y ficha de cada uno: datos, tests, semana y competiciones. «Editar ficha» cambia sus datos o su grupo (`docs/ficha-atleta.md`) |
| `js/semana-atleta.js` | Común a `atleta.html` y la ficha: la semana de un atleta con sus objetivos (`Cronos.semanaAtleta`) |
| `competiciones.html` + `js/competiciones.js` | Competiciones del entrenador: pruebas, inscritos, resultados y equipos (`docs/competiciones.md`) |
| `js/ver-competiciones.js` | Común a `competiciones.html`, la ficha y `atleta.html`: textos y competiciones de un atleta (`Cronos.comp`) |
| `js/inscribirme.js` | En `atleta.html`: el atleta se inscribe, cambia o anula dentro de plazo, y pide plaza después (`Cronos.inscribirme`) |
| `ejercicios.html` + `js/ejercicios.js` | Catálogo de ejercicios del entrenador: buscar, filtrar por categoría, crear, editar y borrar (`docs/ejercicios.md`) |
| `tests.html` + `js/tests.js` + `js/programar-tests.js` | Tests VAM y 1RM: el entrenador programa tests y convoca atletas, apunta resultados, ve el historial y borra (`docs/tests.md`) |
| `js/valores-tests.js` | Común a `tests.html`, `planificar.html` y `atleta.html`: fórmulas de VAM y 1RM, último test de cada atleta y su objetivo en una tarea, del % al ritmo o los kg (`Cronos.tests`). El objetivo se calcula, no se guarda. También los tests programados de un atleta (`programadosDe`) |
| `planificar.html` + `js/planificar.js` + `js/semanas.js` + `js/circuitos.js` | Planificación: calendario semanal de cada grupo; crear, editar, copiar y borrar semanas, varias en las mismas fechas para distintos atletas; «+» en un día crea una sesión con sus tareas (la semana se crea sola); cada sesión se puede editar y borrar, y agrupar sus tareas en circuitos por bloques (`docs/planificar.md`) |
| `js/avisos.js` | En `entrenador.html` y `atleta.html`: los avisos. Se calculan al entrar y no se guardan (`Cronos.avisos`, `docs/avisos.md`) |
| `ayuda.html` | Guía de uso, sin necesidad de cuenta. **Si cambia una pantalla, hay que ponerla al día** |
| `nueva-contrasena.html`, `privacidad.html`, `404.html` | Páginas auxiliares |
| `config.js` | Configuración de la app (nombre, logo, contacto, Supabase, versión de textos legales) |
| `css/marca.css` | Colores de la app. `css/estilos.css`: estilos comunes, primero móvil |
| `js/comun.js` | Conexión (`Cronos.db`), roles (`Cronos.cargarCuenta`) y panel de cada rol (`Cronos.panelDe`) |
| `js/panel.js` | Común a los paneles: `Cronos.abrirPanel("atleta" \| "entrenador")` |

- Todas las páginas cargan, en este orden: supabase-js (CDN) → `config.js` → `js/comun.js`.
- Mostrar datos siempre con `textContent`, nunca con `innerHTML`.
- Un enlace escrito por una persona pasa siempre por `Cronos.enlaceWeb()` antes de ir a un `href`.
- Errores debajo de cada campo, en español, con `aria-invalid` y `aria-describedby`.
- Explicación completa: `docs/acceso.md`. Pruebas automáticas con Supabase simulado:
  `pruebas/web/probar_acceso.py`.

## Supabase

- **Proyecto:** `cronos-grupo-36` (organización Grupo-36, plan gratuito, región `eu-west-3` París)
- **Project URL:** `https://upwhlbzemrbvpbhnoqbh.supabase.co`
- **Publishable key:** `sb_publishable_zrERbPI2yQRkXU5ao1aVJw_IVUyJ-Gc`

La publishable key es pública: puede ir en el código de la página, porque lo que
protege los datos son las políticas RLS. La **secret key no se escribe nunca**
aquí ni en ningún archivo del repositorio.

Migraciones aplicadas en Supabase: `001_tablas`, `002_seguridad`, `003_cuentas_y_roles`,
`004_seguridad_por_rol`, `005_entrenadores_sin_club`, `006_obligatoriedad`,
`007_reglas_del_modelo_ec`, `008_semanas_numero_y_fin`, `009_crear_sesion`,
`010_ejercicios_categoria_e_indicaciones`, `011_tareas_con_varios_ejercicios`, `012_semanas_al_entrar_en_un_grupo`, `013_guardar_semana`, `014_circuitos_por_bloques`, `015_competiciones_del_entrenador`, `016_inscripcion_del_atleta`, `017_solicitudes_de_inscripcion`, `018_convocatorias_de_test`.

El registro público («Allow new users to sign up») ya **se puede activar** cuando
esté lista la pantalla de registro: la 004 limita lo que ve cada rol y una cuenta
sin rol no ve nada.

**Primera administradora:** Anele (cuenta `anelefranqueiralamas@gmail.com`).
**Contacto de la app** (privacidad y soporte): `gsimalpenado@gmail.com`.

## Modelo de datos

El diagrama original está en `docs/modelo-er.png`. El SQL vive en
`supabase/migraciones/` y se aplica en orden (`001_…`, `002_…`). La explicación
detallada de claves, relaciones y políticas está en `docs/modelo-datos.md`.

Nombres de tablas y columnas: en español, en minúsculas, sin tildes y con `_`.

| Bloque | Tablas |
|---|---|
| Personas y grupos | `entrenadores`, `grupos_entrenamiento`, `atletas` |
| Planificación | `semanas`, `atletas_semanas`, `sesiones`, `circuitos`, `sesiones_circuitos`, `tareas`, `tareas_ejercicios`, `circuitos_tareas`, `ejercicios` |
| Parámetros de tarea | `descansos_entre_repes`, `parametros_espaciales`, `parametros_temporales`, `parametros_intensidad_vam`, `parametros_intensidad_1rm` |
| Tests | `tests_vam`, `metricas_vam`, `tests_1rm`, `convocatorias_test`, `convocatorias_ejercicio`, `atletas_convocatorias` |
| Competición | `competiciones`, `atletas_competiciones`, `pruebas`, `pruebas_competicion`, `inscripciones_pruebas`, `clasificaciones_equipos`, `puntuaciones_equipo`, `solicitudes_inscripcion`, `solicitudes_inscripcion_pruebas` |
| Cuentas (003) | `perfiles`, `roles_usuario`, `codigos_invitacion`, `solicitudes_alta`, `consentimientos`, `consentimientos_tutor` |

### Cuentas y roles (migración 003)

- Cada cuenta de Supabase tiene un **perfil** con su **DNI**, que la enlaza con
  `atletas.dni_atleta` y/o `entrenadores.dni_entrenador`.
- Roles: `atleta`, `entrenador`, `admin`. Una cuenta puede tener **varios**.
- **El rol nunca lo decide la página:** lo asigna el trigger
  `registrar_nuevo_usuario()` al crearse la cuenta, si trae un código de
  invitación válido. Sin código se crea una solicitud pendiente y la cuenta no
  tiene rol (no ve nada).
- **Desde la 005:** un **entrenador se registra libremente** (rol directo). Un
  **atleta** entra con el código de su entrenador o, sin código, envía una
  solicitud **a su entrenador** (por su correo), que es quien la aprueba.
- Menores de 14 años: perfil `pendiente_consentimiento` hasta que confirme el
  tutor; mientras tanto sus roles no cuentan.
- Para las políticas, usar `tiene_rol('...')`, `mi_dni()` y
  `es_entrenador_del_grupo(grupo)`.
- Pruebas: `supabase/pruebas/003_pruebas.sql`.

### Seguridad por rol (migración 004)

- **Admin:** todo. **Entrenador:** sus grupos y los catálogos compartidos.
  **Atleta:** solo lectura de lo suyo, de la planificación de su grupo y de los
  catálogos. **Sin rol o sin sesión:** nada.
- Cada tabla tiene una política «ver …» (`for select`) y otra «gestionar …»
  (`for all`).
- Funciones para políticas nuevas: `tiene_algun_rol()`, `puede_ver_grupo(g)`,
  `gestiona_grupo(g)`, `puede_ver_atleta(dni)`, `gestiona_atleta(dni)`,
  `gestiona_catalogos()`, `grupo_de_sesion(id)`, `grupo_de_tarea(id)`.
- **Tabla nueva = políticas nuevas en la misma migración**, siguiendo este patrón.
- Pruebas: `supabase/pruebas/004_pruebas.sql`.

### Catálogos propios (migración 005)

- `ejercicios`, `circuitos`, `competiciones` y `pruebas` tienen **dueño**
  (`dni_entrenador`) e **id aleatorio** (`id_ejercicio`, `id_circuito`…). Los ve
  el dueño y sus atletas; los gestiona el dueño. Las tablas que apuntan a ellos
  usan esos ids.
- `pruebas_competicion` y `clasificaciones_equipos` son del dueño de su competición.
- Parámetros (km, duración, %VAM, %1RM, descansos): **compartidos**. Todos ven,
  los entrenadores añaden y solo un admin cambia o borra.
- Funciones: `puede_ver_de(dni)`, `es_mio(dni)`, `mi_entrenador()`, `dueno_…(id)`.
- Pruebas del estado actual: `supabase/pruebas/005_pruebas.sql` (más 003 y 004, adaptadas).

### Obligatoriedad (migración 006)

- **Todo grupo tiene entrenador** (`dni_entrenador not null`); borrar un
  entrenador borra sus grupos. Solo un entrenador puede crear grupos.
- Triggers: un atleta solo **sigue** semanas de su grupo; para **inscribirse**
  en una prueba tiene que **participar** en su competición (y al dejar la
  competición se borran esas inscripciones).
- Una solicitud de atleta siempre tiene `dni_entrenador`.
- Pruebas: `supabase/pruebas/006_pruebas.sql`.

### Reglas del modelo E-C (migración 007)

- El SQL sigue las **reglas de clase** (`Obtención de relaciones a partir del
  modelo EC`): en 1:N, si el lado N es **obligatorio** (punto dentro) su tabla
  lleva la clave del otro (regla 4); si es **opcional** (punto fuera), el rombo
  es una tabla aparte (regla 5). Evitar columnas que puedan quedar vacías.
- Parámetros de una tarea: tablas `tareas_descansos`, `tareas_km`,
  `tareas_duracion`, `tareas_vam`, `tareas_1rm` (clave `id_tarea`).
- Todo atleta tiene grupo; un grupo con atletas no se puede borrar.
- Toda sesión y todo circuito tienen al menos una tarea (triggers diferidos:
  se guardan junto con sus tareas en una sola operación).
- Pruebas: `supabase/pruebas/007_pruebas.sql`.

### Semanas (migración 008)

- Clave de `semanas`: `fecha_inicio` + `tipo_planificacion` + `nombre_grupo` (no cambia).
- Atributos obligatorios nuevos: `numero_semana` (> 0) y `fecha_fin` (≥ `fecha_inicio`).
- Pruebas: `supabase/pruebas/008_pruebas.sql`.

### Crear sesiones (migración 009)

- Una sesión **se crea siempre con** `Cronos.db.rpc("crear_sesion", { p_sesion, p_tareas })`:
  guarda la sesión y sus tareas (con sus parámetros) en una sola operación.
  No insertar en `sesiones` directamente desde la web.
- `security invoker`: las políticas RLS siguen aplicándose.
- Pruebas: `supabase/pruebas/009_pruebas.sql`.

### Categoría e indicaciones del ejercicio (migración 010)

- `ejercicios.categoria`: obligatoria, lista cerrada, por defecto `'Sin categoría'`.
  La misma lista está en `CATEGORIAS` de `js/panel.js`.
- `ejercicios.indicaciones`: texto opcional que lee el atleta.
- Pruebas: `supabase/pruebas/010_pruebas.sql`.

### Tareas con varios ejercicios (migración 011)

- Tarea N──M Ejercicio: tabla `tareas_ejercicios` (`id_tarea`, `id_ejercicio`, `orden`).
  `tareas` ya no tiene `id_ejercicio` y tiene `orden` dentro de su sesión.
- Toda tarea tiene al menos un ejercicio (trigger diferido, como en la 007).
- Una sesión **se edita siempre con** `Cronos.db.rpc("editar_sesion", { p_id_sesion, p_sesion, p_tareas })`:
  la lista de tareas es cómo tiene que quedar. Las tareas con `id_tarea` se cambian,
  las que no lo llevan son nuevas y las que faltan se borran.
- Al pintar, ordenar con `Cronos.cal.tareasDe(sesion)` y `Cronos.cal.ejerciciosDe(tarea)`.
- Pruebas: `supabase/pruebas/011_pruebas.sql`.

### Semanas al entrar en un grupo (migración 012)

- Al crear un atleta o cambiar su `nombre_grupo`, un trigger ajusta `atletas_semanas`: quita
  las de otros grupos y le apunta a la actual y las futuras, salvo si hay varias a la vez.
  La web solo cambia `atletas.nombre_grupo`.
- Pruebas: `supabase/pruebas/012_pruebas.sql`.

### Guardar semanas (migración 013)

- Una semana **se crea y se edita siempre con** `Cronos.db.rpc("guardar_semana", { p_semana, p_atletas, p_anterior, p_copiar })`:
  la semana, quién la sigue y sus sesiones, en una sola operación.
- En unas mismas fechas un atleta sigue una sola semana, y **ve solo la que sigue**.
- Pruebas: `supabase/pruebas/013_pruebas.sql`.

### Circuitos por bloques (migración 014)

- `circuitos_tareas` tiene `bloque` (en la clave) y `orden`. Ningún bloque vacío ni por encima de
  `numero_bloques` (trigger diferido). El nombre de un circuito se puede repetir.
- Cada sesión tiene **sus propios** circuitos, con tareas de esa sesión; se borran con ella.
- Se guardan con la sesión: `p_circuitos` en `crear_sesion` y `editar_sesion`, con las
  tareas de cada bloque por su **posición** en `p_tareas`. Al pintar: `Cronos.cal.circuitosDe(sesion)`.
- Pruebas: `supabase/pruebas/014_pruebas.sql`.

### Competiciones del entrenador (migración 015)

- `competiciones` tiene `oferta_bus` y `oferta_alojamiento` (sí o no). Un trigger ajusta el bus y el
  alojamiento de cada atleta a lo que se oferta.
- Una inscripción **se guarda siempre con** `Cronos.db.rpc("guardar_inscripcion", { p_dni_atleta, p_id_competicion, p_datos, p_pruebas })`,
  y una clasificación por equipos con `guardar_clasificacion`.
- Para puntuar en un equipo hay que estar inscrito en esa prueba (clave ajena).
- Pruebas: `supabase/pruebas/015_pruebas.sql`.

### Inscripción del atleta y solicitudes (migraciones 016 y 017)

- El atleta **no escribe en las tablas**: usa funciones `security definer` que comprueban que es él, que la
  competición es de su entrenador y el plazo (hora de España).
  Dentro de plazo: `inscribirme` y `anular_mi_inscripcion`. Fuera: `solicitar_inscripcion` y `anular_mi_solicitud`.
- `solicitudes_inscripcion` (y `solicitudes_inscripcion_pruebas`): estado `pendiente`, `aceptada` o `rechazada`.
  **Aceptar es inscribirlo** con `guardar_inscripcion`: un trigger marca la solicitud como aceptada.
- Pruebas: `supabase/pruebas/016_pruebas.sql` y `017_pruebas.sql`.

### Convocatorias de test (migración 018)

- Una convocatoria es un test **pendiente** (tipo, fecha y, en 1RM, ejercicio) con uno o varios atletas. Se
  guarda siempre con `guardar_convocatoria`; dos iguales el mismo día se juntan.
- Los resultados se guardan siempre con `Cronos.db.rpc("guardar_tests", { p_tipo, p_tests, p_id_convocatoria })`:
  saca de la convocatoria a quien ya lo ha hecho y, sin atletas, un trigger la borra.
- El atleta ve las suyas, pero no a sus compañeros.
- Pruebas: `supabase/pruebas/018_pruebas.sql`.

## Reglas para Claude

1. **Explica cada cambio para principiantes.** El grupo está aprendiendo: di qué
   has cambiado, por qué, y cómo comprobarlo, sin dar nada por sabido.
2. **No cambies tablas sin aprobación.** Cualquier cambio en el esquema (crear,
   borrar o modificar tablas, columnas o políticas) se propone primero como una
   migración nueva en `supabase/migraciones/` y se explica; solo se aplica en
   Supabase cuando el grupo lo aprueba expresamente.
3. **No uses nunca la secret key de Supabase** (ni la antigua `service_role`).
   En el código de la página solo va la clave pública (*publishable* / `anon`);
   la seguridad la ponen las políticas RLS.
4. Trabaja siempre en una rama nueva y abre un Pull Request.
5. Si el diagrama o una petición es ambigua, pregunta antes de decidir.
