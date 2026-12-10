# Planificación (`planificar.html`)

Pantalla donde el entrenador crea lo que verán sus atletas. Issues: #27 y #32.
Se llega desde el inicio con **«Programar sesión»**.

Sigue el diagrama E-C: **Grupo → Semana → Sesión → Tareas**, pero el entrenador
solo ve un **calendario**.

## Qué se ve

| Parte | Qué hace |
|---|---|
| Pestañas de grupos | Elige el grupo. También se puede abrir con `planificar.html?grupo=Medio%20fondo` |
| Cabecera de la semana | «‹ Semana 2 · 7 – 13 dic ›»: las flechas van a la semana anterior o siguiente. Debajo, el tipo de semana, cuántas sesiones tiene y los km. «Ir a esta semana» vuelve a la actual |
| Los 7 días | De lunes a domingo (en el móvil uno debajo de otro; en el ordenador, en columnas). Hoy va resaltado. Cada día enseña sus sesiones (hora, nombre, nº de tareas, tipo y km; «Ver tareas» las despliega) o «Descanso» |
| «+» de cada día | Abre la sesión de ese día: hora, tipo y sus **tareas**. El nombre ya no se escribe: se pone solo «Sesión del jueves 10» (la base de datos exige un nombre) |
| Cada tarea | Ejercicio (o «Nuevo» para crearlo ahí mismo) y repeticiones. Debajo, **«¿Qué datos lleva?»**: botones Km, Duración, % VAM, % 1RM y Descanso; al marcar uno aparece su campo y al desmarcarlo se oculta y se borra. En «Más opciones»: parte de la sesión y nombre de la tarea |

## Cómo se guarda

1. **Semana:** si el grupo aún no tiene semana en esas fechas, se crea sola
   (lunes a domingo, «Semana normal», nº = semanas anteriores + 1) y **la siguen
   todos los atletas del grupo** (`atletas_semanas`, rombo *Sigue*).
2. **Sesión:** con `crear_sesion` (migración 009), que guarda la sesión y
   todas sus tareas **juntas**. Si un valor (por ejemplo 0,4 km) aún no existe
   en su tabla de parámetros, se añade solo.
3. **Km de la sesión:** se calculan solos: suma de km × repeticiones de sus tareas.
4. **Ejercicio nuevo:** `insert` en `ejercicios` a nombre del entrenador.

Las políticas RLS impiden planificar en grupos ajenos o usar ejercicios de otro
entrenador. Una cuenta que solo es admin ve un aviso: solo los entrenadores planifican.

## Cómo se escriben los datos

| Campo | Se puede escribir | Se guarda como |
|---|---|---|
| Km, %VAM, %1RM | `0,4` o `0.4` | número |
| Duración y descanso | `1:30` (min:s), `1:02:00` (h:min:s) o `45` (minutos) | intervalo `00:01:30` |

Los errores salen debajo de cada campo, en español; si el error está en «Más
datos», el desplegable se abre solo.

## Código

- `public/planificar.html`: la estructura (calendario, diálogo y plantilla de una tarea).
- `public/js/planificar.js`: la lógica. Los ayudantes sin pantalla (`numero`,
  `duracion`, `numeroNuevaSemana`, `kmSesion`, `rango`…) están en `Cronos.plan`.

## Pruebas

`pruebas/web/probar_acceso.py`, pruebas C1–C20.

## Para más adelante

- Editar o borrar sesiones y tareas (ahora solo se crean).
- Cambiar el tipo de semana (por ejemplo «Semana de competición») o tener semanas solo para algunos atletas (lesionados).
- Circuitos: necesitarán una función como `crear_sesion`, porque todo circuito tiene que tener tareas.
