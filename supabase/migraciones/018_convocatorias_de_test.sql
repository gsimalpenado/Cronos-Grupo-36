-- =====================================================================
-- 018_convocatorias_de_test.sql · CRONOS · Programar tests (cambio F)
--
-- Cambia el modelo E-R: entidad nueva CONVOCATORIA DE TEST (tipo y fecha).
--   · Entrenador   1 ── N Convocatoria  (obligatorio en N → regla 4: clave dentro)
--   · Ejercicio    1 ── N Convocatoria  (solo en 1RM → regla 5: tabla aparte)
--   · Convocatoria N ── M Atleta        (tabla aparte)
--
-- ¿Por qué no se guarda como un test sin resultado? Porque Test VAM y
-- Test 1RM exigen un resultado, y habría que dejar columnas vacías.
-- Una convocatoria es un test PENDIENTE: al apuntar el resultado de un
-- atleta sale de ella, y sin atletas la convocatoria se borra sola.
--
-- Las tablas que ya existen no cambian.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Tablas
-- ---------------------------------------------------------------------
create table public.convocatorias_test (
  id_convocatoria  uuid primary key default gen_random_uuid(),
  dni_entrenador   text not null references public.entrenadores (dni_entrenador) on update cascade on delete cascade,
  tipo             text not null check (tipo in ('VAM', '1RM')),
  fecha            date not null
);
create index on public.convocatorias_test (dni_entrenador, fecha);

create table public.convocatorias_ejercicio (
  id_convocatoria  uuid primary key references public.convocatorias_test (id_convocatoria) on delete cascade,
  id_ejercicio     uuid not null references public.ejercicios (id_ejercicio) on delete restrict
);
create index on public.convocatorias_ejercicio (id_ejercicio);

create table public.atletas_convocatorias (
  id_convocatoria  uuid not null references public.convocatorias_test (id_convocatoria) on delete cascade,
  dni_atleta       text not null references public.atletas (dni_atleta) on update cascade on delete cascade,
  primary key (id_convocatoria, dni_atleta)
);
create index on public.atletas_convocatorias (dni_atleta);


-- ---------------------------------------------------------------------
-- 2. Seguridad: la gestiona su entrenador; cada atleta ve solo las suyas
-- ---------------------------------------------------------------------
create function public.dueno_convocatoria(p_id uuid) returns text
language sql stable security definer set search_path = ''
as $$ select dni_entrenador from public.convocatorias_test where id_convocatoria = p_id; $$;

create function public.estoy_convocado(p_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.tiene_rol('atleta')
     and exists (select 1 from public.atletas_convocatorias where id_convocatoria = p_id and dni_atleta = public.mi_dni());
$$;

alter table public.convocatorias_test      enable row level security;
alter table public.convocatorias_ejercicio enable row level security;
alter table public.atletas_convocatorias   enable row level security;

create policy "ver convocatorias_test" on public.convocatorias_test
  for select to authenticated using (public.es_mio(dni_entrenador) or public.estoy_convocado(id_convocatoria));
create policy "gestionar convocatorias_test" on public.convocatorias_test
  for all to authenticated using (public.es_mio(dni_entrenador)) with check (public.es_mio(dni_entrenador));

create policy "ver convocatorias_ejercicio" on public.convocatorias_ejercicio
  for select to authenticated
  using (public.es_mio(public.dueno_convocatoria(id_convocatoria)) or public.estoy_convocado(id_convocatoria));
create policy "gestionar convocatorias_ejercicio" on public.convocatorias_ejercicio
  for all to authenticated
  using (public.es_mio(public.dueno_convocatoria(id_convocatoria)))
  with check (public.es_mio(public.dueno_convocatoria(id_convocatoria))
              and public.dueno_ejercicio(id_ejercicio) = public.dueno_convocatoria(id_convocatoria));

create policy "ver atletas_convocatorias" on public.atletas_convocatorias
  for select to authenticated using (public.puede_ver_atleta(dni_atleta));
create policy "gestionar atletas_convocatorias" on public.atletas_convocatorias
  for all to authenticated
  using (public.es_mio(public.dueno_convocatoria(id_convocatoria)))
  with check (public.es_mio(public.dueno_convocatoria(id_convocatoria)) and public.gestiona_atleta(dni_atleta));

revoke all on public.convocatorias_test, public.convocatorias_ejercicio, public.atletas_convocatorias from anon;
grant select, insert, update, delete on public.convocatorias_test, public.convocatorias_ejercicio, public.atletas_convocatorias to authenticated;
revoke execute on function public.dueno_convocatoria(uuid), public.estoy_convocado(uuid) from public, anon;
grant execute on function public.dueno_convocatoria(uuid), public.estoy_convocado(uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 3. Reglas que una clave ajena no puede expresar
-- ---------------------------------------------------------------------
-- Una convocatoria tiene al menos un atleta, y lleva ejercicio solo si es de
-- 1RM. "deferred": se comprueba al terminar la operación, no a mitad.
create function public.comprobar_convocatoria()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id   uuid := case when tg_op = 'DELETE' then old.id_convocatoria else new.id_convocatoria end;
  v_tipo text;
begin
  select tipo into v_tipo from public.convocatorias_test where id_convocatoria = v_id;
  if not found then return null; end if;      -- ya se ha borrado
  if not exists (select 1 from public.atletas_convocatorias where id_convocatoria = v_id) then
    raise exception 'CRONOS_CONVOCATORIA_SIN_ATLETAS' using hint = 'Elige al menos un atleta.';
  end if;
  if (v_tipo = '1RM') <> exists (select 1 from public.convocatorias_ejercicio where id_convocatoria = v_id) then
    raise exception 'CRONOS_CONVOCATORIA_EJERCICIO' using hint = 'El test de 1RM necesita un ejercicio, y el de VAM no lleva.';
  end if;
  return null;
end;
$$;

create constraint trigger comprobar_convocatoria
  after insert or update on public.convocatorias_test
  deferrable initially deferred
  for each row execute function public.comprobar_convocatoria();
create constraint trigger comprobar_convocatoria
  after insert or delete on public.convocatorias_ejercicio
  deferrable initially deferred
  for each row execute function public.comprobar_convocatoria();

-- Al salir su último atleta, la convocatoria se borra
create function public.borrar_convocatoria_vacia()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.convocatorias_test c
  where c.id_convocatoria = old.id_convocatoria
    and not exists (select 1 from public.atletas_convocatorias a where a.id_convocatoria = c.id_convocatoria);
  return null;
end;
$$;

create trigger borrar_convocatoria_vacia
  after delete on public.atletas_convocatorias
  for each row execute function public.borrar_convocatoria_vacia();

-- Si un atleta pasa a un grupo de OTRO entrenador, sale de las del anterior
create function public.dejar_convocatorias_ajenas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.atletas_convocatorias a
  using public.convocatorias_test c, public.grupos_entrenamiento g
  where a.dni_atleta = new.dni_atleta and c.id_convocatoria = a.id_convocatoria
    and g.nombre_grupo = new.nombre_grupo and g.dni_entrenador <> c.dni_entrenador;
  return null;
end;
$$;

create trigger dejar_convocatorias_ajenas
  after update of nombre_grupo on public.atletas
  for each row when (old.nombre_grupo is distinct from new.nombre_grupo)
  execute function public.dejar_convocatorias_ajenas();

revoke execute on function public.comprobar_convocatoria(), public.borrar_convocatoria_vacia(), public.dejar_convocatorias_ajenas() from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 4. Programar un test o cambiarlo, todo o nada
--
--   Cronos.db.rpc("guardar_convocatoria", { p_id_convocatoria, p_tipo, p_fecha, p_id_ejercicio, p_atletas })
--   · sin p_id_convocatoria: la crea
--   · con él: cambia la fecha y deja convocados a los de p_atletas
--     (el tipo y el ejercicio no se cambian: sería otro test)
-- Si ese día ya hay una igual, los atletas se añaden a ella: así cada test
-- programado aparece una sola vez. Devuelve su id.
-- "security invoker": mandan las políticas RLS de quien la llama.
-- ---------------------------------------------------------------------
create function public.guardar_convocatoria(p_id_convocatoria uuid, p_tipo text, p_fecha date, p_id_ejercicio uuid, p_atletas text[])
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id        uuid := p_id_convocatoria;
  v_tipo      text := p_tipo;
  v_ejercicio uuid := p_id_ejercicio;
  v_dueno     text := public.mi_dni();
  v_antes     date;
  v_igual     uuid;
begin
  if coalesce(cardinality(p_atletas), 0) = 0 then
    raise exception 'CRONOS_CONVOCATORIA_SIN_ATLETAS' using hint = 'Elige al menos un atleta.';
  end if;
  if v_id is not null then
    select c.tipo, c.fecha, c.dni_entrenador, e.id_ejercicio into v_tipo, v_antes, v_dueno, v_ejercicio
    from public.convocatorias_test c left join public.convocatorias_ejercicio e using (id_convocatoria)
    where c.id_convocatoria = v_id and public.es_mio(c.dni_entrenador);
    if not found then
      raise exception 'CRONOS_CONVOCATORIA_NO_ENCONTRADA' using hint = 'Ese test programado ya no existe.';
    end if;
  end if;
  if p_fecha is null or (p_fecha is distinct from v_antes and p_fecha < (now() at time zone 'Europe/Madrid')::date) then
    raise exception 'CRONOS_FECHA_PASADA' using hint = 'La fecha tiene que ser hoy o un día futuro.';
  end if;

  select c.id_convocatoria into v_igual
  from public.convocatorias_test c left join public.convocatorias_ejercicio e using (id_convocatoria)
  where c.dni_entrenador = v_dueno and c.tipo = v_tipo and c.fecha = p_fecha
    and e.id_ejercicio is not distinct from v_ejercicio and c.id_convocatoria is distinct from v_id
  limit 1;

  if v_igual is not null then
    delete from public.convocatorias_test where id_convocatoria = v_id;
    v_id := v_igual;
  elsif v_id is null then
    insert into public.convocatorias_test (dni_entrenador, tipo, fecha) values (v_dueno, v_tipo, p_fecha)
    returning id_convocatoria into v_id;
    if v_ejercicio is not null then
      insert into public.convocatorias_ejercicio (id_convocatoria, id_ejercicio) values (v_id, v_ejercicio);
    end if;
  else
    update public.convocatorias_test set fecha = p_fecha where id_convocatoria = v_id;
  end if;

  insert into public.atletas_convocatorias (id_convocatoria, dni_atleta)
    select distinct v_id, dni from unnest(p_atletas) as dni
  on conflict do nothing;
  if v_igual is null then
    delete from public.atletas_convocatorias where id_convocatoria = v_id and dni_atleta <> all (p_atletas);
  end if;
  return v_id;
end;
$$;


-- ---------------------------------------------------------------------
-- 5. Apuntar resultados y sacar de la convocatoria a quien ya lo ha hecho
--
--   Cronos.db.rpc("guardar_tests", { p_tipo, p_tests, p_id_convocatoria })
--   · p_tests: las filas de tests_vam o de tests_1rm
--   · p_id_convocatoria: la que se está apuntando (o null)
-- Sale de esa convocatoria aunque el test se haga otro día, y de la que
-- tuviera para ese mismo test en la misma fecha.
-- ---------------------------------------------------------------------
create function public.guardar_tests(p_tipo text, p_tests jsonb, p_id_convocatoria uuid default null)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_tipo = 'VAM' then
    insert into public.tests_vam (dni_atleta, fecha, velocidad_ultimo_nivel, segundos_aguantados)
      select dni_atleta, fecha, velocidad_ultimo_nivel, segundos_aguantados
      from jsonb_to_recordset(p_tests) as t (dni_atleta text, fecha date, velocidad_ultimo_nivel numeric, segundos_aguantados integer);
  elsif p_tipo = '1RM' then
    insert into public.tests_1rm (dni_atleta, fecha, id_ejercicio, carga_kg, repeticiones)
      select dni_atleta, fecha, id_ejercicio, carga_kg, repeticiones
      from jsonb_to_recordset(p_tests) as t (dni_atleta text, fecha date, id_ejercicio uuid, carga_kg numeric, repeticiones integer);
  else
    raise exception 'CRONOS_TIPO_DE_TEST' using hint = 'El test tiene que ser VAM o 1RM.';
  end if;

  delete from public.atletas_convocatorias a
  using public.convocatorias_test c left join public.convocatorias_ejercicio e on e.id_convocatoria = c.id_convocatoria,
        jsonb_to_recordset(p_tests) as t (dni_atleta text, fecha date, id_ejercicio uuid)
  where c.id_convocatoria = a.id_convocatoria and a.dni_atleta = t.dni_atleta and c.tipo = p_tipo
    and (p_tipo = 'VAM' or e.id_ejercicio = t.id_ejercicio)
    and (c.id_convocatoria = p_id_convocatoria or c.fecha = t.fecha);
end;
$$;

revoke execute on function public.guardar_convocatoria(uuid, text, date, uuid, text[]), public.guardar_tests(text, jsonb, uuid) from public, anon;
grant execute on function public.guardar_convocatoria(uuid, text, date, uuid, text[]), public.guardar_tests(text, jsonb, uuid) to authenticated;
