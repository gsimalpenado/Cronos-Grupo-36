# Panel del atleta (`atleta.html`)

El atleta ve un **calendario de la semana**, igual que el del entrenador en
`planificar.html` pero **solo de lectura** (no hay botones «+»).

## Qué muestra

- Arriba, como en el artefacto de Cronos: la fecha de hoy, «Hola, Carmen» y la
  tarjeta lila **«Tu grupo de entrenamiento»** con el nombre del grupo y
  «Entrena: …». Sale de una sola consulta: `atletas` → `grupos_entrenamiento`
  → `entrenadores` (siguiendo las claves ajenas).
- **Compañeros:** el artefacto también enseña los compañeros del grupo, pero con
  las políticas actuales un atleta **no puede ver** a otros atletas (solo su
  propia ficha). Mostrarlos necesitaría una migración nueva, que habría que aprobar.
- **Avisos**: lo que le conviene saber hoy (ver `docs/avisos.md`).
- Cabecera de la semana: `Semana 2 · 7 – 13 dic` (el número sale de la tabla
  `semanas`) y un resumen: tipo de semana, nº de sesiones y km.
  Si la semana no está planificada: «Tu entrenador aún no ha planificado esta semana».
- Botones **‹ ›** para ir a la semana anterior o siguiente, e «Ir a esta semana».
- Los 7 días (lunes a domingo). Hoy va resaltado. Cada sesión se abre y muestra
  sus tareas con todos sus datos: repeticiones, ejercicio, parte de la sesión,
  km, duración, % VAM, % 1RM y descanso, en el orden que ha puesto el entrenador.
  Si una tarea tiene varios ejercicios, salen todos debajo. Las de hoy salen abiertas.
- **«Tu objetivo»**: en las tareas con % VAM o % 1RM, su ritmo o sus kg, calculados con
  su último test (ver `docs/tests.md`).
- **«Cómo se hace»** abre las indicaciones y el vídeo de cada ejercicio, si los tiene
  (ver `docs/ejercicios.md`).
- Debajo, **«Tus competiciones»**: las próximas, otras de su entrenador y las pasadas
  (ver `docs/competiciones.md`).
- Y **«Tus tests»**: su última VAM, su último 1RM de cada ejercicio y el
  historial (ver `docs/tests.md`).

- Ve solo las semanas que **sigue** (`atletas_semanas`). Si su grupo tiene semana pero no se
  la han asignado: «Tu entrenador aún no te ha asignado una semana en estas fechas».

## De dónde salen los datos

Solo lecturas (`select`): `tests_vam` y `tests_1rm`, `atletas` (su grupo), `semanas` y `sesiones` con sus
`tareas`, sus ejercicios (`tareas_ejercicios`) y las tablas de parámetros (`tareas_km`, `tareas_duracion`,
`tareas_vam`, `tareas_1rm`, `tareas_descansos`). Las políticas RLS
(migración 004) hacen que el atleta solo reciba lo de su grupo. Además se pide solo su
grupo, por si también es entrenador y puede ver otros.

## Código compartido

`js/semana-atleta.js` dibuja la semana de un atleta (también en la ficha que ve su entrenador).
`js/calendario.js` tiene las fechas (`lunesDe`, `sumarDias`, `rango`…) y el
dibujo de los 7 días (`Cronos.cal.pintarDias`). Lo usan el panel del atleta,
el inicio del entrenador y Planificación: cada uno decide si hay botón «+» y si las
sesiones se pueden editar.

## Cómo comprobarlo

1. Automático: `python3 pruebas/web/probar_acceso.py` (pruebas 9 a 9d).
2. A mano: entra con una cuenta de atleta de un grupo que tenga sesiones
   planificadas y mira la semana actual, la siguiente y la anterior.
