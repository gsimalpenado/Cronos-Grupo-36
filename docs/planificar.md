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
| La semana que se ve | Quién la sigue, los km que lleva de los previstos («6 de 40 km») y los botones «Editar semana», «Borrar semana» y «Otra semana en estas fechas» (o «Crear semana»). Si hay varias en las mismas fechas, se elige cuál se ve; «+» añade la sesión a esa. Avisa de los atletas que se han quedado sin semana |
| Los 7 días | De lunes a domingo (en el móvil uno debajo de otro; en el ordenador, en columnas). Hoy va resaltado. Cada día enseña sus sesiones (hora, nombre, nº de tareas, tipo y km) o «Descanso». «Ver tareas» las despliega tal como las ve el atleta |
| «Objetivos» | Al desplegar una sesión con % VAM o % 1RM: el ritmo o los kg de cada atleta que sigue esa semana, según su último test (ver `docs/tests.md`) |
| «Editar» y «Borrar» | Al desplegar una sesión. **Editar** abre la misma ventana con todo relleno, y además deja cambiar el día. **Borrar** pide una segunda pulsación, porque no se puede deshacer |
| «+» de cada día | Abre la sesión de ese día: hora, tipo y sus **tareas**. El nombre ya no se escribe: se pone solo «Sesión del jueves 10» (la base de datos exige un nombre) |
| Cada tarea | **Uno o varios ejercicios**, en el orden en que se hacen: «+ Otro ejercicio» añade una fila y «✕» la quita. «Crear uno nuevo» lo da de alta ahí mismo, con su categoría. Las flechas «↑» y «↓» cambian la tarea de sitio. Debajo, **«¿Qué datos lleva?»**: botones Repeticiones, Km, Duración, % VAM, % 1RM y Descanso; al marcar uno aparece su campo y al desmarcarlo se oculta y se borra. En «Más opciones»: parte de la sesión y nombre de la tarea |

**Nombre de la tarea.** Si se deja vacío, se pone solo: el del ejercicio; si tiene varios de
la misma categoría, la categoría («Movilidad»); y si son distintos, los dos primeros
(«carrera + comba…»). Mientras se escribe se ve cuál le tocaría.

## Semanas completas

Función 6 del plan. **No cambia el modelo E-R**: usa Semana y la relación *Sigue*, que ya existían.

- **Tipo:** normal, carga, descarga, competición, lesionados, transición o pretemporada.
- **Fechas:** siempre de lunes a domingo. Si se cambian al editar, sus sesiones se mueven
  los mismos días, y «Sesión del jueves 10» pasa a llamarse como el día nuevo.
- **Atletas que la siguen:** en unas mismas fechas cada atleta sigue una sola semana. Al
  marcar a uno que ya tenía otra, pasa a esta. El atleta ve **solo la semana que sigue**.
- **Copiar:** al crearla se pueden copiar las sesiones de otra semana del grupo, con sus
  tareas, sus circuitos y en el mismo día de la semana.
- **Borrar:** borra también sus sesiones. Avisa de cuántas son y pide otra pulsación.
- No puede haber dos semanas del mismo tipo en las mismas fechas: la clave de Semana es
  fecha de inicio + tipo + grupo.

Se guarda con `guardar_semana` (migración 013): la semana, sus atletas y sus sesiones, todo o nada.

## Circuitos

Función 7 del plan (cambio C del modelo E-R, migración 014). Un circuito agrupa tareas **de esa
sesión** en bloques: por ejemplo, 3 bloques de zancada y plancha con 2:00 de descanso entre ellos.

- «+ Añadir circuito» está debajo de las tareas. Es opcional y puede haber varios.
- **Nombre, número de bloques** (de 1 a 20) y **descanso entre bloques** (se puede dejar vacío).
- En cada bloque se **pulsan las tareas en el orden en que se hacen**: el número lo dice. Una
  tarea puede estar en varios bloques, y cada bloque puede ser distinto.
- «+ Tarea nueva» la crea en la sesión y la mete en ese bloque. «Repetir el bloque 1 en todos»
  e «Igual que el bloque 1» ahorran pulsaciones.
- Ningún bloque puede quedarse sin tareas.
- **Quitar un circuito** no quita sus tareas de la sesión. **Borrar la sesión** borra sus circuitos.
- **Cada sesión tiene los suyos:** cambiar uno no toca el de otra sesión, aunque se llamen igual.
  Al copiar una semana se copian también sus circuitos.
- En la tarjeta de la sesión, el circuito sale donde iría su primera tarea, y los bloques
  seguidos que son iguales salen juntos («Bloques 1–2»). El atleta lo ve igual, con sus objetivos.

## Cómo se guarda

1. **Semana:** si el grupo aún no tiene semana en esas fechas, se crea sola
   (lunes a domingo, «Semana normal», nº = semanas anteriores + 1) y **la siguen
   todos los atletas del grupo** (`atletas_semanas`, rombo *Sigue*).
2. **Sesión:** con `crear_sesion` o `editar_sesion` (migración 011), que guardan la
   sesión y todas sus tareas **juntas**. Al editar, las tareas que siguen conservan su
   código, las nuevas se añaden y las que se han quitado se borran. Si un valor (por ejemplo 0,4 km) aún no existe
   en su tabla de parámetros, se añade solo.
3. **Km de la sesión:** se calculan solos: suma de km × repeticiones de sus tareas. Si una
   tarea está en un circuito, cuenta una vez por cada bloque en que se hace.
4. **Ejercicio nuevo:** `insert` en `ejercicios` a nombre del entrenador.
5. **Cambiar de día:** si el día nuevo es de otra semana, la sesión pasa a esa semana (se
   crea si no existe) y el calendario va a ella.
6. **Borrar:** `delete` en `sesiones`; la base de datos borra también sus tareas. Los
   ejercicios siguen en el catálogo.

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
  `duracion`, `numeroNuevaSemana`, `kmSesion`, `nombreAutomatico`…) están en `Cronos.plan`.
- `public/js/semanas.js`: elegir, crear, editar y borrar semanas (`Cronos.semanasPlan`).
- `public/js/circuitos.js`: los circuitos de la sesión que se edita (`Cronos.circuitosPlan`).
- `public/js/calendario.js`: dibuja la sesión (`tarjetaSesion`), igual aquí, en el inicio y
  en el panel del atleta. Aquí se le añaden los botones «Editar» y «Borrar».

## Pruebas

`pruebas/web/probar_acceso.py`, pruebas C1–C20 y E1–E19 (varios ejercicios, ordenar, editar y borrar)
S1–S15 (semanas) y K1–K21 (circuitos).
