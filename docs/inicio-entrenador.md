# Inicio del entrenador (dashboard)

Lo primero que ve un entrenador al entrar en la app (`public/entrenador.html`).
Issue principal: #21.

## Bloques (de arriba abajo)

| # | Bloque | Qué enseña | Dónde está el código | Issue |
|---|---|---|---|---|
| 1 | Saludo y estado | «Hola, Marta» y una etiqueta: *Sesión en curso*, *Próxima hoy a las 18:00*, *Sin más sesiones hoy* o *Día libre*. Si hay solicitudes de atletas, otra etiqueta que lleva a ellas | `pintarSaludo` en `js/inicio-entrenador.js` | #22 |
| – | Avisos | Lo que tiene pendiente, con un enlace a donde se resuelve (ver `docs/avisos.md`) | `js/avisos.js` | — |
| 2 | Calendario de la semana (sustituye a «Próxima sesión») | «Tu semana · 7 – 13 dic», nº de sesiones y km; ‹ › cambia de semana. Los 7 días con las sesiones de **todos** tus grupos (hora, nombre, grupo, tareas, tipo, km); cada sesión se abre con sus tareas y las de hoy salen abiertas. Sin grupos: tarjeta «Crear mi primer grupo» | `calendario` (usa `Cronos.cal` de `js/calendario.js`) | — |
| 3 | Resumen | Atletas en sus grupos y sesiones de hoy | `pintarResumen` | #24 |
| 4 | Accesos rápidos | «Programar sesión» (`planificar.html`, #27), «Ver mis atletas» (`mis-atletas.html`, ver `docs/ficha-atleta.md`), «Tests VAM y 1RM» (`tests.html`) «Catálogo de ejercicios» (`ejercicios.html`) y «Guía de uso» (`ayuda.html`) | HTML de `entrenador.html` | #25 |

Debajo sigue lo de antes: solicitudes, «Mis grupos» con sus códigos y «Crear un grupo».

## Cómo se calcula el estado del día

La función `calcularDia(sesiones, hoy, ahora)` recibe las sesiones de hoy en
adelante y la hora actual en minutos:

- **En curso:** una sesión de hoy empezó hace menos de 90 minutos (las sesiones
  no tienen hora de fin; 90 minutos es la duración que se supone).
- **Próxima:** la que está en curso o, si no, la primera que aún no ha
  terminado (hoy o días siguientes).

## Datos

No hace falta cambiar la base de datos: las políticas RLS ya hacen que cada
entrenador reciba solo sus grupos, sus atletas y sus sesiones.

## Fuera de esta pantalla (de momento)

- **Pasar lista:** la base de datos no guarda la asistencia; decidir si se añade (#28).

## Pruebas

`pruebas/web/probar_acceso.py`, pruebas 13a–13g y 14h–14l (saludo, próxima
sesión, resumen, accesos, estado del día, «Mis atletas» y entrenador recién
registrado en el móvil).
