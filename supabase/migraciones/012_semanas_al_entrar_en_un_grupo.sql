-- =====================================================================
-- 012_semanas_al_entrar_en_un_grupo.sql · CRONOS · Grupos y ficha del atleta
--
-- NO cambia el modelo E-R: ni tablas, ni columnas, ni permisos nuevos.
-- Es una regla automática (trigger) sobre la relación que ya existe
-- "Atleta N ── Sigue ── M Semana" (tabla atletas_semanas).
--
-- El problema: al crear una semana se apunta a los atletas que hay en el
-- grupo ESE día. Quien entraba después, o cambiaba de grupo, no quedaba
-- apuntado a las semanas ya creadas, y seguía en las del grupo anterior.
--
-- La regla, igual que en el artefacto de Cronos. Al entrar en un grupo:
--   1. Deja de seguir las semanas de otros grupos (regla de la 006:
--      un atleta solo sigue semanas de SU grupo).
--   2. Pasa a seguir la semana en curso y las futuras de su grupo.
--      Si en las mismas fechas hay varias (normal, lesionados…) no se le
--      apunta a ninguna: la elige su entrenador.
-- =====================================================================

create function public.seguir_semanas_del_grupo()
returns trigger
language plpgsql
security definer          -- también la dispara un atleta al registrarse con su código
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.nombre_grupo = old.nombre_grupo then
      return null;
    end if;
    -- Si el grupo anterior ya no existe, es que se le ha cambiado el NOMBRE:
    -- es el mismo grupo y sus semanas se actualizan solas (on update cascade)
    if not exists (select 1 from public.grupos_entrenamiento where nombre_grupo = old.nombre_grupo) then
      return null;
    end if;
    delete from public.atletas_semanas
    where dni_atleta = new.dni_atleta and nombre_grupo <> new.nombre_grupo;
  end if;

  insert into public.atletas_semanas (dni_atleta, fecha_inicio, tipo_planificacion, nombre_grupo)
  select new.dni_atleta, s.fecha_inicio, s.tipo_planificacion, s.nombre_grupo
  from public.semanas s
  where s.nombre_grupo = new.nombre_grupo
    and s.fecha_fin >= (now() at time zone 'Europe/Madrid')::date
    and not exists (            -- ninguna otra semana del grupo coincide en fechas
      select 1 from public.semanas otra
      where otra.nombre_grupo = s.nombre_grupo
        and (otra.fecha_inicio, otra.tipo_planificacion) <> (s.fecha_inicio, s.tipo_planificacion)
        and otra.fecha_inicio <= s.fecha_fin and otra.fecha_fin >= s.fecha_inicio)
  on conflict do nothing;
  return null;
end;
$$;

create trigger seguir_semanas_del_grupo
  after insert or update of nombre_grupo on public.atletas
  for each row execute function public.seguir_semanas_del_grupo();

-- Solo la usa el trigger: nadie la llama desde la página
revoke execute on function public.seguir_semanas_del_grupo() from public, anon, authenticated;


-- Los atletas que ya estaban: se les apunta igual, a la semana en curso y a
-- las futuras de su grupo que nadie sigue todavía y que no coinciden con otra
insert into public.atletas_semanas (dni_atleta, fecha_inicio, tipo_planificacion, nombre_grupo)
select a.dni_atleta, s.fecha_inicio, s.tipo_planificacion, s.nombre_grupo
from public.atletas a
join public.semanas s on s.nombre_grupo = a.nombre_grupo
where s.fecha_fin >= (now() at time zone 'Europe/Madrid')::date
  and not exists (
    select 1 from public.semanas otra
    where otra.nombre_grupo = s.nombre_grupo
      and (otra.fecha_inicio, otra.tipo_planificacion) <> (s.fecha_inicio, s.tipo_planificacion)
      and otra.fecha_inicio <= s.fecha_fin and otra.fecha_fin >= s.fecha_inicio)
  and not exists (
    select 1 from public.atletas_semanas x
    where x.fecha_inicio = s.fecha_inicio and x.tipo_planificacion = s.tipo_planificacion and x.nombre_grupo = s.nombre_grupo)
on conflict do nothing;
