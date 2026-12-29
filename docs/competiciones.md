# Competiciones (`competiciones.html`)

Función 8 del plan de implementación de Cronos. **Cambia el modelo E-R** (cambio D): la entidad
Competición gana «Oferta bus» y «Oferta alojamiento» (migración 015).

## Qué puede hacer el entrenador

1. Ver sus competiciones **próximas** y **pasadas**, y crear, editar o borrar una.
2. Abrir una y trabajar en sus cuatro apartados:
   - **Pruebas:** disciplina, categoría, tipo, fase y hora (la hora puede faltar).
   - **Inscritos:** apuntar a un atleta en una o varias pruebas, con su dorsal y, si se ofertan,
     bus y alojamiento. Arriba sale cuántas plazas hacen falta.
   - **Resultados:** marca y puesto de todos los inscritos en cada prueba, desde el día en que empieza.
   - **Equipos:** el puesto del equipo y qué atletas puntúan, cada uno con una prueba.

## Qué ve el atleta

En `atleta.html`, «Tus competiciones»: sus próximas (pruebas, hora, dorsal, bus y alojamiento), otras
de su entrenador con su plazo y sus pruebas, y las pasadas con su resultado. No ve a los demás inscritos, porque las políticas RLS solo le
enseñan lo suyo.

## Inscripción del atleta (función 9)

- **Hasta la fecha límite, incluida:** «Inscribirme». Elige sus pruebas, el bus y el alojamiento, y queda
  inscrito sin esperar a nadie. Puede cambiarlo o anularlo mientras dure el plazo. El dorsal y el
  resultado solo los pone el entrenador.
- **Después:** «Solicitar plaza», con un mensaje opcional. Puede retirarla mientras no tenga respuesta.
- **El entrenador** ve las solicitudes en la lista y arriba del apartado «Inscritos». «Aceptar» abre la
  inscripción ya rellena; al guardarla, la solicitud queda aceptada. Si la rechaza, el atleta lo ve y puede
  pedirla otra vez.

El plazo lo comprueba la base de datos, no solo la página.

## Cómo encaja en el modelo E-R

| En la pantalla | Tabla | Relación del diagrama |
|---|---|---|
| Competición | `competiciones` | Entrenador 1:N Competición |
| Prueba | `pruebas` + `pruebas_competicion` | Una Prueba del catálogo (1500 m AL Sub-23 F) se celebra en muchas competiciones, con su fase y su hora |
| Inscrito | `atletas_competiciones` | Atleta **participa en** Competición |
| Sus pruebas, resultado y puesto | `inscripciones_pruebas` | Atleta **está inscrito en** Prueba de competición |
| Equipo y quién puntúa | `clasificaciones_equipos`, `puntuaciones_equipo` | Atleta **puntúa en** Clasificación por equipos |
| Solicitud de plaza | `solicitudes_inscripcion`, `solicitudes_inscripcion_pruebas` | Atleta 1:N Solicitud, Competición 1:N Solicitud, Solicitud N:M Prueba de competición (cambio E) |

El catálogo de pruebas se llena solo: al añadir una prueba, si ya existe se usa la misma.

## Reglas

- La fecha límite no puede ser posterior al inicio. Es para los atletas: el entrenador puede
  inscribir después, con un aviso.
- Dos atletas no llevan el mismo dorsal en una competición (lo comprueba la página).
- Un resultado es un tiempo (`21:44`, `1:53.40`), una marca (`6,45`), unos puntos (`5210`) o `dnf`,
  `dns`, `dq`. Con estos tres últimos no hay puesto.
- Si la competición deja de ofertar bus o alojamiento, sus atletas pasan a «no ofertado».
- Al quitar a un atleta de una prueba se borran su resultado y sus puntos por equipos en ella.
- Borrar una competición borra todo lo suyo, pero no el catálogo de pruebas.

## Archivos

- `js/competiciones.js`: la página del entrenador. La competición abierta va en la dirección (`#id`).
- `js/inscribirme.js`: los formularios del atleta.
- `js/ver-competiciones.js` (`Cronos.comp`): textos comunes y las competiciones de un atleta, para
  `atleta.html` y la ficha.

## Cómo comprobarlo

1. Automático: `python3 pruebas/web/probar_acceso.py` (pruebas Q1 a Q33 e Y1 a Y17) y
   `supabase/pruebas/015_pruebas.sql`, `016_pruebas.sql` y `017_pruebas.sql`.
2. A mano: desde el inicio, «Competiciones» → «Nueva competición», añade una prueba, inscribe a un
   atleta y entra con su cuenta: le sale en «Tus competiciones».
