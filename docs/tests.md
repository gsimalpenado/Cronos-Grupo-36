# Tests VAM y 1RM (`tests.html` y «Tus tests» del atleta)

Función 1 del plan de implementación de Cronos. **No cambia la base de datos**:
las tablas `tests_vam` y `tests_1rm` y sus políticas ya existían.

## Qué puede hacer el entrenador

1. Elegir el test (**VAM** o **1RM**) y uno de sus grupos.
2. Apuntar el resultado de uno o varios atletas con la misma fecha. Los que no
   han hecho el test se dejan vacíos. En el 1RM elige también el ejercicio (salen
   primero los de fuerza); con «Nuevo» lo añade a su catálogo.
3. Ver el valor actual de cada atleta y, al pulsar en él, su historial.
4. Borrar un test equivocado. Pide pulsar dos veces, porque no se puede deshacer.

Un admin que no es entrenador puede consultar y borrar, pero no apuntar.

## Qué ve el atleta

En `atleta.html`, debajo de su semana: su última VAM, su último 1RM **de cada
ejercicio** y el historial. Solo lectura.

## Cómo encaja en el modelo E-R

| En la pantalla | Tabla | Relación del diagrama |
|---|---|---|
| Último nivel y segundos | `tests_vam` | Atleta 1:N Test VAM |
| Carga, repeticiones y ejercicio | `tests_1rm` | Atleta 1:N Test 1RM, Ejercicio 1:N Test 1RM |

- **VAM** (Brue) = velocidad del último nivel + (segundos / 60) × 0,5.
  Con 17 km/h y 45 s: 17,38 km/h.
- **1RM** (Epley) = 0,033 × repeticiones × carga + carga.
  Con 100 kg y 5 repeticiones: 116,5 kg.

El valor que se guarda lo calcula siempre la base de datos. La página repite la
fórmula solo para enseñar el resultado mientras se escribe.

`metricas_vam` (tiempo, VAM y FC máx.) no se usa: el artefacto no tiene ninguna
función para ella.

## Objetivos personales: del % al ritmo y a los kg

Función 4 del plan. Cada tarea lleva un **% VAM** o un **% 1RM**, igual para todos. La app
lo convierte en el valor de cada atleta con **su último test**.

| Dato de la tarea | Cálculo | Ejemplo |
|---|---|---|
| % VAM | velocidad = VAM × % / 100 · ritmo = 3600 / velocidad · tiempo = km × ritmo | VAM 17,38 al 105 % en 0,4 km: 18,2 km/h · 3:17/km · 400 m en 1:19 |
| % 1RM | kg = 1RM × % / 100 | 1RM 90,56 kg al 75 %: 67,9 kg |

- **El atleta** lo ve en su semana, en cada tarea, como «Tu objetivo». Si le falta el
  test, se lo dice.
- **El entrenador** lo ve en Planificación: al desplegar una sesión, el botón
  **«Objetivos»** abre la lista de todos los atletas del grupo.
- Si la tarea tiene varios ejercicios, sale una carga por cada uno que tenga test.

**No cambia el modelo E-R y no se guarda nada.** Es un dato que se puede calcular con otros
(la VAM, el 1RM y el %). Si se guardara, se quedaría antiguo al hacer un test nuevo.

## Dónde está el código

- `js/valores-tests.js`: fórmulas, «cuál es el último», las filas del historial y el
  objetivo de una tarea (`objetivo`). Lo comparten `tests.html`, `planificar.html` y
  `atleta.html` (`Cronos.tests`).
- `js/tests.js`: la página del entrenador.

## Cómo comprobarlo

1. Automático: `python3 pruebas/web/probar_acceso.py` (pruebas 40 a 40r, y O1 a O8 para los objetivos).
2. A mano: entra como entrenador, pulsa «Tests VAM y 1RM» en el inicio y apunta
   17 y 45 a un atleta. Tiene que salir 17,38 km/h. Entra después como ese atleta
   y mira «Tus tests».

## Fuera de esta función

- Programar tests futuros y convocar atletas (función 10: necesita un cambio en el E-R).
- «Objetivos» enseña a todo el grupo. Cuando haya semanas solo para algunos atletas
  (función 6), tendrá que enseñar solo a quienes sigan esa semana.
