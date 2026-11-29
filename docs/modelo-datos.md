# Del diagrama a las tablas

Cómo se ha traducido `docs/modelo-er.png` a `supabase/migraciones/001_tablas.sql`
y `002_seguridad.sql`.

## Conceptos en dos líneas

- **Clave primaria (PK):** la columna (o columnas) que identifica cada fila sin
  repetirse. Es lo que subrayasteis en el diagrama.
- **Clave foránea (FK):** una columna que apunta a la PK de otra tabla. Es lo que
  pusisteis en rojo. La base de datos impide guardar un valor que no exista allí.
- **1:N:** la FK va en la tabla del lado **N** (cada atleta guarda *su* grupo; un
  grupo no puede guardar una lista de atletas en una columna).
- **N:M:** se crea una **tabla intermedia** con las dos FK, cuya PK es la pareja.
- **ON DELETE:** qué pasa con las filas que apuntan a otra cuando esta se borra.
  - `cascade`: se borran también.
  - `set null`: se quedan, pero la columna pasa a vacía.
  - `restrict`: no te deja borrar mientras alguien la use.
- **ON UPDATE CASCADE:** como las PK son nombres y DNI, si corregís uno, se
  corrige solo en todas las tablas que lo usan. Está en todas las FK.

## Identificadores aleatorios (uuid)

Las sesiones y las tareas no se identifican por su nombre, porque habrá muchas
llamadas «Calentamiento» o «Rodaje». Cada una recibe al crearse un código
aleatorio como `3f2a9c1e-…` (`gen_random_uuid()`), que nunca se repite. El nombre
sigue guardado como un dato más. Las tablas que apuntan a ellas
(`sesiones_circuitos`, `circuitos_tareas`, `tareas`) usan ese código.

## Claves primarias

| Tabla | PK | Nota |
|---|---|---|
| `entrenadores` | `dni_entrenador` | |
| `atletas` | `dni_atleta` | |
| `grupos_entrenamiento` | `nombre_grupo` | |
| `semanas` | `fecha_inicio` + `tipo_planificacion` + `nombre_grupo` | Compuesta, como en el diagrama |
| `sesiones` | `id_sesion` | Identificador aleatorio (`uuid`): el nombre se puede repetir |
| `tareas` | `id_tarea` | Identificador aleatorio (`uuid`): el nombre se puede repetir |
| `circuitos` | `nombre_circuito` | |
| `ejercicios` | `nombre_ejercicio` | |
| catálogos de parámetros | su único valor (`km`, `duracion`, `porcentaje_vam`…) | |
| `tests_vam`, `tests_1rm` | `id_test_vam`, `id_test_1rm` | Número automático (`identity`) |
| `metricas_vam` | `id_metrica` | El diagrama no tenía PK; se añade un número automático |
| `competiciones` | `nombre_competicion` | El nombre ya incluye la temporada |
| `pruebas` | `nombre_prueba` | |
| `pruebas_competicion` | `nombre_prueba_competicion` | |
| `clasificaciones_equipos` | `nombre_clasificacion` | |
| tablas intermedias N:M | la pareja de FK | Así un atleta no se apunta dos veces a lo mismo |

## Relaciones 1:N (clave foránea en el lado N)

| Relación | FK en… | Apunta a | ON DELETE | Por qué |
|---|---|---|---|---|
| Entrenador dirige grupo | `grupos_entrenamiento.dni_entrenador` | `entrenadores` | set null | Si se va un entrenador, el grupo sigue existiendo sin entrenador |
| Atleta pertenece a grupo | `atletas.nombre_grupo` | `grupos_entrenamiento` | set null | Borrar un grupo no debe borrar atletas |
| Grupo realiza semana | `semanas.nombre_grupo` | `grupos_entrenamiento` | cascade | Una semana planificada no tiene sentido sin su grupo |
| Semana contiene sesión | `sesiones.fecha_inicio`, `tipo_planificacion`, `nombre_grupo` | `semanas` | cascade | La sesión es parte de la semana. Son 3 columnas porque la PK de la semana tiene 3 |
| Sesión contiene tarea | `tareas.id_sesion` | `sesiones` | cascade | La tarea es parte de la sesión. Obligatoria, también para las tareas de un circuito |
| Ejercicio en tarea | `tareas.nombre_ejercicio` | `ejercicios` | restrict | No se puede borrar un ejercicio que se usa en tareas |
| Tarea tiene parámetro (×5) | `tareas.duracion_descanso`, `km`, `duracion`, `porcentaje_vam`, `porcentaje_1rm` | cada catálogo | restrict | No se borra un valor del catálogo que esté en uso. Todos opcionales |
| Atleta realiza test VAM | `tests_vam.dni_atleta` | `atletas` | cascade | Los tests son del atleta |
| Test VAM tiene métricas | `metricas_vam.id_test_vam` | `tests_vam` | cascade | |
| Atleta realiza test 1RM | `tests_1rm.dni_atleta` | `atletas` | cascade | |
| Ejercicio del test 1RM | `tests_1rm.nombre_ejercicio` | `ejercicios` | restrict | |
| Competición contiene pruebas | `pruebas_competicion.nombre_competicion` | `competiciones` | cascade | |
| Prueba de competición pertenece a prueba | `pruebas_competicion.nombre_prueba` | `pruebas` | restrict | El catálogo de pruebas no se borra si está en uso |
| Competición tiene clasificaciones | `clasificaciones_equipos.nombre_competicion` | `competiciones` | cascade | |

## Relaciones N:M (tabla intermedia)

| Relación del diagrama | Tabla intermedia | Columnas extra | ON DELETE |
|---|---|---|---|
| Atleta **sigue** semana | `atletas_semanas` | — | cascade en los dos lados |
| Sesión **contiene** circuito | `sesiones_circuitos` | — | cascade en los dos lados |
| Circuito **contiene** tarea | `circuitos_tareas` | — | cascade en los dos lados |
| Atleta **participa en** competición | `atletas_competiciones` | `dorsal`, `bus_equipo`, `alojamiento` | cascade en los dos lados |
| Atleta **está inscrito en** prueba de competición | `inscripciones_pruebas` | `resultado`, `puesto` | cascade en los dos lados |
| Atleta **puntúa en** clasificación por equipos | `puntuaciones_equipo` | `nombre_prueba_competicion` | cascade; la prueba con la que puntúa, set null |

En las intermedias el borrado es siempre `cascade`: si desaparece el atleta o
la competición, su inscripción ya no significa nada.

## Valores calculados

Los valores en azul del diagrama son **columnas generadas**: no se escriben, la
base de datos las calcula al guardar.

- `tests_vam.porcentaje_siguiente_nivel = 100 · segundos_aguantados / 60`
- `tests_vam.vam = velocidad_ultimo_nivel + (segundos_aguantados / 60) · 0,5`
  (17,0 km/h + 30 s → 50 % → VAM 17,25 km/h)
- `tests_1rm.valor_1rm = 0,033 · repeticiones · carga_kg + carga_kg`
  (100 kg × 4 repes → 113,2 kg)

## Listas cerradas (CHECK)

Donde el diagrama da una lista completa, la base de datos solo acepta esos valores:
`parte_sesion`, `fase`, `tipo` de competición, `bus_equipo` y `alojamiento`.
Donde la lista acaba en «…» (`tipo_sesion`, `tipo_planificacion`, disciplina) se
deja texto libre.

## Seguridad (RLS)

`002_seguridad.sql` activa RLS en las 26 tablas y crea una política por tabla:

- **Usuarios con sesión iniciada** (`authenticated`): pueden ver, crear,
  modificar y borrar todo.
- **Visitantes sin sesión** (`anon`, la clave pública de la página): nada.

Es un punto de partida para cuando solo los entrenadores tengan cuenta. Si más
adelante los atletas entran con su cuenta, se añadirán políticas más finas, como
que cada atleta vea solo sus propios tests.
