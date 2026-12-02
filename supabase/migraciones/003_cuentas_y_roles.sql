-- =====================================================================
-- 003_cuentas_y_roles.sql · CRONOS · Cuentas, roles y registro controlado
--
-- Qué añade:
--   * perfiles               → una fila por cuenta (nombre, DNI, nacimiento, estado)
--   * roles_usuario          → los roles de cada cuenta: atleta, entrenador, admin
--                              (una persona puede tener varios)
--   * codigos_invitacion     → códigos para registrarse con un rol (y un grupo)
--   * solicitudes_alta       → quien se registra sin código queda pendiente
--   * consentimientos        → qué aceptó cada usuario y cuándo (RGPD)
--   * consentimientos_tutor  → menores de 14: email del tutor y estado
--
-- Idea clave: el rol NUNCA lo decide la página web. Cuando Supabase crea una
-- cuenta nueva, la función registrar_nuevo_usuario() (un trigger) comprueba
-- el código de invitación y asigna el rol aquí, dentro de la base de datos.
--
-- Esta migración NO cambia las políticas de las 26 tablas antiguas: eso lo
-- hace 004_seguridad_por_rol.sql, que debe aplicarse ANTES de activar el
-- registro público en Supabase.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. TABLAS
-- ---------------------------------------------------------------------

-- Perfil 1 ── 1 Cuenta de Supabase (auth.users)
-- El DNI une la cuenta con su ficha en atletas.dni_atleta y/o
-- entrenadores.dni_entrenador.
create table public.perfiles (
  id                uuid primary key references auth.users (id) on delete cascade,
  dni               text not null unique,
  nombre_apellidos  text not null,
  fecha_nacimiento  date not null check (fecha_nacimiento > '1900-01-01'),
  estado            text not null default 'activo'
                      check (estado in ('activo', 'pendiente_consentimiento')),
  creado_en         timestamptz not null default now()
);

-- Perfil 1 ── N Rol
create table public.roles_usuario (
  id_usuario     uuid not null references public.perfiles (id) on delete cascade,
  rol            text not null check (rol in ('atleta', 'entrenador', 'admin')),
  concedido_en   timestamptz not null default now(),
  concedido_por  uuid references public.perfiles (id) on delete set null,
  primary key (id_usuario, rol)
);

-- Genera códigos de 10 caracteres como "3F9A0C7B21", a partir de un número
-- aleatorio seguro (gen_random_uuid).
create function public.generar_codigo()
returns text
language sql
volatile
set search_path = ''
as $$
  select upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
$$;

-- Grupo 1 ── N Código (los de atleta siempre llevan grupo)
create table public.codigos_invitacion (
  codigo         text primary key default public.generar_codigo(),
  rol            text not null check (rol in ('atleta', 'entrenador')),
  nombre_grupo   text references public.grupos_entrenamiento (nombre_grupo)
                   on update cascade on delete cascade,
  caduca_en      timestamptz not null default now() + interval '30 days',
  usos_maximos   integer not null default 1 check (usos_maximos > 0),
  usos           integer not null default 0 check (usos >= 0),
  activo         boolean not null default true,
  creado_por     uuid references public.perfiles (id) on delete set null,
  creado_en      timestamptz not null default now(),
  check (usos <= usos_maximos),
  check (rol <> 'atleta' or nombre_grupo is not null)
);

-- Perfil 1 ── N Solicitud de alta
create table public.solicitudes_alta (
  id_solicitud    bigint generated always as identity primary key,
  id_usuario      uuid not null references public.perfiles (id) on delete cascade,
  rol_solicitado  text not null check (rol_solicitado in ('atleta', 'entrenador')),
  nombre_grupo    text references public.grupos_entrenamiento (nombre_grupo)
                    on update cascade on delete set null,
  mensaje         text,
  estado          text not null default 'pendiente'
                    check (estado in ('pendiente', 'aprobada', 'rechazada')),
  creada_en       timestamptz not null default now(),
  revisada_por    uuid references public.perfiles (id) on delete set null,
  revisada_en     timestamptz
);

-- Como mucho una solicitud pendiente por persona y rol
create unique index solicitudes_una_pendiente
  on public.solicitudes_alta (id_usuario, rol_solicitado)
  where estado = 'pendiente';

-- Perfil 1 ── N Consentimiento. Solo se añaden filas: si alguien retira
-- un permiso, se guarda una fila nueva con aceptado = false.
create table public.consentimientos (
  id_consentimiento  bigint generated always as identity primary key,
  id_usuario         uuid not null references public.perfiles (id) on delete cascade,
  tipo               text not null check (tipo in ('terminos_privacidad', 'uso_imagen')),
  aceptado           boolean not null,
  version_texto      text not null,
  registrado_en      timestamptz not null default now()
);

-- Perfil 1 ── 0..1 Consentimiento del tutor (solo menores de 14)
-- El envío del email al tutor y la página para confirmar quedan para más
-- adelante: el token ya está preparado para el enlace del email.
create table public.consentimientos_tutor (
  id_usuario     uuid primary key references public.perfiles (id) on delete cascade,
  email_tutor    text not null check (email_tutor like '%_@_%._%'),
  token          uuid not null unique default gen_random_uuid(),
  estado         text not null default 'pendiente'
                   check (estado in ('pendiente', 'confirmado', 'rechazado')),
  solicitado_en  timestamptz not null default now(),
  respondido_en  timestamptz
);


-- ---------------------------------------------------------------------
-- 2. FUNCIONES DE AYUDA para las políticas
-- "security definer" = se ejecutan con permisos del dueño de la base de
-- datos, para poder consultar roles sin que el usuario pueda leerlos todos.
-- "set search_path = ''" obliga a escribir public.tabla: evita trampas.
-- ---------------------------------------------------------------------

-- ¿La cuenta actual tiene este rol y está activa?
create function public.tiene_rol(p_rol text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.roles_usuario ru
    join public.perfiles p on p.id = ru.id_usuario
    where ru.id_usuario = (select auth.uid())
      and ru.rol = p_rol
      and p.estado = 'activo'
  );
$$;

-- DNI de la cuenta actual
create function public.mi_dni()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select dni from public.perfiles where id = (select auth.uid());
$$;

-- ¿La cuenta actual es entrenador de ese grupo?
create function public.es_entrenador_del_grupo(p_grupo text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.tiene_rol('entrenador') and exists (
    select 1 from public.grupos_entrenamiento g
    where g.nombre_grupo = p_grupo
      and g.dni_entrenador = public.mi_dni()
  );
$$;


-- ---------------------------------------------------------------------
-- 3. FUNCIONES INTERNAS (no se pueden llamar desde la página)
-- ---------------------------------------------------------------------

-- Crea o enlaza la ficha de atleta/entrenador y concede el rol.
create function public.conceder_rol_con_ficha(
  p_usuario uuid, p_rol text, p_grupo text, p_concedido_por uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_perfil public.perfiles;
  v_grupo_actual text;
begin
  select * into v_perfil from public.perfiles where id = p_usuario;

  if p_rol = 'atleta' then
    if p_grupo is null then
      raise exception 'CRONOS_ATLETA_SIN_GRUPO';
    end if;
    select nombre_grupo into v_grupo_actual
      from public.atletas where dni_atleta = v_perfil.dni;
    if not found then
      insert into public.atletas (dni_atleta, nombre_apellidos, fecha_nacimiento, nombre_grupo)
      values (v_perfil.dni, v_perfil.nombre_apellidos, v_perfil.fecha_nacimiento, p_grupo);
    elsif v_grupo_actual is null or v_grupo_actual = p_grupo then
      -- La ficha ya existía (la creó un entrenador): se enlaza por DNI
      update public.atletas set nombre_grupo = p_grupo where dni_atleta = v_perfil.dni;
    else
      -- Ese DNI ya es de un atleta de otro grupo: no lo movemos sin un humano
      raise exception 'CRONOS_DNI_EN_OTRO_GRUPO';
    end if;

  elsif p_rol = 'entrenador' then
    insert into public.entrenadores (dni_entrenador, nombre_apellidos)
    values (v_perfil.dni, v_perfil.nombre_apellidos)
    on conflict (dni_entrenador) do nothing;
  end if;

  insert into public.roles_usuario (id_usuario, rol, concedido_por)
  values (p_usuario, p_rol, p_concedido_por)
  on conflict do nothing;
end;
$$;

-- Comprueba y gasta un uso de un código. Bloquea la fila (for update)
-- para que dos registros a la vez no gasten el último uso los dos.
create function public.aplicar_codigo(p_usuario uuid, p_codigo text, p_rol text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_codigo public.codigos_invitacion;
begin
  select * into v_codigo
    from public.codigos_invitacion
    where codigo = upper(trim(p_codigo))
    for update;

  if not found
     or not v_codigo.activo
     or v_codigo.caduca_en <= now()
     or v_codigo.usos >= v_codigo.usos_maximos then
    raise exception 'CRONOS_CODIGO_NO_VALIDO';
  end if;
  if v_codigo.rol <> p_rol then
    raise exception 'CRONOS_CODIGO_DE_OTRO_ROL';
  end if;

  update public.codigos_invitacion set usos = usos + 1 where codigo = v_codigo.codigo;
  perform public.conceder_rol_con_ficha(p_usuario, v_codigo.rol, v_codigo.nombre_grupo, v_codigo.creado_por);
end;
$$;


-- ---------------------------------------------------------------------
-- 4. REGISTRO: se ejecuta solo cuando Supabase crea una cuenta
-- La página envía los datos en "options.data" de signUp(); llegan aquí
-- en new.raw_user_meta_data. Si algo no cuadra, se lanza un error y la
-- cuenta NO se crea.
-- ---------------------------------------------------------------------
create function public.registrar_nuevo_usuario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  m          jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_rol      text  := m ->> 'rol';
  v_dni      text  := upper(regexp_replace(coalesce(m ->> 'dni', ''), '[\s-]', '', 'g'));
  v_nombre   text  := trim(coalesce(m ->> 'nombre_apellidos', ''));
  v_fecha    date;
  v_menor    boolean;
  v_codigo   text  := nullif(upper(trim(coalesce(m ->> 'codigo', ''))), '');
  v_version  text  := coalesce(m ->> 'version_textos', 'sin-version');
begin
  -- Cuentas creadas por otras vías (panel de Supabase, enlace mágico…):
  -- no se tocan y se quedan sin rol, es decir, sin acceso a nada.
  if coalesce(m ->> 'origen', '') <> 'registro_cronos' then
    return new;
  end if;

  if coalesce((m ->> 'acepta_terminos')::boolean, false) is not true then
    raise exception 'CRONOS_FALTAN_TERMINOS';
  end if;
  if v_rol is null or v_rol not in ('atleta', 'entrenador') then
    raise exception 'CRONOS_ROL_NO_VALIDO';
  end if;
  if length(v_nombre) < 3 then
    raise exception 'CRONOS_FALTA_NOMBRE';
  end if;
  if v_dni !~ '^[0-9XYZ][0-9]{7}[A-Z]$' then
    raise exception 'CRONOS_DNI_NO_VALIDO';
  end if;

  v_fecha := (m ->> 'fecha_nacimiento')::date;
  if v_fecha is null or v_fecha > current_date or v_fecha < date '1900-01-01' then
    raise exception 'CRONOS_FECHA_NO_VALIDA';
  end if;

  -- Menor de 14 años: necesita el consentimiento de su madre, padre o tutor
  v_menor := v_fecha > (current_date - interval '14 years');
  if v_menor and coalesce(m ->> 'email_tutor', '') = '' then
    raise exception 'CRONOS_FALTA_EMAIL_TUTOR';
  end if;

  insert into public.perfiles (id, dni, nombre_apellidos, fecha_nacimiento, estado)
  values (new.id, v_dni, v_nombre, v_fecha,
          case when v_menor then 'pendiente_consentimiento' else 'activo' end);

  insert into public.consentimientos (id_usuario, tipo, aceptado, version_texto)
  values (new.id, 'terminos_privacidad', true, v_version),
         (new.id, 'uso_imagen', coalesce((m ->> 'acepta_imagen')::boolean, false), v_version);

  if v_menor then
    insert into public.consentimientos_tutor (id_usuario, email_tutor)
    values (new.id, lower(trim(m ->> 'email_tutor')));
  end if;

  if v_codigo is not null then
    perform public.aplicar_codigo(new.id, v_codigo, v_rol);
  else
    insert into public.solicitudes_alta (id_usuario, rol_solicitado, mensaje)
    values (new.id, v_rol, nullif(trim(coalesce(m ->> 'mensaje', '')), ''));
  end if;

  return new;
end;
$$;

create trigger al_crear_cuenta
  after insert on auth.users
  for each row execute function public.registrar_nuevo_usuario();


-- ---------------------------------------------------------------------
-- 5. FUNCIONES QUE SÍ PUEDE LLAMAR LA PÁGINA (db.rpc(...))
-- ---------------------------------------------------------------------

-- Antes de registrarse: ¿este código sirve? Devuelve el rol y el grupo,
-- o null si no vale. No revela nada más (ni usos, ni quién lo creó).
create function public.comprobar_codigo(p_codigo text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('rol', rol, 'nombre_grupo', nombre_grupo)
  from public.codigos_invitacion
  where codigo = upper(trim(p_codigo))
    and activo
    and caduca_en > now()
    and usos < usos_maximos;
$$;

-- Con la sesión iniciada: canjear otro código (p. ej. un atleta que
-- también pasa a ser entrenador, con la misma cuenta).
create function public.canjear_codigo(p_codigo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rol text;
begin
  if not exists (select 1 from public.perfiles
                 where id = (select auth.uid()) and estado = 'activo') then
    raise exception 'CRONOS_CUENTA_NO_ACTIVA';
  end if;
  select rol into v_rol from public.codigos_invitacion where codigo = upper(trim(p_codigo));
  perform public.aplicar_codigo((select auth.uid()), p_codigo, coalesce(v_rol, 'atleta'));
end;
$$;

-- Aprobar una solicitud: un admin aprueba cualquiera; un entrenador solo
-- las de atletas para un grupo suyo.
create function public.aprobar_solicitud(p_id_solicitud bigint, p_grupo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.solicitudes_alta;
  v_grupo text;
begin
  select * into s from public.solicitudes_alta
    where id_solicitud = p_id_solicitud and estado = 'pendiente'
    for update;
  if not found then
    raise exception 'CRONOS_SOLICITUD_NO_ENCONTRADA';
  end if;

  v_grupo := coalesce(p_grupo, s.nombre_grupo);
  if not (public.tiene_rol('admin')
          or (s.rol_solicitado = 'atleta' and public.es_entrenador_del_grupo(v_grupo))) then
    raise exception 'CRONOS_SIN_PERMISO';
  end if;

  perform public.conceder_rol_con_ficha(s.id_usuario, s.rol_solicitado, v_grupo, (select auth.uid()));
  update public.solicitudes_alta
    set estado = 'aprobada', nombre_grupo = v_grupo,
        revisada_por = (select auth.uid()), revisada_en = now()
    where id_solicitud = p_id_solicitud;
end;
$$;

create function public.rechazar_solicitud(p_id_solicitud bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.solicitudes_alta;
begin
  select * into s from public.solicitudes_alta
    where id_solicitud = p_id_solicitud and estado = 'pendiente';
  if not found then
    raise exception 'CRONOS_SOLICITUD_NO_ENCONTRADA';
  end if;
  if not (public.tiene_rol('admin')
          or (s.rol_solicitado = 'atleta' and public.es_entrenador_del_grupo(s.nombre_grupo))) then
    raise exception 'CRONOS_SIN_PERMISO';
  end if;
  update public.solicitudes_alta
    set estado = 'rechazada', revisada_por = (select auth.uid()), revisada_en = now()
    where id_solicitud = p_id_solicitud;
end;
$$;


-- ---------------------------------------------------------------------
-- 6. QUIÉN PUEDE EJECUTAR CADA FUNCIÓN
-- Por defecto, en Supabase cualquiera puede llamar a las funciones de
-- "public". Se lo quitamos a todas y lo damos solo donde hace falta.
-- ---------------------------------------------------------------------
revoke execute on function
  public.generar_codigo(),
  public.tiene_rol(text),
  public.mi_dni(),
  public.es_entrenador_del_grupo(text),
  public.conceder_rol_con_ficha(uuid, text, text, uuid),
  public.aplicar_codigo(uuid, text, text),
  public.registrar_nuevo_usuario(),
  public.comprobar_codigo(text),
  public.canjear_codigo(text),
  public.aprobar_solicitud(bigint, text),
  public.rechazar_solicitud(bigint)
from public, anon, authenticated;

-- generar_codigo: lo usa el valor por defecto al crear un código
grant execute on function public.generar_codigo() to authenticated;
-- Funciones que usan las políticas RLS
grant execute on function public.tiene_rol(text), public.mi_dni(),
  public.es_entrenador_del_grupo(text) to authenticated;
-- La pantalla de registro (aún sin sesión) comprueba el código
grant execute on function public.comprobar_codigo(text) to anon, authenticated;
-- Con sesión iniciada
grant execute on function public.canjear_codigo(text),
  public.aprobar_solicitud(bigint, text),
  public.rechazar_solicitud(bigint) to authenticated;


-- ---------------------------------------------------------------------
-- 7. SEGURIDAD (RLS) DE LAS TABLAS NUEVAS
-- Ninguna política es para "anon": sin sesión no se ve nada.
-- (select auth.uid()) entre paréntesis = Postgres lo calcula una sola vez
-- por consulta, no una vez por fila (más rápido).
-- ---------------------------------------------------------------------
alter table public.perfiles              enable row level security;
alter table public.roles_usuario         enable row level security;
alter table public.codigos_invitacion    enable row level security;
alter table public.solicitudes_alta      enable row level security;
alter table public.consentimientos       enable row level security;
alter table public.consentimientos_tutor enable row level security;

-- PERFILES
-- Ver: el tuyo; un admin, todos; un entrenador, los de los atletas de sus grupos.
create policy "ver perfiles" on public.perfiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or public.tiene_rol('admin')
    or exists (
      select 1 from public.atletas a
      where a.dni_atleta = perfiles.dni
        and public.es_entrenador_del_grupo(a.nombre_grupo)
    )
  );
-- Modificar: solo el tuyo, y solo el nombre (ver los permisos de columna abajo).
create policy "modificar mi perfil" on public.perfiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
revoke update on public.perfiles from authenticated;
grant update (nombre_apellidos) on public.perfiles to authenticated;
-- Nadie crea ni borra perfiles desde la página: lo hace el trigger de registro
-- y, al borrar la cuenta en Supabase, se borra en cascada.

-- ROLES
-- Ver: los tuyos; un admin, todos. Dar o quitar roles: solo un admin.
create policy "ver roles" on public.roles_usuario
  for select to authenticated
  using (id_usuario = (select auth.uid()) or public.tiene_rol('admin'));
create policy "admin concede roles" on public.roles_usuario
  for insert to authenticated
  with check (public.tiene_rol('admin') and concedido_por = (select auth.uid()));
create policy "admin quita roles" on public.roles_usuario
  for delete to authenticated
  using (public.tiene_rol('admin'));

-- CÓDIGOS DE INVITACIÓN
-- Ver: un admin, todos; un entrenador, los que creó él.
create policy "ver codigos" on public.codigos_invitacion
  for select to authenticated
  using (public.tiene_rol('admin') or creado_por = (select auth.uid()));
-- Crear: un admin, de cualquier tipo; un entrenador, solo de atleta y para un grupo suyo.
create policy "crear codigos" on public.codigos_invitacion
  for insert to authenticated
  with check (
    creado_por = (select auth.uid())
    and usos = 0
    and (public.tiene_rol('admin')
         or (rol = 'atleta' and public.es_entrenador_del_grupo(nombre_grupo)))
  );
-- Modificar (p. ej. desactivar): los mismos que pueden crearlo.
create policy "modificar codigos" on public.codigos_invitacion
  for update to authenticated
  using (public.tiene_rol('admin') or creado_por = (select auth.uid()))
  with check (public.tiene_rol('admin')
              or (rol = 'atleta' and public.es_entrenador_del_grupo(nombre_grupo)));
-- Solo se pueden cambiar estas columnas: nadie puede "reiniciar" los usos.
revoke update on public.codigos_invitacion from authenticated;
grant update (activo, caduca_en, usos_maximos) on public.codigos_invitacion to authenticated;

-- SOLICITUDES DE ALTA
-- Ver: la tuya; un admin, todas; un entrenador, las de atletas de sus grupos.
-- Aprobar o rechazar: con las funciones aprobar_solicitud / rechazar_solicitud.
create policy "ver solicitudes" on public.solicitudes_alta
  for select to authenticated
  using (
    id_usuario = (select auth.uid())
    or public.tiene_rol('admin')
    or (rol_solicitado = 'atleta' and public.es_entrenador_del_grupo(nombre_grupo))
  );

-- CONSENTIMIENTOS
-- Ver: los tuyos; un admin, todos. Añadir: solo para ti (p. ej. retirar el
-- permiso de imagen). Nadie puede modificar ni borrar el historial.
create policy "ver consentimientos" on public.consentimientos
  for select to authenticated
  using (id_usuario = (select auth.uid()) or public.tiene_rol('admin'));
create policy "registrar mi consentimiento" on public.consentimientos
  for insert to authenticated
  with check (id_usuario = (select auth.uid()));

-- CONSENTIMIENTO DEL TUTOR
-- Ver: el tuyo; un admin, todos. Se crea en el registro y lo confirmará
-- en el futuro la página del enlace del email (trabajo pendiente).
create policy "ver consentimiento tutor" on public.consentimientos_tutor
  for select to authenticated
  using (id_usuario = (select auth.uid()) or public.tiene_rol('admin'));
