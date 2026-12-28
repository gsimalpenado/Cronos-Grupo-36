-- =====================================================================
-- 010_ejercicios_categoria_e_indicaciones.sql · CRONOS · Catálogo de ejercicios
--
-- Cambio A del plan de implementación: dos atributos nuevos en la
-- entidad Ejercicio.
--   · categoria: para ordenar y filtrar el catálogo. Lista cerrada, la
--     misma del artefacto de Cronos. Es obligatoria: si no se dice nada,
--     vale 'Sin categoría'. Así ninguna fila se queda con un nulo (regla
--     de clase) y los ejercicios que ya existían siguen siendo válidos.
--   · indicaciones: la clave técnica que lee el atleta. Es opcional, igual
--     que video_demostracion: no todos los ejercicios la necesitan.
--
-- No borra ni cambia ningún dato que ya exista. No cambia relaciones ni
-- claves. Las políticas RLS de "ejercicios" (migración 005) se aplican a
-- la fila entera, así que también protegen las columnas nuevas.
-- =====================================================================

alter table public.ejercicios
  add column categoria text not null default 'Sin categoría'
    check (categoria in ('Carrera', 'Técnica de carrera', 'Movilidad', 'Estiramientos',
                         'Fuerza', 'Core', 'Pliometría', 'Readaptación', 'Sin categoría')),
  add column indicaciones text;
