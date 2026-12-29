# Mis atletas y ficha del atleta (`mis-atletas.html`)

Función 5 del plan de implementación de Cronos. **No cambia el modelo E-R.** Añade una
regla automática en la base de datos (migración 012).

## Qué puede hacer el entrenador

1. Ver sus atletas por grupo, con su última VAM.
2. Pulsar en uno para abrir su **ficha**: sus datos, sus tests, su semana (con su ritmo
   y sus kg en cada tarea) y sus competiciones.
3. **Editar la ficha**: nombre, fecha de nacimiento, sexo, categoría y grupo. El DNI no
   se puede cambiar, porque es lo que une la ficha con su cuenta.
4. **Cambiarlo de grupo**, entre los grupos del mismo entrenador.

Las competiciones se crean en `competiciones.html` (ver `docs/competiciones.md`).

## Cómo encaja en el modelo E-R

| En la pantalla | Tabla | Relación del diagrama |
|---|---|---|
| Datos y grupo | `atletas` | Grupo 1:N Atleta |
| Tests | `tests_vam`, `tests_1rm` | Atleta 1:N Test |
| Tests programados | `convocatorias_test`, `atletas_convocatorias` | Convocatoria N:M Atleta |
| Su semana | `semanas`, `sesiones` | Grupo planifica Semana, Semana contiene Sesión |
| Dorsal, bus y alojamiento | `atletas_competiciones` | Atleta participa en Competición |
| Resultado y puesto | `inscripciones_pruebas` | Atleta está inscrito en Prueba de competición |

## Qué pasa al cambiar de grupo

Lo hace la base de datos (trigger `seguir_semanas_del_grupo`), también cuando un atleta
nuevo entra con su código:

- Deja de seguir las semanas del grupo anterior, **también las pasadas**, porque un atleta
  solo sigue semanas de su grupo (regla de la migración 006). Las semanas y sus sesiones
  no se borran: siguen en el grupo.
- Sigue la semana en curso y las futuras del grupo nuevo. Si en unas fechas hay varias a la
  vez (normal, lesionados…), no se le apunta a ninguna: la elige su entrenador.
- Conserva sus tests y sus competiciones.

## Detalles

- El nombre de la ficha (`atletas`) y el de la cuenta (`perfiles`) son datos distintos: el
  entrenador cambia el de la ficha, y el saludo del atleta sigue usando el de su cuenta.
- El DNI no se escribe en la dirección de la página: se guarda en el historial del navegador.
- `js/semana-atleta.js` dibuja la semana de un atleta. Lo usan esta ficha y `atleta.html`.

## Cómo comprobarlo

1. Automático: `python3 pruebas/web/probar_acceso.py` (pruebas F1 a F14) y
   `supabase/pruebas/012_pruebas.sql` (6 pruebas).
2. A mano: crea dos grupos, abre «Ver mis atletas», entra en un atleta, pulsa «Editar
   ficha» y cámbialo de grupo. Su semana pasa a ser la del grupo nuevo.
