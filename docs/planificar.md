# Planificación (`planificar.html`)

Pantalla donde el entrenador crea lo que verán sus atletas. Issue: #27.
Se llega desde el inicio con **«Programar sesión»**.

Sigue el diagrama E-C: **Grupo → Semana → Sesión → Tareas**.

## Qué se ve

| Parte | Qué hace |
|---|---|
| Pestañas de grupos | Elige el grupo (un botón por grupo). También se puede abrir con `planificar.html?grupo=Medio%20fondo` |
| «+ Nueva semana» | Formulario con la semana **siguiente** ya propuesta (días, nº y tipo). Al guardar, **todos los atletas del grupo la siguen** (tabla `atletas_semanas`, rombo *Sigue*) |
| Tarjeta de cada semana | «Semana 3 · 7 – 13 dic», tipo, «Esta semana», km planificados de los previstos y sus sesiones (cada una despliega sus tareas). Las semanas pasadas van plegadas abajo |
| «+ Sesión en esta semana» | Abre un diálogo: nombre, día (solo de esa semana), hora, tipo, km y sus **tareas** |
| Cada tarea | Ejercicio (o «Nuevo» para crearlo ahí mismo), nombre, parte de la sesión, repeticiones y, desplegando *Parámetros*: km, duración, %VAM, %1RM y descanso |

## Cómo se guarda

- **Semana:** `insert` en `semanas` y después en `atletas_semanas`.
- **Sesión:** siempre con `crear_sesion` (migración 009), que guarda la sesión y
  todas sus tareas **juntas**. Si un parámetro (por ejemplo 0,4 km) aún no existe
  en su tabla, se añade solo.
- **Ejercicio nuevo:** `insert` en `ejercicios` a nombre del entrenador.

Las políticas RLS ya impiden planificar en grupos ajenos o usar ejercicios de otro
entrenador. Una cuenta que solo es admin (sin rol de entrenador) ve un aviso:
solo los entrenadores planifican.

## Cómo se escriben los datos

| Campo | Se puede escribir | Se guarda como |
|---|---|---|
| Km, %VAM, %1RM, volumen | `0,4` o `0.4` | número |
| Duración y descanso | `1:30` (min:s), `1:02:00` (h:min:s) o `45` (minutos) | intervalo `00:01:30` |

Los errores salen debajo de cada campo, en español; si el error está en los
parámetros, el desplegable se abre solo.

## Código

- `public/planificar.html`: la estructura (formularios, diálogo y la plantilla de una tarea).
- `public/js/planificar.js`: la lógica. Los ayudantes sin pantalla (`numero`,
  `duracion`, `semanaPorDefecto`, `rango`…) están en `Cronos.plan` y se prueban solos.

## Pruebas

`pruebas/web/probar_acceso.py`, pruebas P1–P19.

## Para más adelante

- Editar o borrar semanas, sesiones y tareas (ahora solo se crean).
- Circuitos (tablas `circuitos`, `sesiones_circuitos`, `circuitos_tareas`): necesitarán una función como `crear_sesion`, porque todo circuito tiene que tener tareas.
- Semanas solo para algunos atletas (por ejemplo, lesionados): ahora la siguen todos los del grupo.
