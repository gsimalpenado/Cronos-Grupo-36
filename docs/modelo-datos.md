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

---

# Migración 003: cuentas, roles y registro

`supabase/migraciones/003_cuentas_y_roles.sql` añade lo necesario para que
atletas y entrenadores tengan su propia cuenta.

## Por qué hace falta

Hasta ahora las cuentas se creaban a mano en Supabase y cualquier cuenta podía
hacerlo todo. Para abrir el registro necesitamos saber **quién es quién** (su
rol), **en qué grupo está**, **qué aceptó** (RGPD) y que nadie pueda hacerse
entrenador por su cuenta.

## Cómo cambia el modelo E-R

```
auth.users (Supabase) 1 ── 1 perfiles ──(DNI)── atletas / entrenadores
                              │ 1
          ┌──────────┬────────┼──────────────┬─────────────────────┐
          N          N        N              0..1                  N
   roles_usuario  solicitudes_alta  consentimientos  consentimientos_tutor  codigos_invitacion (creado_por)
                         N                                                        N
                         └──── grupos_entrenamiento 1 ────────────────────────────┘
```

| Tabla nueva | PK | Claves foráneas | Para qué |
|---|---|---|---|
| `perfiles` | `id` (el de la cuenta) | `id` → `auth.users` (cascade) | Nombre, **DNI** (único), fecha de nacimiento y estado (`activo` o `pendiente_consentimiento`) |
| `roles_usuario` | `id_usuario` + `rol` | `id_usuario` → `perfiles` (cascade) | Una cuenta puede tener varios roles: `atleta`, `entrenador`, `admin` |
| `codigos_invitacion` | `codigo` (10 caracteres aleatorios) | `nombre_grupo` → `grupos_entrenamiento`; `creado_por` → `perfiles` | Rol que da, grupo, caducidad, usos máximos y usados |
| `solicitudes_alta` | `id_solicitud` (número automático) | `id_usuario` → `perfiles`; `nombre_grupo` → `grupos_entrenamiento` | Quien se registra sin código: queda `pendiente` |
| `consentimientos` | `id_consentimiento` | `id_usuario` → `perfiles` | Historial: tipo, aceptado sí/no, versión del texto y fecha |
| `consentimientos_tutor` | `id_usuario` | `id_usuario` → `perfiles` | Menores de 14: email del tutor, token para el enlace y estado |

**El DNI es el puente con el modelo antiguo:** `perfiles.dni` = `atletas.dni_atleta`
y/o `entrenadores.dni_entrenador`. Al registrarse con código, se crea la ficha de
atleta (en el grupo del código) o de entrenador. Si un entrenador ya había creado
la ficha a mano, se enlaza por DNI.

## Qué pasa al registrarse

La página llama a `signUp()` con los datos del formulario. Supabase crea la
cuenta y el **trigger** `registrar_nuevo_usuario()` se ejecuta dentro de la base
de datos:

1. Comprueba términos aceptados, rol, nombre, DNI y fecha. Si algo falla, **la
   cuenta no se crea**.
2. Crea el perfil y guarda los dos consentimientos (términos y uso de imagen).
3. **Menor de 14 años:** exige el email del tutor y deja el perfil como
   `pendiente_consentimiento`. Hasta que el tutor confirme, sus roles no cuentan.
4. **Con código:** comprueba que existe, está activo, no ha caducado, le quedan
   usos y es del rol elegido. Gasta un uso, da el rol y crea la ficha.
5. **Sin código:** crea una solicitud pendiente. La cuenta existe, pero **sin rol
   no puede ver nada**. Así se bloquea al entrenador sin código.

Las cuentas creadas por otras vías (panel de Supabase, enlace mágico de alguien
que no tenía cuenta…) no pasan por aquí y se quedan sin rol.

## Funciones que puede usar la página

| Función | Quién | Qué hace |
|---|---|---|
| `comprobar_codigo(codigo)` | cualquiera, sin sesión | Dice si un código vale y para qué rol y grupo, antes de registrarse |
| `canjear_codigo(codigo)` | con sesión | Añade un rol a una cuenta que ya existe (atleta que también es entrenador) |
| `aprobar_solicitud(id, grupo)` | admin, o entrenador para atletas de su grupo | Da el rol y crea la ficha |
| `rechazar_solicitud(id)` | los mismos | Marca la solicitud como rechazada |

## Políticas (RLS) de las tablas nuevas

| Tabla | Ver | Crear / modificar |
|---|---|---|
| `perfiles` | El tuyo; un admin, todos; un entrenador, los de los atletas de sus grupos | Solo tu nombre (permiso por columna) |
| `roles_usuario` | Los tuyos; un admin, todos | Solo un admin da o quita roles |
| `codigos_invitacion` | Un admin, todos; un entrenador, los suyos | Admin: cualquiera. Entrenador: solo de atleta y para su grupo. Nadie puede tocar `usos` |
| `solicitudes_alta` | La tuya; un admin, todas; un entrenador, las de atletas de su grupo | Solo con las funciones de aprobar y rechazar |
| `consentimientos` | Los tuyos; un admin, todos | Solo añadir los tuyos. No se modifican ni se borran |
| `consentimientos_tutor` | El tuyo; un admin, todos | Nadie desde la página (de momento) |

**Sin sesión** (`anon`) no hay ninguna política: no se ve ninguna tabla.

## Cómo hacer administrador a alguien

Un administrador puede dar el rol `admin` a otra cuenta. Hasta que exista el
panel de administración, se hace en Supabase → SQL Editor:

```sql
insert into roles_usuario (id_usuario, rol)
select id, 'admin' from perfiles where dni = 'DNI_DE_LA_PERSONA';
```

## Pruebas

`supabase/pruebas/003_pruebas.sql` recorre todos los casos: atleta con código,
entrenador sin código (bloqueado), menor de 14, códigos inventados, caducados,
agotados o de otro rol, DNI repetido, y qué puede ver y hacer cada rol. Va entre
`begin` y `rollback`, así que en Supabase no deja nada guardado.

---

# Migración 004: seguridad por rol

`supabase/migraciones/004_seguridad_por_rol.sql` sustituye las 26 políticas de
`002` («cualquiera con sesión puede hacerlo todo») por políticas según el rol.
**No cambia ninguna tabla ni columna**: solo quién puede ver y tocar cada fila.

## Por qué hace falta

Con `002`, en cuanto se abra el registro, cualquier persona que se cree una
cuenta podría leer los DNI de todos los atletas y borrar la planificación. La
004 es la condición para activar el registro público.

## Qué puede hacer cada rol

| | Ver | Crear, modificar y borrar |
|---|---|---|
| **Admin** | Todo | Todo |
| **Entrenador** | Sus grupos: atletas, semanas, sesiones, tareas, tests, inscripciones y resultados. Todos los catálogos | Lo de sus grupos. Puede crear grupos nuevos, siempre a su nombre. Los catálogos |
| **Atleta** | **Su** ficha, **sus** tests, inscripciones y resultados. La planificación de **su** grupo. Los catálogos | Nada |
| **Sin rol** (solicitud pendiente, menor sin consentimiento) | Nada | Nada |
| **Sin sesión** | Nada | Nada |

*Catálogos* = tablas compartidas por todo el club: `ejercicios`, `circuitos`, los
5 de parámetros, `competiciones`, `pruebas`, `pruebas_competicion` y
`clasificaciones_equipos`.

Un atleta **no** ve las fichas de sus compañeros (DNI, fecha de nacimiento): sí
ve la planificación del grupo, que es común.

## Cómo se decide de qué grupo es cada fila

| Tabla | Grupo |
|---|---|
| `semanas`, `sesiones`, `atletas_semanas`, `atletas` | La columna `nombre_grupo` de la fila |
| `tareas`, `sesiones_circuitos` | El de su sesión: `grupo_de_sesion(id_sesion)` |
| `circuitos_tareas` | El de su tarea: `grupo_de_tarea(id_tarea)` |
| `tests_vam`, `tests_1rm`, inscripciones y resultados | El del atleta (`dni_atleta`) |
| `metricas_vam` | El del atleta de su test: `atleta_de_test_vam(id_test_vam)` |

## Funciones de ayuda nuevas

| Función | Devuelve verdadero si… |
|---|---|
| `tiene_algun_rol()` | la cuenta tiene al menos un rol y está activa |
| `mi_grupo_atleta()` | (devuelve el grupo del atleta conectado) |
| `puede_ver_grupo(g)` | eres admin, entrenador de `g` o atleta de `g` |
| `gestiona_grupo(g)` | eres admin o entrenador de `g` |
| `puede_ver_atleta(dni)` | eres admin, ese atleta o su entrenador |
| `gestiona_atleta(dni)` | eres admin o su entrenador |
| `gestiona_catalogos()` | eres admin o entrenador |

## Patrón de las políticas

Cada tabla tiene dos:
- **«ver …»** (`for select`): quién puede leer.
- **«gestionar …»** (`for all`): quién puede crear, modificar y borrar. Su
  `with check` impide «mover» una fila a un grupo que no es tuyo; por ejemplo,
  pasar un atleta tuyo al grupo de otro entrenador.

## Efecto en la página actual

En `index.html`, un entrenador ya no puede guardar un atleta **sin grupo**,
porque no sería de ningún grupo suyo. Un admin sí. La pantalla de acceso nueva
sustituirá esa página.

## Pruebas

`supabase/pruebas/004_pruebas.sql`: admin, dos entrenadores con un grupo cada
uno, atletas de los dos grupos, una cuenta sin rol, una menor y un visitante sin
sesión. Comprueba qué ve cada uno, qué puede crear y que los intentos prohibidos
no cambian nada.

---

# Migración 005: entrenadores sin club

La app no es para un club: es para que **cada entrenador** cree sus grupos de
entrenamiento con sus atletas. `supabase/migraciones/005_entrenadores_sin_club.sql`
adapta la base de datos a esa idea.

## 1. Registro libre de entrenadores

«Soy entrenador» crea la cuenta y da el rol de entrenador directamente: ya no
hace falta código ni aprobación. Cada entrenador solo ve **sus** grupos y atletas
(políticas de la 004), así que no ve nada de los demás.

## 2. La solicitud del atleta va a su entrenador

Un atleta puede registrarse:

- **con el código** que le da su entrenador: entra directamente en su grupo;
- **sin código**, escribiendo el **correo de su entrenador**. Se crea una
  solicitud dirigida a ese entrenador (`solicitudes_alta.dni_entrenador`), y es
  **él** quien la aprueba metiéndolo en uno de sus grupos. No hace falta admin.

Si el correo no es de ningún entrenador de Cronos, la cuenta no se crea. La
pantalla de registro lo comprueba antes con `existe_entrenador(correo)`, que solo
responde sí o no.

El entrenador ve el perfil (nombre, fecha de nacimiento) de quien le pide entrar,
para saber a quién aprueba.

## 3. Cada entrenador tiene sus catálogos

| Tabla | Antes | Ahora |
|---|---|---|
| `ejercicios` | PK `nombre_ejercicio` (compartido) | PK `id_ejercicio` (uuid) + dueño `dni_entrenador`; nombre único **dentro** de cada entrenador |
| `circuitos` | PK `nombre_circuito` | PK `id_circuito` + dueño |
| `competiciones` | PK `nombre_competicion` | PK `id_competicion` + dueño; único por dueño, nombre y temporada |
| `pruebas` | PK `nombre_prueba` | PK `id_prueba` + dueño |
| `pruebas_competicion` | PK `nombre_prueba_competicion` | PK `id_prueba_competicion`; su dueño es el de la competición |
| `clasificaciones_equipos` | PK `nombre_clasificacion` | PK `id_clasificacion`; su dueño es el de la competición |
| `tareas`, `tests_1rm` | `nombre_ejercicio` | `id_ejercicio` |
| `sesiones_circuitos`, `circuitos_tareas` | `nombre_circuito` | `id_circuito` |
| `atletas_competiciones` | `nombre_competicion` | `id_competicion` |
| `inscripciones_pruebas`, `puntuaciones_equipo` | `nombre_prueba_competicion`, `nombre_clasificacion` | `id_prueba_competicion`, `id_clasificacion` |

**Por qué un id aleatorio:** con el nombre como clave, dos entrenadores no
podrían tener cada uno un ejercicio «Carrera». Es lo mismo que ya hicimos con
sesiones y tareas.

**Cambio en el modelo E-R:** aparece **Entrenador 1 ── N** Ejercicio, Circuito,
Competición y Prueba. Hay que añadirlo al diagrama de Canva.

**Quién ve y quién toca:**

- **El dueño** ve y gestiona sus catálogos.
- **Sus atletas** los ven, sin modificarlos.
- **Los demás entrenadores** no los ven.
- **Un admin**, todo.
- Al usar algo de un catálogo (un ejercicio en una tarea, una competición en una
  inscripción…), el `with check` exige que sea **tuyo**: no puedes usar el
  ejercicio de otro entrenador.

Funciones nuevas: `mi_entrenador()`, `puede_ver_de(dni)`, `es_mio(dni)`,
`dueno_ejercicio(id)`, `dueno_circuito(id)`, `dueno_competicion(id)`,
`dueno_prueba(id)`, `dueno_prueba_competicion(id)`, `dueno_clasificacion(id)`.

Las tablas se **rehacen** (borrar y crear), porque estaban vacías. La migración
comprueba al empezar que lo siguen estando; si no, se para sin cambiar nada.

## 4. Parámetros compartidos

`parametros_espaciales`, `parametros_temporales`, `parametros_intensidad_vam`,
`parametros_intensidad_1rm` y `descansos_entre_repes` guardan solo números
(«0,4 km», «70 %»). Siguen siendo de todos:

- cualquiera con rol los ve;
- un entrenador puede **añadir** valores nuevos;
- solo un **admin** puede cambiarlos o borrarlos, para que nadie estropee los de
  otro.

## Pruebas

`supabase/pruebas/005_pruebas.sql` comprueba todo lo anterior. Las de 003 y 004
se han adaptado al comportamiento nuevo y siguen pasando.

---

# Migración 006: obligatoriedad de las relaciones

Tras revisar la obligatoriedad de cada relación del modelo E-R (participación
**(mín, máx)** de cada entidad), el grupo aprobó cuatro reglas nuevas:

| # | Regla | Cómo se hace | En el diagrama |
|---|---|---|---|
| 1 | **Todo grupo tiene entrenador** | `grupos_entrenamiento.dni_entrenador` pasa a `not null`. Al borrar un entrenador se borran sus grupos (`cascade`), siempre que ya no tengan atletas (ver 007). Antes se borra el grupo de prueba «Medio Fondo», que no tenía entrenador | Dirige: Grupo **(1,1)** |
| 2 | **Un atleta solo sigue semanas de su grupo** | Trigger `comprobar_atleta_semana` en `atletas_semanas` | Regla (no se dibuja) |
| 3 | **Toda solicitud de atleta va a un entrenador** | `check (rol_solicitado <> 'atleta' or dni_entrenador is not null)` | Entrenador–Solicitud: Solicitud **(1,1)** |
| 4 | **Para inscribirse en una prueba hay que participar en su competición** | Trigger `comprobar_inscripcion_prueba` en `inscripciones_pruebas`. Al quitar a un atleta de una competición, el trigger `quitar_inscripciones_al_dejar_competicion` borra sus inscripciones en esas pruebas | Regla (no se dibuja) |

**¿Qué es un trigger?** Una función que la base de datos ejecuta sola antes o
después de guardar una fila. Se usa cuando la regla necesita mirar **otra**
tabla, algo que un `check` no puede hacer. Vale para todos, también para un admin.

**Efecto en la web:** una cuenta que solo es admin (sin rol de entrenador) ya no
puede crear grupos; el panel lo explica.

Pruebas: `supabase/pruebas/006_pruebas.sql`.

---

# Migración 007: tablas según las reglas del modelo E-C

Los apuntes de clase («Obtención de relaciones a partir del modelo EC») dicen
dónde va cada clave en una relación 1:N, mirando si la entidad del lado **N**
es obligatoria (punto **dentro**) u opcional (punto **fuera**):

- **Regla 4** (N obligatoria): la clave del lado «1» se añade a la tabla del lado «N».
- **Regla 5** (N opcional): hace falta **otra tabla** para el rombo, con las claves de las dos entidades.

Y piden **evitar los valores nulos**. Con eso, el grupo decidió:

| # | Cambio | Por qué |
|---|---|---|
| 1 | **5 tablas nuevas** para los «tiene» de Tarea: `tareas_descansos`, `tareas_km`, `tareas_duracion`, `tareas_vam`, `tareas_1rm` (clave: `id_tarea`). Se quitan las 5 columnas de `tareas` | Una tarea no siempre lleva cada parámetro → Tarea opcional → regla 5 |
| 2 | `atletas.nombre_grupo` **obligatorio**. No se puede borrar un grupo con atletas | Todo atleta entra con el código de un grupo o con una solicitud que su entrenador aprueba metiéndolo en un grupo → regla 4. Se borran las 2 fichas de prueba sin grupo (issue #10) |
| 3 | `puntuaciones_equipo.id_prueba_competicion` **obligatorio** | Evitar nulos: toda puntuación sale de una prueba |
| 4 | Toda **sesión** y todo **circuito** tienen **al menos una tarea** | Punto dentro en el diagrama: el grupo no quiere sesiones ni circuitos vacíos |

**Sesión y circuito con tareas.** La sesión se crea antes que sus tareas, así
que la regla no puede comprobarse fila a fila. Se usan *triggers diferidos*:
la comprobación se hace al **final de la operación completa** (la transacción).
Consecuencias:

- Para crear una sesión o un circuito, hay que guardarlos **junto con sus
  tareas en una sola operación**. Cuando la web tenga la pantalla de
  planificar, lo hará con una función de la base de datos que lo guarde todo a la vez.
- No se puede quitar la **última** tarea de una sesión o de un circuito
  (sí se puede borrar la sesión o el circuito enteros).
- Si una tarea es la última de un circuito, tampoco se puede borrar su sesión
  hasta quitar antes ese circuito o ponerle otra tarea.

**Web:** la pantalla del atleta lee ahora los parámetros de sus tablas y
muestra también el descanso.

Pruebas: `supabase/pruebas/007_pruebas.sql`.

---

# Migración 008: nº de semana y fecha de fin

El grupo añadió al diagrama el **nº de semana** y la **fecha de fin** de cada
semana. Se eligió la opción más sencilla: la **clave de Semana no cambia**
(fecha de inicio + tipo de planificación + grupo), y los dos datos nuevos son
atributos normales.

| Columna | Qué es | Reglas |
|---|---|---|
| `numero_semana` | Nº de la semana (1, 2, 3…) | Obligatorio y mayor que 0 |
| `fecha_fin` | Último día de la semana | Obligatorio; no puede ser anterior a `fecha_inicio` |

**¿Por qué no usar el nº de semana como clave?** Porque se repite: la semana 5
de una temporada y la semana 5 de la siguiente tendrían la misma clave.

Pruebas: `supabase/pruebas/008_pruebas.sql`. Las pruebas 004–007 se han
adaptado para dar también esos dos datos al crear semanas.

---

# Migración 009: guardar una sesión con sus tareas (`crear_sesion`)

**El problema.** Desde la 007, toda sesión necesita al menos una tarea. La web
guarda las cosas de una en una (primero la sesión y después cada tarea), así
que la base de datos rechazaría la sesión por estar vacía.

**La solución.** Una **función** dentro de la base de datos que recibe la
sesión y su lista de tareas y lo guarda **todo junto**: si algo falla (por
ejemplo, una tarea sin ejercicio), **no se guarda nada**. No crea ni cambia tablas.

```js
const { data: idSesion, error } = await Cronos.db.rpc("crear_sesion", {
  p_sesion: { nombre_grupo: "Medio fondo", fecha_inicio: "2026-12-14", tipo_planificacion: "normal",
              nombre_sesion: "Series 6x400", fecha: "2026-12-15", hora: "18:00", tipo_sesion: "series", volumen_km: 6 },
  p_tareas: [
    { nombre_tarea: "Calentamiento", id_ejercicio: "…", parte_sesion: "calentamiento", km: 2, porcentaje_vam: 70 },
    { nombre_tarea: "400 m", id_ejercicio: "…", parte_sesion: "parte principal", repeticiones: 6,
      km: 0.4, porcentaje_vam: 105, duracion_descanso: "00:01:30" },
  ],
});
```

- Los parámetros (`km`, `duracion`, `porcentaje_vam`, `porcentaje_1rm`,
  `duracion_descanso`) son opcionales. Si el valor aún no existe en su tabla de
  parámetros, se añade solo.
- **Seguridad:** la función trabaja con los permisos de quien la llama
  (`security invoker`), así que las políticas RLS siguen mandando: un entrenador
  solo crea sesiones en **sus** grupos y con **sus** ejercicios; un atleta no
  puede; sin iniciar sesión, ni siquiera se puede llamar.

> Desde la **migración 011**, cada tarea lleva `ejercicios: ["…", "…"]` (una lista,
> en orden) en lugar de `id_ejercicio`. Lo demás se usa igual.

Pruebas: `supabase/pruebas/009_pruebas.sql` (7 pruebas).

---

# Migración 010: categoría e indicaciones del ejercicio

Cambio A del plan de implementación. La entidad **Ejercicio** gana dos atributos.
No cambian claves, relaciones ni políticas.

| Columna | Qué es | Reglas |
|---|---|---|
| `categoria` | Para ordenar y filtrar el catálogo | Obligatoria, de una lista cerrada. Si no se dice nada, `'Sin categoría'` |
| `indicaciones` | La clave técnica que lee el atleta | Opcional, como `video_demostracion` |

**¿Por qué «Sin categoría» y no un hueco vacío?** Las reglas de clase piden evitar
nulos. Además, así los ejercicios que ya existían siguen siendo válidos y la
pantalla de Planificar puede seguir creando ejercicios solo con el nombre.

**En el diagrama:** añadir «Categoría» e «Indicaciones» a la lista de Ejercicios.

Pruebas: `supabase/pruebas/010_pruebas.sql` (6 pruebas).

---

# Migración 011: tareas con varios ejercicios, en orden, y editar sesiones

Cambio B del plan de implementación. **Sí cambia el modelo E-R.**

| Cambio | Antes | Ahora | Por qué |
|---|---|---|---|
| Relación **Tarea – Ejercicio** | N:1 (columna `tareas.id_ejercicio`) | **N:M** (tabla `tareas_ejercicios`) con el atributo `orden` | Una tarea puede tener varios ejercicios, por ejemplo cuatro de movilidad seguidos |
| Entidad **Tarea** | Sin orden | Atributo `orden` (1, 2, 3…) | Las tareas salían en el orden que decidiera la base de datos |

**Tabla nueva** (regla 3 de clase: un N:M es siempre una tabla):

| Tabla | Clave primaria | Claves ajenas | Reglas |
|---|---|---|---|
| `tareas_ejercicios` | `id_tarea` + `id_ejercicio` | `id_tarea` → `tareas` (cascade) · `id_ejercicio` → `ejercicios` (restrict) | `orden` obligatorio, mayor que 0 y sin repetir en la misma tarea |

- Un ejercicio no se repite dentro de una tarea (lo impide la clave).
- **Toda tarea tiene al menos un ejercicio** (punto dentro en el lado de Tarea).
  Como la tarea se guarda antes que sus ejercicios, lo comprueba un trigger al final
  de la operación, igual que «toda sesión tiene tareas» en la 007.
- Dos tareas de una sesión no pueden tener el mismo `orden`. También se comprueba al
  final, para poder cambiarlas de sitio.
- **No se pierde nada:** antes de quitar la columna, el ejercicio de cada tarea se
  copia a la tabla nueva como nº 1.
- **Seguridad:** ve `tareas_ejercicios` quien ve el grupo. La gestiona su entrenador, y
  solo con ejercicios suyos (esa condición antes estaba en la política de `tareas`).

**Editar una sesión** (`editar_sesion`): recibe cómo tiene que quedar la sesión, con
todas sus tareas en orden, y lo guarda todo junto o nada.

```js
await Cronos.db.rpc("editar_sesion", {
  p_id_sesion: "…",
  p_sesion: { …lo mismo que en crear_sesion… },
  p_tareas: [
    { id_tarea: "…", nombre_tarea: "Movilidad", ejercicios: ["…", "…"], parte_sesion: "calentamiento" },  // ya existía: se cambia
    { nombre_tarea: "Rodaje", ejercicios: ["…"], km: 4 },                                                 // sin id_tarea: es nueva
  ],                                                                                                      // las que faltan se borran
});
```

`crear_sesion` ahora apunta la sesión y llama a `editar_sesion`, para que las tareas se
guarden siempre de la misma manera.

**En el diagrama:** cambiar la relación Ejercicio – Tarea de 1:N a **N:M** con el atributo
«Orden», y añadir «Orden» a los atributos de Tarea.

Pruebas: `supabase/pruebas/011_pruebas.sql` (9 pruebas). Las 004, 005, 007 y 009 se
han adaptado a la tabla nueva.


# Migración 012: semanas al entrar en un grupo

**No cambia el modelo E-R**: es una regla sobre la relación *Sigue* (`atletas_semanas`).
Trigger `seguir_semanas_del_grupo` en `atletas`, al crear una ficha o cambiar `nombre_grupo`:

1. Quita las semanas de otros grupos (un atleta solo sigue las de su grupo, regla de la 006).
2. Le apunta a la semana en curso y a las futuras de su grupo, salvo donde haya varias en
   las mismas fechas.

Al aplicarla, los atletas que ya estaban quedan apuntados a las semanas en curso y futuras
de su grupo que nadie seguía. Cambiar el nombre de un grupo no quita ni añade semanas.

Pruebas: `supabase/pruebas/012_pruebas.sql` (6 pruebas).


# Migración 013: guardar una semana entera

**No cambia el modelo E-R.** Función `guardar_semana` (`security invoker`: mandan las políticas RLS):

| Dato | Qué es |
|---|---|
| `p_semana` | `nombre_grupo`, `fecha_inicio`, `fecha_fin`, `tipo_planificacion`, `numero_semana`, `volumen_km` |
| `p_atletas` | DNI de los que la siguen. Dejan cualquier otra semana del grupo en esas fechas |
| `p_anterior` | Al editar, la clave que tenía. Cambiar la clave mueve también sus sesiones y sus atletas |
| `p_copiar` | Al crear, la semana de la que se copian las sesiones con sus tareas |

Al aplicarla, las semanas antiguas que no seguía nadie quedan asignadas a los atletas de su
grupo, para que las sigan viendo.

Pruebas: `supabase/pruebas/013_pruebas.sql` (7 pruebas).


# Migración 014: circuitos por bloques

**Sí cambia el modelo E-R** (cambio C): la relación **Circuito N ── M Tarea** gana dos atributos.

| Columna nueva en `circuitos_tareas` | Qué es |
|---|---|
| `bloque` | En qué bloque del circuito se hace la tarea. Entra en la clave: `id_circuito` + `bloque` + `id_tarea`, para que una tarea pueda estar en varios bloques |
| `orden` | Su puesto dentro del bloque (no se repite en el mismo bloque) |

**Reglas:**

- Un circuito de 3 bloques tiene tareas en el 1, en el 2 y en el 3, y ninguna fuera. Se
  comprueba al final de la operación, como «todo circuito tiene al menos una tarea» (007).
- `numero_bloques` pasa a ser obligatorio.
- Dos circuitos de un entrenador **pueden llamarse igual**. La relación Sesión – Circuito
  sigue siendo N:M en la base de datos, pero la web crea uno para cada sesión: así, cambiar el de hoy no
  altera los de semanas pasadas. (Decisión de Gael, 28 de diciembre de 2026.)
- Al borrar una sesión se borran sus circuitos (trigger `borrar_circuitos_de_sesion`). Antes la
  base de datos no dejaba borrarla, porque el circuito se quedaba sin tareas.

**Guardar:** `crear_sesion` y `editar_sesion` reciben un dato más, `p_circuitos`. Cada bloque es la lista
de las posiciones de sus tareas en `p_tareas`:

```js
p_circuitos: [
  { nombre_circuito: "Fuerza", descanso_entre_bloques: "00:02:00", bloques: [[1, 2], [1, 3]] },  // con id_circuito: se cambia
]                                                                                                // los que faltan se borran
```

Sin `p_circuitos`, los circuitos no se tocan. `guardar_semana` los copia al copiar una semana.

**En el diagrama:** añadir «Bloque» y «Orden» al rombo que une Circuito y Tarea.

Pruebas: `supabase/pruebas/014_pruebas.sql` (7 pruebas). Las 007, 009 y 011 se han adaptado.


# Migración 015: competiciones del entrenador

**Sí cambia el modelo E-R** (cambio D): la entidad **Competición** gana dos atributos obligatorios.

| Columna nueva en `competiciones` | Qué es |
|---|---|
| `oferta_bus` | Sí o no: ¿hay bus del equipo? |
| `oferta_alojamiento` | Sí o no: ¿hay alojamiento? |

**Reglas:**

- El bus y el alojamiento de cada atleta siguen a la competición: «no ofertado» si no lo hay, y
  «si» o «no» si lo hay (triggers `ajustar_a_la_oferta` y `oferta_cambiada`).
- **Para puntuar en un equipo hay que estar inscrito en esa prueba**: `puntuaciones_equipo` apunta
  también a `inscripciones_pruebas`. Al quitar la inscripción, deja de puntuar.

**Guardar** (todo o nada, con las políticas RLS de siempre):

| Función | Qué guarda |
|---|---|
| `guardar_inscripcion(p_dni_atleta, p_id_competicion, p_datos, p_pruebas)` | Participa en + todas sus pruebas. Las que siguen conservan su resultado |
| `guardar_clasificacion(p_id_clasificacion, p_clasificacion, p_atletas)` | La clasificación y quién puntúa (al menos uno) |

**En el diagrama:** añadir «Oferta bus» y «Oferta alojamiento» a Competición.

Pruebas: `supabase/pruebas/015_pruebas.sql` (9 pruebas).


# Migración 016: el atleta se inscribe solo

**No cambia el modelo E-R** ni las políticas. Si el atleta pudiera escribir en las tablas, también
podría ponerse el dorsal o el resultado. Por eso usa dos funciones que solo hacen lo permitido:

| Función | Qué hace |
|---|---|
| `inscribirme(p_id_competicion, p_bus, p_alojamiento, p_pruebas)` | Lo inscribe o cambia su inscripción. Conserva el dorsal |
| `anular_mi_inscripcion(p_id_competicion)` | Borra su inscripción y sus pruebas |

Solo en competiciones de su entrenador, hasta la fecha límite incluida (hora de España) y sin
tocar una prueba que ya tenga resultado.

Pruebas: `supabase/pruebas/016_pruebas.sql` (7 pruebas).


# Migración 017: solicitudes de inscripción

**Sí cambia el modelo E-R** (cambio E): entidad nueva **Solicitud de inscripción**.

| Tabla | Qué guarda |
|---|---|
| `solicitudes_inscripcion` | `fecha_solicitud`, `bus_equipo`, `alojamiento`, `mensaje`, `estado`, y las claves de su atleta y su competición (1:N, lado obligatorio, regla 4) |
| `solicitudes_inscripcion_pruebas` | Las pruebas que pide (N:M) |

**Reglas:**

- Se pide con el plazo cerrado y la competición sin terminar (`solicitar_inscripcion`). Solo una
  pendiente por atleta y competición; se puede retirar (`anular_mi_solicitud`).
- La ven el atleta y su entrenador. Solo responde el entrenador.
- **Aceptar es inscribirlo:** el trigger `aceptar_solicitud_al_inscribir` marca la solicitud al
  crearse «Participa en». Así no puede quedar aceptada sin inscribir.

**En el diagrama:** añadir la entidad Solicitud de inscripción (fecha, bus, alojamiento, mensaje, estado)
con Atleta 1:N, Competición 1:N y Prueba de competición N:M.

Pruebas: `supabase/pruebas/017_pruebas.sql` (7 pruebas).


# Migración 018: convocatorias de test

**Sí cambia el modelo E-R** (cambio F): entidad nueva **Convocatoria de test**.

| Tabla | Qué guarda | Regla de clase |
|---|---|---|
| `convocatorias_test` | `tipo` (VAM o 1RM), `fecha` y su entrenador | Entrenador 1:N, lado obligatorio (regla 4) |
| `convocatorias_ejercicio` | El ejercicio, solo si es de 1RM | Ejercicio 1:N, lado opcional (regla 5): así no hay columnas vacías |
| `atletas_convocatorias` | A quién se convoca | Convocatoria N:M Atleta |

**¿Por qué no es un test sin resultado?** Test VAM y Test 1RM exigen un resultado. Guardarlos vacíos
hasta el día del test obligaría a dejar columnas vacías.

**Reglas:**

- Al menos un atleta. Con ejercicio si es de 1RM y sin él si es de VAM.
- Solo atletas y ejercicios del entrenador. Si un atleta se va con otro entrenador, sale.
- Al apuntar el resultado, el atleta sale de la convocatoria. Sin atletas, se borra.

**Funciones:** `guardar_convocatoria` (programar o cambiar) y `guardar_tests` (apuntar resultados).

**En el diagrama:** añadir la entidad Convocatoria de test (tipo, fecha) con Entrenador 1:N, Atleta N:M y
Ejercicio 1:N (opcional).

Pruebas: `supabase/pruebas/018_pruebas.sql` (8 pruebas).
