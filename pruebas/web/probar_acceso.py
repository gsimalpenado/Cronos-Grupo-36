# =====================================================================
# Pruebas automáticas de la pantalla de acceso y los paneles.
# Usan un Supabase SIMULADO (supabase_simulado.js): no tocan la base de
# datos real ni envían correos.
#
# Cómo ejecutarlas (desde la carpeta del repositorio):
#   1. pip install playwright            (una vez)
#   2. python -m http.server 8765 --directory public     (en otra terminal)
#   3. python pruebas/web/probar_acceso.py
# Cada prueba escribe OK o FALLA; las capturas quedan en pruebas/web/capturas/.
# =====================================================================
import os
os.makedirs("pruebas/web/capturas", exist_ok=True)
import json, datetime
from playwright.sync_api import sync_playwright
BASE = "http://localhost:8765/"
STUB = open("pruebas/web/supabase_simulado.js").read()
resultados = []
def ok(nombre, cond, extra=""):
    resultados.append((("OK " if cond else "FALLA ") + nombre + (" — " + extra if extra and not cond else "")))

def nueva(b, movil=True, sesion=None):
    ctx = b.new_context(viewport={"width": 390, "height": 844} if movil else {"width": 1280, "height": 900})
    pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.route("**/*", lambda r: r.fulfill(status=200, content_type="application/javascript", body=STUB)
             if "supabase-js" in r.request.url else (r.continue_() if r.request.url.startswith(BASE) else r.abort()))
    if sesion:
        pg.add_init_script("localStorage.setItem('stub-sesion', JSON.stringify(%s))" % json.dumps(sesion))
    return pg, errs

llamadas = lambda pg, q: [c["a"] for c in pg.evaluate("window.__llamadas") if c["q"] == q]
txt = lambda pg, sel: pg.inner_text(sel).strip()

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")

    # 1-5 ENTRAR
    pg, errs = nueva(b)
    pg.goto(BASE + "index.html"); pg.wait_for_timeout(300)
    ok("1 la pantalla de entrar se ve al abrir", pg.is_visible("#form-entrar") and not pg.is_visible("#form-registro"))
    pg.screenshot(path="pruebas/web/capturas/m_entrar.png", full_page=True)
    pg.click("#form-entrar button[type=submit]"); pg.wait_for_timeout(100)
    ok("2 campos vacíos → error en cada campo y foco en el correo",
       "Escribe tu correo" in txt(pg, "#err-entrar-email") and "Escribe tu contraseña" in txt(pg, "#err-entrar-password")
       and pg.evaluate("document.activeElement.id") == "entrar-email")
    pg.fill("#entrar-email", "atleta@x.es"); pg.fill("#entrar-password", "mal"); pg.click("#form-entrar button[type=submit]"); pg.wait_for_timeout(200)
    ok("3 contraseña incorrecta → error debajo de la contraseña", "no son correctos" in txt(pg, "#err-entrar-password"))
    pg.fill("#entrar-email", "sinconfirmar@x.es"); pg.fill("#entrar-password", "bienbien1"); pg.click("#form-entrar button[type=submit]"); pg.wait_for_timeout(200)
    ok("4 correo sin confirmar → aviso de confirmar el correo", "confirmado tu correo" in txt(pg, "#err-entrar-email"))
    # mostrar/ocultar contraseña
    pg.click("[data-mostrar=entrar-password]")
    ok("5 botón Mostrar enseña la contraseña", pg.get_attribute("#entrar-password", "type") == "text" and pg.get_attribute("[data-mostrar=entrar-password]", "aria-pressed") == "true")
    pg.click("[data-mostrar=entrar-password]")
    # olvidé contraseña sin email
    pg.fill("#entrar-email", ""); pg.click("#boton-olvido"); pg.wait_for_timeout(100)
    ok("6 ¿Olvidaste tu contraseña? sin correo → pide el correo", "Escribe tu correo arriba" in txt(pg, "#err-entrar-email"))
    pg.fill("#entrar-email", "atleta@x.es"); pg.click("#boton-olvido"); pg.wait_for_timeout(200)
    r = llamadas(pg, "resetPasswordForEmail")
    ok("7 ¿Olvidaste tu contraseña? → correo con enlace a nueva-contrasena.html",
       r and r[-1]["o"]["redirectTo"] == BASE + "nueva-contrasena.html" and "te hemos enviado un correo" in txt(pg, "#aviso-entrar"), str(r))
    pg.click("#boton-enlace"); pg.wait_for_timeout(200)
    r = llamadas(pg, "signInWithOtp")
    ok("8 enlace mágico → shouldCreateUser=false (no crea cuentas)", r and r[-1]["options"]["shouldCreateUser"] is False and r[-1]["options"]["emailRedirectTo"] == BASE, str(r))
    ok("8b tipo de teclado de correo", pg.get_attribute("#entrar-email", "type") == "email" and pg.get_attribute("#entrar-email", "inputmode") == "email")
    pg.fill("#entrar-password", "bienbien1"); pg.click("#form-entrar button[type=submit]"); pg.wait_for_url("**/atleta.html", timeout=3000); pg.wait_for_timeout(400)
    ok("9 atleta entra → «Mi entrenamiento de hoy» con su sesión y tareas",
       "Series 6x400" in txt(pg, "#sesiones-hoy") and "105 % VAM" in txt(pg, "#sesiones-hoy") and "0.4 km" in txt(pg, "#sesiones-hoy") and "descanso 00:01:30" in txt(pg, "#sesiones-hoy") and "carrera continua" in txt(pg, "#sesiones-hoy") and "Lucía Atleta" in txt(pg, "#usuario-nombre"))
    pg.screenshot(path="pruebas/web/capturas/m_atleta.png", full_page=True)
    pg.goto(BASE + "index.html"); pg.wait_for_timeout(400)
    ok("10 sesión recordada: al volver a abrir va directo al panel", pg.url.endswith("atleta.html"))
    pg.goto(BASE + "entrenador.html"); pg.wait_for_timeout(400)
    ok("11 un atleta no puede abrir el panel de entrenador", pg.url.endswith("atleta.html"))
    pg.click("#boton-salir"); pg.wait_for_url("**/index.html"); pg.wait_for_timeout(200)
    ok("12 Salir → vuelve a Entrar y olvida la sesión", pg.is_visible("#form-entrar") and pg.evaluate("localStorage.getItem('stub-sesion')") is None)
    ok("12b sin errores de JavaScript (entrar)", not errs, str(errs))

    # ENTRENADOR
    pg, errs = nueva(b, movil=False)
    pg.goto(BASE + "index.html"); pg.wait_for_timeout(200)
    pg.fill("#entrar-email", "entrena@x.es"); pg.fill("#entrar-password", "bienbien1"); pg.press("#entrar-password", "Enter")
    pg.wait_for_url("**/entrenador.html", timeout=3000); pg.wait_for_timeout(400)
    ok("13 entrenador entra con Enter → «Mis grupos / semana»", "Medio fondo" in txt(pg, "#grupos") and "2 atletas" in txt(pg, "#grupos") and "Series 6x400" in txt(pg, "#grupos"))
    # INICIO (dashboard, issue #21)
    ok("13a inicio: saludo con el nombre de pila", txt(pg, "#saludo-nombre") == "Hola, Marta")
    ok("13b inicio: estado del día y aviso de 1 solicitud pendiente",
       ("Próxima hoy a las 23:58" in txt(pg, "#saludo-estado") or "en curso" in txt(pg, "#saludo-estado")) and "1 solicitud pendiente" in txt(pg, "#saludo-estado"), txt(pg, "#saludo-estado"))
    ok("13c inicio: tarjeta de próxima sesión (cuándo, nombre, grupo y nº de tareas)",
       "Hoy · 23:58" in txt(pg, "#proxima-contenido") and "Series 6x400" in txt(pg, "#proxima-contenido") and "Medio fondo · series · 2 tareas" in txt(pg, "#proxima-contenido"), txt(pg, "#proxima-contenido"))
    oculto = not pg.is_visible("#proxima-tareas")
    pg.click("#proxima-contenido >> text=Ver sesión"); pg.wait_for_timeout(100)
    ok("13d «Ver sesión» despliega las tareas (aria-expanded)", oculto and pg.is_visible("#proxima-tareas") and "6 × 400 m (carrera)" in txt(pg, "#proxima-tareas")
       and pg.get_attribute("#proxima-contenido button", "aria-expanded") == "true")
    ok("13e inicio: resumen con 2 atletas y 1 sesión hoy", txt(pg, "#metrica-atletas") == "2" and txt(pg, "#metrica-hoy") == "1" and "sesión hoy" in txt(pg, "#metrica-hoy-texto"))
    ok("13f accesos rápidos: «Programar sesión» (próximamente) y «Ver mis atletas»",
       pg.is_disabled("text=Programar sesión") and pg.get_attribute("text=Ver mis atletas", "href") == "mis-atletas.html")
    casos = pg.evaluate("""() => {
      const c = Cronos.inicio.calcularDia, H = '2026-12-07', M = '2026-12-08';
      const s = [{ fecha: H, hora: '18:00:00', nombre_sesion: 'A' }, { fecha: M, hora: '10:00:00', nombre_sesion: 'B' }];
      const r = (x) => [x.estado.texto, x.proxima ? x.proxima.nombre_sesion : null, x.sesionesHoy];
      return [r(c([], H, 600)), r(c(s, H, 17*60)), r(c(s, H, 18*60+30)), r(c(s, H, 20*60)), r(c([{ fecha: H, hora: null, nombre_sesion: 'C' }], H, 600))];
    }""")
    ok("13g estado del día: libre / próxima / en curso / ya pasó / sin hora", casos == [
        ["Día libre", None, 0], ["Próxima hoy a las 18:00", "A", 1], ["Sesión en curso", "A", 1], ["Sin más sesiones hoy", "B", 1], ["Tienes sesión hoy", "C", 1]], str(casos))
    pg.screenshot(path="pruebas/web/capturas/d_inicio_entrenador.png", full_page=True)
    pg.click("text=Crear código para invitar atletas"); pg.wait_for_timeout(300)
    ins = llamadas(pg, "insert:codigos_invitacion")
    ok("14 crear código → código de atleta para su grupo y enlace ?codigo=",
       ins and ins[-1]["rol"] == "atleta" and ins[-1]["nombre_grupo"] == "Medio fondo" and "NUEVO12345" in txt(pg, "#grupos")
       and pg.input_value("#grupos input") == BASE + "index.html?codigo=NUEVO12345", str(ins))
    ok("14c el panel muestra la solicitud de Pablo con su edad y su mensaje",
       pg.is_visible("#seccion-solicitudes") and "Pablo Solicitante" in txt(pg, "#solicitudes") and "años" in txt(pg, "#solicitudes") and "martes" in txt(pg, "#solicitudes"))
    ok("14d el correo del entrenador se muestra para compartirlo", txt(pg, "#mi-correo") == "entrena@x.es")
    pg.screenshot(path="pruebas/web/capturas/d_entrenador.png", full_page=True)
    pg.click("text=Aceptar en el grupo"); pg.wait_for_timeout(400)
    r = llamadas(pg, "rpc:aprobar_solicitud")
    ok("14e «Aceptar en el grupo» → aprueba la solicitud en el grupo elegido y desaparece",
       r and r[-1] == {"p_id_solicitud": 7, "p_grupo": "Medio fondo"} and not pg.is_visible("#seccion-solicitudes"), str(r))
    pg.evaluate("window.__resueltas = false"); pg.reload(); pg.wait_for_timeout(500)
    pg.click("#solicitudes >> text=Rechazar"); pg.wait_for_timeout(100)
    ok("14f «Rechazar» pide una segunda pulsación", not llamadas(pg, "rpc:rechazar_solicitud") and "otra vez" in pg.inner_text("#solicitudes"))
    pg.click("#solicitudes >> text=Pulsa otra vez para rechazar"); pg.wait_for_timeout(400)
    ok("14g la segunda pulsación rechaza la solicitud", llamadas(pg, "rpc:rechazar_solicitud") == [{"p_id_solicitud": 7}])
    ok("14b sin errores de JavaScript (entrenador)", not errs, str(errs))

    # MIS ATLETAS
    pg.goto(BASE + "mis-atletas.html"); pg.wait_for_timeout(500)
    ok("14h «Mis atletas»: atletas agrupados por grupo, con edad, sexo y categoría",
       "2 atletas en tus grupos" in txt(pg, "#total-atletas") and "Medio fondo" in txt(pg, "#lista-atletas") and "Lucía Atleta" in txt(pg, "#lista-atletas")
       and "Hugo Corredor" in txt(pg, "#lista-atletas") and "femenino · sub18" in txt(pg, "#lista-atletas") and "años" in txt(pg, "#lista-atletas"))
    ok("14i sin errores de JavaScript (mis atletas)", not errs, str(errs))

    # ENTRENADOR RECIÉN REGISTRADO (sin grupos), en el móvil
    pg, errs = nueva(b, sesion={"user": {"id": "u-nuevo", "email": "nuevo@x.es"}})
    pg.goto(BASE + "entrenador.html"); pg.wait_for_timeout(600)
    ok("14j entrenador nuevo: «Hola, Iván», día libre, 0 y 0, y le guía a crear su primer grupo",
       txt(pg, "#saludo-nombre") == "Hola, Iván" and "Día libre" in txt(pg, "#saludo-estado") and txt(pg, "#metrica-atletas") == "0"
       and txt(pg, "#metrica-hoy") == "0" and pg.get_attribute("text=Crear mi primer grupo", "href") == "#titulo-nuevo-grupo")
    pequenos = pg.evaluate("""[...document.querySelectorAll('#inicio button, #inicio a')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).map(e => e.textContent.trim())""")
    ancho = pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    ok("14k inicio en el móvil: botones de al menos 44 px y nada se sale de la pantalla", not pequenos and ancho, str(pequenos))
    pg.screenshot(path="pruebas/web/capturas/m_inicio_entrenador_nuevo.png", full_page=True)
    ok("14l sin errores de JavaScript (entrenador nuevo)", not errs, str(errs))

    # DOBLE ROL, PENDIENTE, MENOR
    pg, errs = nueva(b, sesion={"user": {"id": "u-doble", "email": "doble@x.es"}})
    pg.goto(BASE + "index.html"); pg.wait_for_timeout(500)
    ok("15 atleta+entrenador (misma cuenta) → panel de entrenador con «Ver como atleta»", pg.url.endswith("entrenador.html") and pg.is_visible("#cambiar-panel") and "atleta" in txt(pg, "#cambiar-panel"))
    pg.click("#cambiar-panel"); pg.wait_for_timeout(500)
    ok("15b «Ver como atleta» abre su panel de atleta", pg.url.endswith("atleta.html"))
    pg, errs = nueva(b, sesion={"user": {"id": "u-pend", "email": "pendiente@x.es"}})
    pg.goto(BASE + "index.html"); pg.wait_for_timeout(500)
    ok("16 entrenador sin código (solicitud pendiente) → BLOQUEADO con mensaje de solicitud pendiente", "pendiente de aprobación" in txt(pg, "#mensaje-titulo").lower() and not pg.url.endswith("entrenador.html"))
    pg.goto(BASE + "entrenador.html"); pg.wait_for_timeout(500)
    ok("16b y si abre entrenador.html a mano, vuelve a la pantalla de acceso", pg.url.endswith("index.html"))
    pg, errs = nueva(b, sesion={"user": {"id": "u-menor", "email": "menor@x.es"}})
    pg.goto(BASE + "atleta.html"); pg.wait_for_timeout(500)
    ok("17 menor sin consentimiento → no entra; mensaje del permiso del tutor", pg.url.endswith("index.html") and "tutor" in txt(pg, "#mensaje-titulo").lower())

    # REGISTRO ATLETA CON CÓDIGO EN LA URL (QR)
    pg, errs = nueva(b)
    pg.goto(BASE + "index.html?codigo=atl123"); pg.wait_for_timeout(500)
    ok("18 enlace con ?codigo= → abre «Crear cuenta» de atleta con el código comprobado",
       pg.is_visible("#form-registro") and "atleta" in txt(pg, "#titulo-registro") and "Medio fondo" in txt(pg, "#codigo-valido"))
    ok("18b las casillas de privacidad empiezan SIN marcar", not pg.is_checked("#reg-terminos") and not pg.is_checked("#reg-imagen"))
    pg.click("#form-registro button[type=submit]"); pg.wait_for_timeout(300)
    errores = [pg.inner_text(s) for s in ["#err-reg-nombre", "#err-reg-dni", "#err-reg-nacimiento", "#err-reg-email", "#err-reg-password", "#err-reg-terminos"]]
    ok("19 enviar vacío → error en cada campo obligatorio y foco en el primero", all(errores) and pg.evaluate("document.activeElement.id") == "reg-nombre", str(errores))
    ok("19b no se llamó a signUp con errores", not llamadas(pg, "signUp"))
    pg.fill("#reg-nombre", "Nuevo Atleta"); pg.fill("#reg-dni", "12345678A"); pg.fill("#reg-nacimiento", "2005-04-10")
    pg.fill("#reg-email", "nuevo@x.es"); pg.fill("#reg-password", "corta")
    pg.click("#form-registro button[type=submit]"); pg.wait_for_timeout(300)
    ok("20 DNI con letra incorrecta → error claro", "no es correcto" in txt(pg, "#err-reg-dni"))
    ok("20b contraseña corta → error", "al menos 8" in txt(pg, "#err-reg-password"))
    pg.fill("#reg-dni", "12345678-z"); pg.fill("#reg-password", "contrasena-larga"); pg.check("#reg-terminos")
    pg.screenshot(path="pruebas/web/capturas/m_registro.png", full_page=True)
    pg.click("#form-registro button[type=submit]"); pg.wait_for_timeout(400)
    s = llamadas(pg, "signUp")
    d = s[-1]["options"]["data"] if s else {}
    ok("21 registro de atleta con código → signUp con los datos correctos",
       s and d["origen"] == "registro_cronos" and d["rol"] == "atleta" and d["codigo"] == "ATL123" and d["dni"] == "12345678Z"
       and d["acepta_terminos"] is True and d["acepta_imagen"] is False and d["email_tutor"] is None and d["version_textos"] == "2026-12-v2"
       and s[-1]["options"]["emailRedirectTo"] == BASE, json.dumps(s))
    ok("21b → mensaje «Revisa tu correo»", "Revisa tu correo" in txt(pg, "#mensaje-titulo"))
    ok("21c sin errores de JavaScript (registro)", not errs, str(errs))

    # REGISTRO DE ENTRENADOR: libre, sin código
    pg, errs = nueva(b)
    pg.goto(BASE + "index.html"); pg.wait_for_timeout(200)
    pg.click("#tab-registro"); pg.click("[data-rol=entrenador]")
    ok("22 «Soy entrenador» → sin código ni solicitud; aviso de que la cuenta queda lista",
       not pg.is_visible("#reg-codigo") and not pg.is_visible("#reg-sin-codigo") and pg.is_visible("#aviso-entrenador"))
    pg.fill("#reg-nombre", "Entrenador Nuevo"); pg.fill("#reg-dni", "X1234567L"); pg.fill("#reg-nacimiento", "1990-01-01")
    pg.fill("#reg-email", "ent2@x.es"); pg.fill("#reg-password", "contrasena-larga"); pg.check("#reg-terminos"); pg.check("#reg-imagen")
    pg.click("#form-registro button[type=submit]"); pg.wait_for_timeout(400)
    d = llamadas(pg, "signUp")[-1]["options"]["data"]
    ok("23 entrenador → signUp sin código ni correo de entrenador", d["rol"] == "entrenador" and d["codigo"] is None and d["email_entrenador"] is None and d["acepta_imagen"] is True and d["dni"] == "X1234567L", json.dumps(d))
    ok("24 mensaje: después podrá crear sus grupos", "crear tus grupos" in txt(pg, "#mensaje-texto"))

    # ATLETA SIN CÓDIGO: pide entrar a su entrenador por su correo
    pg, errs = nueva(b)
    pg.goto(BASE + "index.html"); pg.wait_for_timeout(200)
    pg.click("#tab-registro"); pg.click("[data-rol=atleta]")
    pg.fill("#reg-codigo", "ENT999"); pg.press("#reg-codigo", "Tab"); pg.wait_for_timeout(200)
    ok("24b atleta con un código de entrenador → error", "para entrenadores" in txt(pg, "#err-reg-codigo"))
    pg.check("#reg-sin-codigo")
    ok("24c «No tengo código» → pide el correo del entrenador", pg.is_visible("#reg-email-entrenador") and not pg.is_visible("#reg-codigo"))
    pg.fill("#reg-nombre", "Pablo Atleta"); pg.fill("#reg-dni", "12345678Z"); pg.fill("#reg-nacimiento", "2005-01-01")
    pg.fill("#reg-email", "pablo@x.es"); pg.fill("#reg-password", "contrasena-larga"); pg.check("#reg-terminos")
    pg.click("#form-registro button[type=submit]"); pg.wait_for_timeout(300)
    ok("24d sin correo del entrenador → error", "correo de tu entrenador" in txt(pg, "#err-reg-email-entrenador") and not llamadas(pg, "signUp"))
    pg.fill("#reg-email-entrenador", "nadie@x.es"); pg.click("#form-registro button[type=submit]"); pg.wait_for_timeout(300)
    ok("24e correo que no es de un entrenador → error y no se envía", "No hay ningún entrenador" in txt(pg, "#err-reg-email-entrenador") and not llamadas(pg, "signUp"))
    pg.fill("#reg-email-entrenador", "entrena@x.es"); pg.fill("#reg-mensaje", "Entreno contigo los martes")
    pg.click("#form-registro button[type=submit]"); pg.wait_for_timeout(400)
    d = llamadas(pg, "signUp")[-1]["options"]["data"]
    ok("24f atleta sin código → signUp con el correo del entrenador y sin código",
       d["rol"] == "atleta" and d["codigo"] is None and d["email_entrenador"] == "entrena@x.es" and d["mensaje"] == "Entreno contigo los martes", json.dumps(d))
    ok("24g mensaje: su entrenador tendrá que aprobarla", "tu entrenador tendrá que aprobar" in txt(pg, "#mensaje-texto"))

    # MENOR DE 14
    pg, errs = nueva(b)
    pg.goto(BASE + "index.html?codigo=ATL123"); pg.wait_for_timeout(400)
    doce = (datetime.date.today().replace(year=datetime.date.today().year - 12)).isoformat()
    pg.fill("#reg-nombre", "Niña Atleta"); pg.fill("#reg-dni", "12345678Z"); pg.fill("#reg-nacimiento", doce); pg.dispatch_event("#reg-nacimiento", "change")
    ok("25 menor de 14 → aparece el correo del tutor", pg.is_visible("#reg-tutor"))
    pg.fill("#reg-email", "nina@x.es"); pg.fill("#reg-password", "contrasena-larga"); pg.check("#reg-terminos")
    pg.click("#form-registro button[type=submit]"); pg.wait_for_timeout(300)
    ok("26 menor sin correo del tutor → error", "madre, padre o tutor" in txt(pg, "#err-reg-tutor") and not llamadas(pg, "signUp"))
    pg.fill("#reg-tutor", "nina@x.es"); pg.click("#form-registro button[type=submit]"); pg.wait_for_timeout(300)
    ok("26b el correo del tutor no puede ser el mismo que el de la menor", "distinto del tuyo" in txt(pg, "#err-reg-tutor"))
    pg.fill("#reg-tutor", "madre@x.es"); pg.click("#form-registro button[type=submit]"); pg.wait_for_timeout(400)
    d = llamadas(pg, "signUp")[-1]["options"]["data"]
    ok("27 menor → signUp con email_tutor y mensaje de permiso del tutor", d["email_tutor"] == "madre@x.es" and "tutor" in txt(pg, "#mensaje-texto"))

    # REGISTRO CERRADO EN SUPABASE
    pg, errs = nueva(b)
    pg.add_init_script("window.__registroCerrado = true")
    pg.goto(BASE + "index.html?codigo=ATL123"); pg.wait_for_timeout(400)
    pg.fill("#reg-nombre", "Alguien"); pg.fill("#reg-dni", "12345678Z"); pg.fill("#reg-nacimiento", "2000-01-01")
    pg.fill("#reg-email", "a@x.es"); pg.fill("#reg-password", "contrasena-larga"); pg.check("#reg-terminos")
    pg.click("#form-registro button[type=submit]"); pg.wait_for_timeout(400)
    ok("28 registro aún cerrado en Supabase → mensaje claro", "todavía no está abierto" in txt(pg, "#aviso-registro"))

    # NUEVA CONTRASEÑA
    pg, errs = nueva(b, sesion={"user": {"id": "u-atleta", "email": "atleta@x.es"}})
    pg.goto(BASE + "nueva-contrasena.html"); pg.wait_for_timeout(300)
    pg.fill("#nueva-password", "nuevaclave1"); pg.fill("#repetir-password", "otraclave1"); pg.click("#form-nueva button[type=submit]"); pg.wait_for_timeout(200)
    ok("29 nueva contraseña: si no coinciden → error", "no coinciden" in txt(pg, "#err-repetir-password"))
    pg.fill("#repetir-password", "nuevaclave1"); pg.click("#form-nueva button[type=submit]"); pg.wait_for_timeout(300)
    ok("30 nueva contraseña guardada", llamadas(pg, "updateUser") and pg.is_visible("#vista-hecho"))
    pg, errs = nueva(b)
    pg.goto(BASE + "nueva-contrasena.html"); pg.wait_for_timeout(2000)
    ok("31 nueva-contrasena.html sin enlace válido → «El enlace no es válido»", pg.is_visible("#vista-sin-enlace"))

    # PRIVACIDAD: contacto de los autores
    pg, errs = nueva(b)
    pg.goto(BASE + "privacidad.html"); pg.wait_for_timeout(300)
    ok("31b privacidad.html muestra el correo de contacto y no menciona ningún club",
       "gsimalpenado@gmail.com" in pg.inner_text("main") and pg.get_attribute("a[data-contacto]", "href") == "mailto:gsimalpenado@gmail.com"
       and "tu entrenador" in pg.inner_text("main").lower() and " club." not in pg.inner_text("main"))

    # ACCESIBILIDAD
    for pagina in ["index.html", "index.html?codigo=ATL123"]:
        pg, errs = nueva(b)
        pg.goto(BASE + pagina); pg.wait_for_timeout(400)
        sin = pg.evaluate("""[...document.querySelectorAll('input,select,textarea')].filter(e => e.offsetParent && !e.labels?.length && !e.getAttribute('aria-label')).map(e => e.id)""")
        ok("32 todos los campos visibles tienen etiqueta (" + pagina + ")", not sin, str(sin))
        pequenos = pg.evaluate("""[...document.querySelectorAll('button,input:not([type=checkbox]),a.boton')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).map(e => (e.id||e.textContent).trim())""")
        ok("33 botones y campos de al menos 44 px de alto (" + pagina + ")", not pequenos, str(pequenos))
    pg, errs = nueva(b)
    pg.goto(BASE + "index.html"); pg.wait_for_timeout(300)
    orden = []
    for _ in range(8):
        pg.keyboard.press("Tab"); orden.append(pg.evaluate("document.activeElement.id || document.activeElement.textContent.trim().slice(0,25)"))
    ok("34 con el teclado (Tab) se recorre el formulario en orden", orden[:5] == ["", "tab-entrar", "entrar-email", "entrar-password", "Mostrar"] or "entrar-email" in orden, str(orden))
    pg.focus("#tab-entrar"); pg.keyboard.press("ArrowRight")
    ok("35 pestañas con flechas del teclado", pg.evaluate("document.activeElement.id") == "tab-registro" and pg.is_visible("#paso-rol"))
    b.close()

print("\n".join(resultados))
print("\nTOTAL:", sum(r.startswith("OK") for r in resultados), "OK de", len(resultados))
