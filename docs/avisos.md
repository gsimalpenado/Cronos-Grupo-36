# Avisos y guía de uso

Función 11 del plan de implementación de Cronos.

## Avisos

Salen en el inicio, debajo del saludo. Cada uno es un enlace a donde se resuelve.

| Quién | Aviso | De dónde sale |
|---|---|---|
| Entrenador | Un atleta pide entrar en tus grupos | `solicitudes_alta` pendientes |
| Entrenador | Un atleta pide plaza en una competición | `solicitudes_inscripcion` pendientes, si no ha terminado |
| Entrenador | Un test es hoy, o le faltan los resultados | `convocatorias_test` hasta hoy |
| Entrenador | Un grupo con atletas tiene esta semana sin planificar o sin sesiones | `semanas` y `sesiones` |
| Entrenador | Un atleta no tiene semana asignada | `atletas_semanas` |
| Atleta | La respuesta a su última solicitud de plaza, hasta que se celebra | `solicitudes_inscripcion` |
| Atleta | Tests y competiciones de los próximos 7 días | `atletas_convocatorias`, `atletas_competiciones` |
| Atleta | Un plazo de inscripción acaba en 7 días o menos | `competiciones` |

**No cambia el modelo E-R y no se guarda nada.** El artefacto guardaba cada aviso y si se había leído.
Aquí se decidió calcularlos al entrar: un aviso sale mientras hay algo pendiente y desaparece al resolverlo.
Por eso no hay «marcar como leído», ni avisos de algo que ya ha pasado, como «Ana se ha inscrito».

Si falla una consulta, la página lo dice en vez de dar por hecho que no hay nada pendiente.

## Guía de uso

`public/ayuda.html`. Se abre desde la pantalla de acceso y desde los dos inicios, y no hace falta
tener cuenta. Si cambia una pantalla, hay que cambiar también la guía.

## Dónde está el código

- `js/avisos.js`: `Cronos.avisos.deEntrenador` y `Cronos.avisos.deAtleta`.

## Cómo comprobarlo

1. Automático: `python3 pruebas/web/probar_acceso.py` (pruebas V1 a V14).
2. A mano: programa un test para hoy y vuelve al inicio. Tiene que salir «Test VAM: es hoy».
