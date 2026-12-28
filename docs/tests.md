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

## Dónde está el código

- `js/valores-tests.js`: fórmulas, «cuál es el último» y las filas del historial.
  Lo comparten las dos páginas (`Cronos.tests`).
- `js/tests.js`: la página del entrenador.

## Cómo comprobarlo

1. Automático: `python3 pruebas/web/probar_acceso.py` (pruebas 40 a 40r).
2. A mano: entra como entrenador, pulsa «Tests VAM y 1RM» en el inicio y apunta
   17 y 45 a un atleta. Tiene que salir 17,38 km/h. Entra después como ese atleta
   y mira «Tus tests».

## Fuera de esta función

Programar tests futuros y convocar atletas (función 10: necesita un cambio en el E-R).
