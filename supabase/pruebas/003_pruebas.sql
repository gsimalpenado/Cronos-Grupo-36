-- =====================================================================
-- Pruebas de 003_cuentas_y_roles.sql
--
-- Actualizadas con la 005: el entrenador ya se registra sin código y la
-- solicitud sin código es de un atleta, dirigida a su entrenador.
--
-- Cómo repetirlas en Supabase (no deja nada guardado):
--   SQL Editor → pegar este archivo entero → Run.
--   Todo va dentro de begin … rollback: al final se deshace todo.
--   Cada prueba que pasa escribe "OK …" en los mensajes (NOTICE).
--   Si una falla, se para con un error que dice cuál.
--
-- "Actuar como" un usuario = set role authenticated + decirle a
-- Supabase quién es (request.jwt.claims), igual que hace la página.
-- =====================================================================
begin;

-- ---------- Preparación (como administrador de la base de datos) ----------
-- Desde la 006 un grupo necesita entrenador: se crea antes su ficha
insert into entrenadores (dni_entrenador, nombre_apellidos) values ('11111111H', 'Entrenadora Prueba');
insert into grupos_entrenamiento (nombre_grupo, dni_entrenador) values ('PRUEBA Medio fondo', '11111111H');
insert into codigos_invitacion (codigo, rol, usos_maximos)
  values ('PRUEBAENTR', 'entrenador', 5);
insert into codigos_invitacion (codigo, rol, nombre_grupo, usos_maximos)
  values ('PRUEBAATL1', 'atleta', 'PRUEBA Medio fondo', 2);
insert into codigos_invitacion (codigo, rol, nombre_grupo)
  values ('PRUEBAATL2', 'atleta', 'PRUEBA Medio fondo');
insert into codigos_invitacion (codigo, rol, nombre_grupo, caduca_en)
  values ('PRUEBACADU', 'atleta', 'PRUEBA Medio fondo', now() - interval '1 day');

-- Simula signUp(): Supabase inserta en auth.users con los datos de options.data
create temporary table usuarios_prueba (alias text primary key, id uuid);

insert into usuarios_prueba values
  ('entrenador', gen_random_uuid()), ('atleta', gen_random_uuid()),
  ('sin_codigo', gen_random_uuid()), ('menor', gen_random_uuid()),
  ('panel', gen_random_uuid());

-- 1. Entrenador con código de entrenador
insert into auth.users (id, email, raw_user_meta_data)
select id, 'entrenador@prueba.cronos', jsonb_build_object(
  'origen', 'registro_cronos', 'rol', 'entrenador', 'codigo', 'pruebaentr',
  'dni', '11111111H', 'nombre_apellidos', 'Entrenadora Prueba',
  'fecha_nacimiento', '1985-05-05', 'acepta_terminos', true, 'acepta_imagen', false,
  'version_textos', 'v1')
from usuarios_prueba where alias = 'entrenador';

do $$ begin
  assert exists (select 1 from roles_usuario r join usuarios_prueba u on u.id = r.id_usuario
                 where u.alias = 'entrenador' and r.rol = 'entrenador'), 'entrenador sin rol';
  assert exists (select 1 from entrenadores where dni_entrenador = '11111111H'), 'sin ficha de entrenador';
  raise notice 'OK 1: entrenador con código → rol entrenador y ficha creada';
end $$;


-- 2. Atleta con código (en minúsculas y con guion en el DNI: se normalizan)
insert into auth.users (id, email, raw_user_meta_data)
select id, 'atleta@prueba.cronos', jsonb_build_object(
  'origen', 'registro_cronos', 'rol', 'atleta', 'codigo', 'pruebaatl1',
  'dni', '22222222-j', 'nombre_apellidos', 'Atleta Prueba',
  'fecha_nacimiento', '2005-01-01', 'acepta_terminos', true, 'acepta_imagen', true,
  'version_textos', 'v1')
from usuarios_prueba where alias = 'atleta';

do $$ begin
  assert (select nombre_grupo from atletas where dni_atleta = '22222222J') = 'PRUEBA Medio fondo',
    'el atleta no está en su grupo';
  assert (select usos from codigos_invitacion where codigo = 'PRUEBAATL1') = 1, 'no se gastó el uso';
  assert (select count(*) from consentimientos c join usuarios_prueba u on u.id = c.id_usuario
          where u.alias = 'atleta') = 2, 'faltan consentimientos';
  raise notice 'OK 2: atleta con código → rol atleta, ficha en su grupo, 1 uso gastado, consentimientos guardados';
end $$;

-- 3. Atleta SIN código → cuenta creada pero sin rol, con solicitud a su entrenadora
insert into auth.users (id, email, raw_user_meta_data)
select id, 'sincodigo@prueba.cronos', jsonb_build_object(
  'origen', 'registro_cronos', 'rol', 'atleta', 'email_entrenador', 'entrenador@prueba.cronos',
  'dni', '33333333P', 'nombre_apellidos', 'Sin Codigo',
  'fecha_nacimiento', '1990-01-01', 'acepta_terminos', true, 'version_textos', 'v1')
from usuarios_prueba where alias = 'sin_codigo';

do $$ begin
  assert not exists (select 1 from roles_usuario r join usuarios_prueba u on u.id = r.id_usuario
                     where u.alias = 'sin_codigo'), 'se le dio un rol sin código';
  assert exists (select 1 from solicitudes_alta s join usuarios_prueba u on u.id = s.id_usuario
                 where u.alias = 'sin_codigo' and s.estado = 'pendiente'), 'no hay solicitud';
  raise notice 'OK 3: atleta sin código → sin rol, solicitud pendiente a su entrenadora';
end $$;

-- 4. Menor de 14 años con código → pendiente de consentimiento del tutor
insert into auth.users (id, email, raw_user_meta_data)
select id, 'menor@prueba.cronos', jsonb_build_object(
  'origen', 'registro_cronos', 'rol', 'atleta', 'codigo', 'PRUEBAATL1',
  'dni', '44444444A', 'nombre_apellidos', 'Menor Prueba',
  'fecha_nacimiento', (current_date - interval '12 years')::date,
  'email_tutor', 'Madre@Prueba.Cronos', 'acepta_terminos', true, 'version_textos', 'v1')
from usuarios_prueba where alias = 'menor';

do $$ begin
  assert (select estado from perfiles where dni = '44444444A') = 'pendiente_consentimiento', 'el menor quedó activo';
  assert (select email_tutor from consentimientos_tutor t join perfiles p on p.id = t.id_usuario
          where p.dni = '44444444A') = 'madre@prueba.cronos', 'no se guardó el tutor';
  raise notice 'OK 4: menor de 14 → pendiente_consentimiento y email del tutor guardado';
end $$;

-- 5. Registros que deben FALLAR (la cuenta no llega a crearse)
do $$
declare
  casos text[][] := array[
    array['menor sin tutor',   '{"origen":"registro_cronos","rol":"atleta","codigo":"PRUEBAENTR","dni":"55555555K","nombre_apellidos":"Menor Solo","fecha_nacimiento":"2016-01-01","acepta_terminos":true}', 'CRONOS_FALTA_EMAIL_TUTOR'],
    array['sin términos',      '{"origen":"registro_cronos","rol":"atleta","dni":"55555555K","nombre_apellidos":"Sin Terminos","fecha_nacimiento":"2000-01-01","acepta_terminos":false}', 'CRONOS_FALTAN_TERMINOS'],
    array['código inventado',  '{"origen":"registro_cronos","rol":"entrenador","codigo":"INVENTADO","dni":"55555555K","nombre_apellidos":"Tramposo","fecha_nacimiento":"2000-01-01","acepta_terminos":true}', 'CRONOS_CODIGO_NO_VALIDO'],
    array['código caducado',   '{"origen":"registro_cronos","rol":"atleta","codigo":"PRUEBACADU","dni":"55555555K","nombre_apellidos":"Tarde","fecha_nacimiento":"2000-01-01","acepta_terminos":true}', 'CRONOS_CODIGO_NO_VALIDO'],
    array['código agotado',    '{"origen":"registro_cronos","rol":"atleta","codigo":"PRUEBAATL1","dni":"55555555K","nombre_apellidos":"Tercero","fecha_nacimiento":"2000-01-01","acepta_terminos":true}', 'CRONOS_CODIGO_NO_VALIDO'],
    array['código de atleta para entrenador', '{"origen":"registro_cronos","rol":"entrenador","codigo":"PRUEBAATL2","dni":"55555555K","nombre_apellidos":"Listo","fecha_nacimiento":"2000-01-01","acepta_terminos":true}', 'CRONOS_CODIGO_DE_OTRO_ROL'],
    array['DNI mal escrito',   '{"origen":"registro_cronos","rol":"atleta","dni":"1234","nombre_apellidos":"Dni Malo","fecha_nacimiento":"2000-01-01","acepta_terminos":true}', 'CRONOS_DNI_NO_VALIDO'],
    array['DNI repetido',      '{"origen":"registro_cronos","rol":"entrenador","dni":"22222222J","nombre_apellidos":"Copia","fecha_nacimiento":"2000-01-01","acepta_terminos":true}', 'perfiles_dni_key']
  ];
  i int;
begin
  for i in 1 .. array_length(casos, 1) loop
    begin
      insert into auth.users (id, email, raw_user_meta_data)
      values (gen_random_uuid(), 'falla' || i || '@prueba.cronos', casos[i][2]::jsonb);
      raise exception 'NO FALLÓ: %', casos[i][1];
    exception when others then
      if sqlerrm not like '%' || casos[i][3] || '%' then
        raise exception 'Falló por otro motivo (%): %', casos[i][1], sqlerrm;
      end if;
      raise notice 'OK 5.%: % → rechazado (%)', i, casos[i][1], casos[i][3];
    end;
  end loop;
end $$;

-- 6. Cuenta creada desde el panel de Supabase (sin "origen") → sin perfil ni rol
insert into auth.users (id, email, raw_user_meta_data)
select id, 'panel@prueba.cronos', '{}'::jsonb from usuarios_prueba where alias = 'panel';
do $$ begin
  assert not exists (select 1 from perfiles p join usuarios_prueba u on u.id = p.id where u.alias = 'panel');
  raise notice 'OK 6: cuenta creada por otra vía → sin perfil ni rol (sin acceso)';
end $$;

grant select on usuarios_prueba to authenticated, anon;


-- ---------- Seguridad: actuar como cada usuario ----------

-- 7. Como el ATLETA
select set_config('request.jwt.claims',
  json_build_object('sub', (select id from usuarios_prueba where alias = 'atleta'), 'role', 'authenticated')::text, true);
set local role authenticated;

do $$ begin
  assert (select count(*) from perfiles) = 1, 'el atleta ve perfiles ajenos';
  assert (select count(*) from codigos_invitacion) = 0, 'el atleta ve códigos';
  assert (select count(*) from solicitudes_alta) = 0, 'el atleta ve solicitudes';
  assert (select count(*) from consentimientos) = 2, 'el atleta no ve sus consentimientos';
  begin
    insert into roles_usuario (id_usuario, rol) values ((select auth.uid()), 'admin');
    raise exception 'el atleta se dio admin';
  exception when insufficient_privilege then null; end;
  begin
    update perfiles set estado = 'activo';
    raise exception 'el atleta cambió su estado';
  exception when insufficient_privilege then null; end;
  update perfiles set nombre_apellidos = 'Atleta Renombrada';
  assert (select nombre_apellidos from perfiles) = 'Atleta Renombrada';
  begin
    insert into codigos_invitacion (rol, creado_por) values ('entrenador', (select auth.uid()));
    raise exception 'el atleta creó un código';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 7: el ATLETA solo ve lo suyo, no puede darse roles, ni cambiar su estado, ni crear códigos';
end $$;
reset role;

-- 8. Como la ENTRENADORA del grupo
select set_config('request.jwt.claims',
  json_build_object('sub', (select id from usuarios_prueba where alias = 'entrenador'), 'role', 'authenticated')::text, true);
set local role authenticated;

do $$
declare v_codigo text; v_sol bigint;
begin
  assert (select count(*) from perfiles) = 4, 'la entrenadora debería ver 4 perfiles (ella, su atleta, la menor y quien le pide entrar)';
  insert into codigos_invitacion (rol, nombre_grupo, creado_por)
    values ('atleta', 'PRUEBA Medio fondo', (select auth.uid())) returning codigo into v_codigo;
  assert length(v_codigo) = 10, 'código mal generado';
  begin
    insert into codigos_invitacion (rol, creado_por) values ('entrenador', (select auth.uid()));
    raise exception 'la entrenadora creó un código de entrenador';
  exception when insufficient_privilege then null; end;
  begin
    update codigos_invitacion set usos = 0;
    raise exception 'la entrenadora reinició los usos';
  exception when insufficient_privilege then null; end;
  select id_solicitud into v_sol from solicitudes_alta;  -- la del atleta sin código va dirigida a ella
  assert v_sol is not null, 'la entrenadora no ve la solicitud dirigida a ella';
  raise notice 'OK 8: la ENTRENADORA ve a sus atletas y sus solicitudes, crea códigos de atleta para su grupo y nada más';
end $$;
reset role;

-- 9. Un ADMIN aprueba al atleta sin código (también podría su entrenadora)
insert into roles_usuario (id_usuario, rol)
  select id, 'admin' from usuarios_prueba where alias = 'entrenador';
select set_config('request.jwt.claims',
  json_build_object('sub', (select id from usuarios_prueba where alias = 'entrenador'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  perform aprobar_solicitud((select id_solicitud from solicitudes_alta where estado = 'pendiente'), 'PRUEBA Medio fondo');
  assert exists (select 1 from roles_usuario r join perfiles p on p.id = r.id_usuario
                 where p.dni = '33333333P' and r.rol = 'atleta'), 'no se aprobó';
  raise notice 'OK 9: un ADMIN aprueba la solicitud → el atleta ya tiene rol y grupo';
end $$;

-- 10. El admin crea un código de entrenador y la ATLETA lo canjea: misma cuenta, dos roles
insert into codigos_invitacion (codigo, rol, creado_por) values ('DOBLEROL01', 'entrenador', (select auth.uid()));
reset role;
select set_config('request.jwt.claims',
  json_build_object('sub', (select id from usuarios_prueba where alias = 'atleta'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  perform canjear_codigo('doblerol01');
  assert (select count(*) from roles_usuario) = 2, 'la atleta no tiene los dos roles';
  raise notice 'OK 10: una misma cuenta con dos roles (atleta y entrenador)';
end $$;
reset role;

-- 11. La MENOR no tiene acceso hasta que el tutor confirme
select set_config('request.jwt.claims',
  json_build_object('sub', (select id from usuarios_prueba where alias = 'menor'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  assert not tiene_rol('atleta'), 'la menor tiene acceso sin consentimiento';
  raise notice 'OK 11: la MENOR está pendiente: su rol no cuenta hasta que el tutor confirme';
end $$;
reset role;

-- 12. Sin sesión (anon): comprueba códigos, pero no ve ninguna tabla
set local role anon;
do $$ begin
  assert comprobar_codigo('pruebaentr') ->> 'rol' = 'entrenador', 'no comprueba códigos';
  assert comprobar_codigo('PRUEBACADU') is null, 'acepta un código caducado';
  assert (select count(*) from perfiles) = 0, 'anon ve perfiles';
  assert (select count(*) from codigos_invitacion) = 0, 'anon ve códigos';
  begin
    perform aplicar_codigo(gen_random_uuid(), 'PRUEBAENTR', 'entrenador');
    raise exception 'anon llamó a una función interna';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 12: SIN SESIÓN solo se puede comprobar un código; ni tablas ni funciones internas';
end $$;
reset role;

rollback;
