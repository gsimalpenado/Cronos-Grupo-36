# Catálogo de ejercicios (`ejercicios.html`)

Función 2 del plan de implementación de Cronos. Necesita la **migración 010**
(cambio A del plan), que añade dos datos a cada ejercicio.

## Qué puede hacer el entrenador

- **Ver** sus ejercicios ordenados por categoría, con sus indicaciones, su vídeo
  y dónde se usan («En 3 tareas y 1 test»).
- **Buscar** por nombre o por indicaciones. No importan las mayúsculas ni las tildes.
- **Filtrar** por categoría.
- **Crear y editar.** Solo el nombre es obligatorio. Al cambiar el nombre, cambia
  también en las tareas que lo habían copiado (solo o junto a otros).
- **Borrar** pulsando dos veces. Un ejercicio que se usa en una tarea o en un test
  no se puede borrar: la página no enseña el botón y la base de datos lo impide.

Cada entrenador tiene su propio catálogo. Una cuenta que solo es admin ve un aviso.

## Qué ve el atleta

En cada tarea de su semana, **«Cómo se hace»** abre las indicaciones y el vídeo
del ejercicio. Solo sale si el ejercicio tiene alguna de las dos cosas.

## Cómo encaja en el modelo E-R

| En la pantalla | Columna de `ejercicios` | Estado |
|---|---|---|
| Nombre | `nombre_ejercicio` | Ya existía |
| Vídeo o demostración | `video_demostracion` | Ya existía |
| Categoría | `categoria` | **Nuevo** (migración 010) |
| Indicaciones | `indicaciones` | **Nuevo** (migración 010) |

Categorías: Carrera, Técnica de carrera, Movilidad, Estiramientos, Fuerza, Core,
Pliometría, Readaptación y «Sin categoría». Para añadir otra hay que cambiar la
lista en la base de datos (una migración) y en `js/ejercicios.js`.

Los ejercicios que se crean desde Planificar quedan en «Sin categoría»: se filtran
en el catálogo y se completan. Los que se crean desde un test 1RM quedan en «Fuerza».

## Seguridad de los enlaces

Un enlace lo escribe una persona y lo abre otra. `Cronos.enlaceWeb()` (en
`js/panel.js`) solo acepta direcciones `http` o `https`; si no lo es, la página no
enseña el enlace.

## Diferencia con el artefacto

El artefacto enlaza una búsqueda de YouTube cuando un ejercicio no tiene vídeo.
Aquí no: hay atletas menores, así que solo se enseña el vídeo que elige su entrenador.

## Cómo comprobarlo

1. Automático: `python3 pruebas/web/probar_acceso.py` (pruebas 41 a 41t) y
   `supabase/pruebas/010_pruebas.sql`.
2. A mano: entra como entrenador, pulsa «Catálogo de ejercicios», edita uno de los
   tuyos y ponle categoría e indicaciones. Entra como un atleta que lo tenga en su
   semana y abre «Cómo se hace».
