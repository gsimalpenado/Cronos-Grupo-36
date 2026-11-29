# CRONOS · App de planificación y gestión de clubs de atletismo

Proyecto del grupo 36 de *Métodos científicos de la Actividad Física y del Deporte*.

## Qué es la app

Una app para que el club de atletismo **Cronos** organice su día a día:

- **Entrenamiento:** entrenadores, grupos de entrenamiento y atletas. Cada grupo
  planifica semanas, las semanas tienen sesiones, y las sesiones se componen de
  tareas (ejercicios con repeticiones, distancia, duración, intensidad…) y circuitos.
- **Valoración:** tests de VAM (test de Brue) y de 1RM de cada atleta, con los
  valores calculados automáticamente.
- **Competición:** competiciones, sus pruebas, las inscripciones de los atletas
  (dorsal, bus, alojamiento, resultado y puesto) y las clasificaciones por equipos.

## Grupo

- Ezequiel Calvo Castro
- Anele Franqueira Lamas
- Gael Simal Penado

## Tecnología

- Página estática con **HTML, CSS y JavaScript**, sin paso de compilación
  (nada de npm, bundlers ni frameworks).
- Base de datos en **Supabase** (PostgreSQL), usando **supabase-js cargado desde CDN**.
- Publicada en **Cloudflare Pages**.

## Supabase

- **Proyecto:** `cronos-grupo-36` (organización Grupo-36, plan gratuito, región `eu-west-3` París)
- **Project URL:** `https://upwhlbzemrbvpbhnoqbh.supabase.co`
- **Publishable key:** `sb_publishable_zrERbPI2yQRkXU5ao1aVJw_IVUyJ-Gc`

La publishable key es pública: puede ir en el código de la página, porque lo que
protege los datos son las políticas RLS. La **secret key no se escribe nunca**
aquí ni en ningún archivo del repositorio.

Migraciones aplicadas en Supabase: `001_tablas`, `002_seguridad`.

## Modelo de datos

El diagrama original está en `docs/modelo-er.png`. El SQL vive en
`supabase/migraciones/` y se aplica en orden (`001_…`, `002_…`). La explicación
detallada de claves, relaciones y políticas está en `docs/modelo-datos.md`.

Nombres de tablas y columnas: en español, en minúsculas, sin tildes y con `_`.

| Bloque | Tablas |
|---|---|
| Personas y grupos | `entrenadores`, `grupos_entrenamiento`, `atletas` |
| Planificación | `semanas`, `atletas_semanas`, `sesiones`, `circuitos`, `sesiones_circuitos`, `tareas`, `circuitos_tareas`, `ejercicios` |
| Parámetros de tarea | `descansos_entre_repes`, `parametros_espaciales`, `parametros_temporales`, `parametros_intensidad_vam`, `parametros_intensidad_1rm` |
| Tests | `tests_vam`, `metricas_vam`, `tests_1rm` |
| Competición | `competiciones`, `atletas_competiciones`, `pruebas`, `pruebas_competicion`, `inscripciones_pruebas`, `clasificaciones_equipos`, `puntuaciones_equipo` |

## Reglas para Claude

1. **Explica cada cambio para principiantes.** El grupo está aprendiendo: di qué
   has cambiado, por qué, y cómo comprobarlo, sin dar nada por sabido.
2. **No cambies tablas sin aprobación.** Cualquier cambio en el esquema (crear,
   borrar o modificar tablas, columnas o políticas) se propone primero como una
   migración nueva en `supabase/migraciones/` y se explica; solo se aplica en
   Supabase cuando el grupo lo aprueba expresamente.
3. **No uses nunca la secret key de Supabase** (ni la antigua `service_role`).
   En el código de la página solo va la clave pública (*publishable* / `anon`);
   la seguridad la ponen las políticas RLS.
4. Trabaja siempre en una rama nueva y abre un Pull Request.
5. Si el diagrama o una petición es ambigua, pregunta antes de decidir.
