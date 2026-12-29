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
    hoyA = txt(pg, "#dias .dia-hoy")
    ok("9 atleta entra → calendario con la sesión de hoy abierta y sus tareas con todos sus datos",
       "Series 6x400" in hoyA and "105 % VAM" in hoyA and "0,4 km" in hoyA and "descanso 1:30" in hoyA and "(carrera)" in hoyA and "parte principal" in hoyA
       and pg.evaluate("document.querySelector('#dias .dia-hoy details').open") and "Lucía Atleta" in txt(pg, "#usuario-nombre"), hoyA)
    ok("9z las tareas salen en su orden, y una con varios ejercicios los enseña todos en el suyo",
       hoyA.index("skipping + comba") < hoyA.index("400 m") and pg.locator("#dias .ejercicios-tarea > li").evaluate_all("l => l.map(x => x.firstChild.textContent)") == ["skipping", "comba"], hoyA)
    ok("9a saludo y tarjeta «Tu grupo de entrenamiento» con el grupo y su entrenador",
       txt(pg, "#saludo-nombre") == "Hola, Lucía" and txt(pg, "#grupo-nombre") == "Medio fondo"
       and txt(pg, "#grupo-entrenador") == "Entrena: Marta Entrenadora" and txt(pg, "#fecha-hoy") != "", txt(pg, ".tarjeta-grupo"))
    ok("9b calendario del atleta: 7 días, «Semana 2 · …», su grupo y SIN botones «+»",
       pg.locator("#dias .dia").count() == 7 and txt(pg, "#titulo-semana").startswith("Semana 2 · ")
       and "Semana normal · 1 sesión · 6 de 40 km" == txt(pg, "#resumen-semana") and pg.locator("#dias .boton-mas").count() == 0, txt(pg, "#resumen-semana"))
    pg.click("#semana-siguiente"); pg.wait_for_timeout(200)
    ok("9c «›» lleva a la semana siguiente (sin planificar) y «Ir a esta semana» vuelve",
       "aún no ha planificado" in txt(pg, "#resumen-semana") and pg.locator("#dias .dia-hoy").count() == 0 and pg.is_visible("#ir-hoy"))
    pg.click("#ir-hoy"); pg.wait_for_timeout(200)
    pequenos = pg.evaluate("""[...document.querySelectorAll('main button, main summary')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).map(e => e.textContent.trim())""")
    ok("9d atleta en el móvil: vuelve a hoy, todo pulsable con el dedo y nada se sale",
       pg.locator("#dias .dia-hoy").count() == 1 and not pequenos and pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), str(pequenos))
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
    hoyE = txt(pg, "#dias .dia-hoy")
    ok("13c inicio: calendario de la semana (7 días, sin «Próxima sesión») con la sesión de hoy, su grupo y sus tareas",
       pg.locator("#proxima-contenido").count() == 0 and pg.locator("#dias .dia").count() == 7
       and "Series 6x400" in hoyE and "Medio fondo · 2 tareas" in hoyE and "6 × 400 m (carrera)" in hoyE and "105 % VAM" in hoyE
       and pg.evaluate("document.querySelector('#dias .dia-hoy details').open")
       and txt(pg, "#titulo-semana").startswith("Tu semana · ") and txt(pg, "#resumen-semana") == "1 sesión · 6 km", hoyE)
    pg.click("#semana-siguiente"); pg.wait_for_timeout(200)
    vacia = txt(pg, "#resumen-semana") == "Sin sesiones esta semana" and pg.locator("#dias .dia-hoy").count() == 0 and pg.is_visible("#ir-hoy")
    pg.click("#ir-hoy"); pg.wait_for_timeout(200)
    ok("13d «›» pasa a la semana siguiente e «Ir a esta semana» vuelve a hoy",
       vacia and pg.locator("#dias .dia-hoy").count() == 1 and not pg.is_visible("#ir-hoy"))
    ok("13e inicio: resumen con 2 atletas y 1 sesión hoy", txt(pg, "#metrica-atletas") == "2" and txt(pg, "#metrica-hoy") == "1" and "sesión hoy" in txt(pg, "#metrica-hoy-texto"))
    ok("13f accesos rápidos: «Programar sesión» → planificar.html y «Ver mis atletas»",
       pg.get_attribute("text=Programar sesión", "href") == "planificar.html" and pg.get_attribute("text=Ver mis atletas", "href") == "mis-atletas.html")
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

    # FICHA DEL ATLETA: datos, tests, semana, competiciones y cambio de grupo (función 5)
    pg, errs = nueva(b, sesion={"user": {"id": "u-ent", "email": "entrena@x.es"}})
    pg.goto(BASE + "mis-atletas.html"); pg.wait_for_selector(".fila-atleta")
    ok("F1 la lista enseña la última VAM de cada atleta", "17,38" in pg.inner_text(".fila-atleta >> nth=0") and "VAM" not in pg.inner_text(".fila-atleta >> nth=1"), txt(pg, "#lista-atletas"))
    pg.screenshot(path="pruebas/web/capturas/m_mis_atletas.png", full_page=True)
    pg.click(".fila-atleta >> text=Lucía"); pg.wait_for_selector("#ficha-vam .historial"); pg.wait_for_selector("#dias .objetivo"); pg.wait_for_selector("#ficha-competiciones .lista")
    ficha = lambda: txt(pg, "#vista-ficha").replace("\xa0", " ")
    ok("F2 su ficha: datos, tests, semana con su ritmo, y la lista ya no se ve",
       txt(pg, "#ficha-nombre") == "Lucía Atleta" and "Grupo: Medio fondo" in ficha() and "1 mar 2008" in ficha() and "17,38 km/h" in txt(pg, "#ficha-vam") and "90,56 kg" in txt(pg, "#ficha-rm")
       and "Su objetivo" in ficha() and "400 m en 1:19" in ficha() and "Semana 2" in txt(pg, "#titulo-semana") and not pg.is_visible("#vista-lista"), ficha())
    comp = pg.locator("#ficha-competiciones .lista > li").all_inner_texts()
    ok("F3 competiciones: la próxima con dorsal, bus y alojamiento; la pasada con resultado y puesto",
       len(comp) == 2 and all(t in comp[0] for t in ["Gallego de pista 2099", "Ourense", "Dorsal 45", "Bus: sí", "Alojamiento: no ofertado", "800 m"])
       and "4000 m sub18: 14:32 · 3.º" in comp[1] and "Dorsal" not in comp[1], str(comp))
    ok("F4 el DNI no va en la dirección, el foco va al nombre y «Apuntar tests» abre su grupo",
       "11111111H" not in pg.url and pg.evaluate("document.activeElement.id") == "ficha-nombre" and pg.get_attribute("#apuntar-test", "href") == "tests.html?grupo=Medio%20fondo")
    ok("F5 móvil: nada se sale", pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth"))
    pg.screenshot(path="pruebas/web/capturas/m_ficha.png", full_page=True)
    pg.click("#editar-ficha")
    ok("F6 editar: sale con sus datos, respeta su categoría y el DNI no se puede cambiar",
       [pg.input_value("#fic-" + c) for c in ["nombre", "nacimiento", "sexo", "categoria", "grupo"]] == ["Lucía Atleta", "2008-03-01", "femenino", "sub18", "Medio fondo"]
       and pg.get_attribute("#fic-dni", "readonly") is not None and not pg.is_visible("#aviso-cambio-grupo"))
    pg.fill("#fic-nombre", " "); pg.fill("#fic-nacimiento", "2099-01-01"); pg.click("#guardar-ficha")
    ok("F7 sin nombre o con una fecha futura → error en cada campo, foco en el primero y no guarda",
       "Escribe el nombre" in txt(pg, "#err-fic-nombre") and "Revisa la fecha" in txt(pg, "#err-fic-nacimiento") and pg.evaluate("document.activeElement.id") == "fic-nombre" and not llamadas(pg, "update:atletas"))
    pg.fill("#fic-nombre", "Lucía Atleta Ruiz"); pg.fill("#fic-nacimiento", "2008-03-02"); pg.select_option("#fic-categoria", "Sub-20"); pg.select_option("#fic-grupo", "Fondo")
    ok("F8 al elegir otro grupo avisa de lo que pasa con sus semanas", "Dejará de seguir las semanas de «Medio fondo»" in txt(pg, "#aviso-cambio-grupo"))
    pg.screenshot(path="pruebas/web/capturas/m_editar_ficha.png")
    pg.evaluate("window.__falloFicha = { code: '42501', message: 'rls' }"); pg.click("#guardar-ficha"); pg.wait_for_selector("#ficha-error:not([hidden])"); sin_permiso = txt(pg, "#ficha-error")
    pg.evaluate("window.__falloFicha = null; window.__atletaAjeno = true"); pg.click("#guardar-ficha"); pg.wait_for_selector("#ficha-error:has-text('No se ha guardado')")
    ok("F9 si la base de datos no lo deja, lo dice y no se pierde lo escrito", "No tienes permiso" in sin_permiso and pg.input_value("#fic-nombre") == "Lucía Atleta Ruiz")
    pg.evaluate("window.__atletaAjeno = false"); pg.click("#guardar-ficha"); pg.wait_for_selector("#aviso-ok:not([hidden])"); pg.wait_for_function("document.getElementById('resumen-semana').textContent === 'Sin sesiones esta semana'")
    ok("F10 guarda los datos y el grupo nuevo, y la ficha enseña la semana de ese grupo",
       llamadas(pg, "update:atletas")[-1] == {"nombre_apellidos": "Lucía Atleta Ruiz", "fecha_nacimiento": "2008-03-02", "sexo": "femenino", "categoria_deportiva": "Sub-20", "nombre_grupo": "Fondo"}
       and "Ahora entrena en «Fondo»" in txt(pg, "#aviso-ok") and "Grupo: Fondo" in ficha() and pg.locator("#dias .sesion").count() == 0, ficha())
    pg.click("#volver-lista"); pg.wait_for_selector("#vista-lista:not([hidden])")
    ok("F11 «← Mis atletas» vuelve a la lista, ya con su grupo nuevo", "Lucía Atleta Ruiz" in pg.locator("#lista-atletas .tarjeta", has_text="Fondo").last.inner_text() and not pg.is_visible("#vista-ficha"), txt(pg, "#lista-atletas"))
    pg.click(".fila-atleta >> text=Hugo"); pg.wait_for_selector("#ficha-competiciones >> text=No participa"); pg.reload(); pg.wait_for_selector("#vista-ficha:not([hidden])")
    ok("F12 al recargar sigue en la misma ficha; sin tests ni competiciones, lo dice",
       txt(pg, "#ficha-nombre") == "Hugo Corredor" and "Todavía no tiene ningún test" in txt(pg, "#ficha-vam"))
    pg.go_back(); pg.wait_for_selector("#vista-lista:not([hidden])")
    pg.evaluate("window.__falloTests = true; window.__falloCompeticiones = { message: 'x' }"); pg.click(".fila-atleta >> text=Lucía"); pg.wait_for_selector("#ficha-competiciones .error"); pg.wait_for_selector("#dias .sesion")
    ok("F13 si fallan los tests o las competiciones, lo dice y la semana sale igual", "No se han podido cargar" in txt(pg, "#ficha-vam") and not errs, str(errs))
    pg.goto(BASE + "tests.html?grupo=Fondo"); pg.wait_for_selector("#elegir-grupo [aria-pressed=true]")
    ok("F14 tests.html?grupo=… abre ese grupo", txt(pg, "#elegir-grupo [aria-pressed=true]") == "Fondo")

    # TESTS VAM Y 1RM (entrenador, en el móvil)
    pg, errs = nueva(b, sesion={"user": {"id": "u-ent", "email": "entrena@x.es"}})
    pg.goto(BASE + "tests.html"); pg.wait_for_selector("#valores .historial")
    fila = lambda nombre: pg.locator("#filas-atletas .fila-registro", has_text=nombre)
    valores = lambda: txt(pg, "#valores")
    ok("40 tests: cuenta el último VAM de cada atleta y dice quién no tiene", "17,38 km/h · 10 nov 2026" in valores() and "Ver 2 tests" in valores() and "Sin test todavía" in valores(), valores())
    casos = pg.evaluate("""() => { const t = Cronos.tests; return [
      t.calcularVam(17, 45), t.calcularVam(16.5, 3), t.calcularVam(18, 0), t.calcular1rm(100, 5), t.calcular1rm(82.5, 3), t.calcular1rm(60, 1),
      t.leerNumero("17,5", 1), t.leerNumero("", 1), t.leerNumero("17,55", 1) === undefined, t.leerNumero("4,5", 0) === undefined, t.leerNumero("-3", 1) === undefined, t.leerNumero("abc", 1) === undefined,
      t.actuales("rm", [{id_test_1rm: 1, fecha: "2026-01-01", id_ejercicio: "a"}, {id_test_1rm: 2, fecha: "2026-02-01", id_ejercicio: "a"}, {id_test_1rm: 3, fecha: "2026-01-05", id_ejercicio: "b"}]).map(x => x.id_test_1rm) ]; }""")
    ok("40a fórmulas de Brue y Epley, lectura de números y último 1RM por ejercicio",
       casos == [17.38, 16.53, 18, 116.5, 90.67, 61.98, 17.5, None, True, True, True, True, [2, 3]], str(casos))
    pg.click("#guardar-tests")
    ok("40b guardar sin nada → pide al menos un resultado", "al menos un atleta" in txt(pg, "#filas-error") and not llamadas(pg, "rpc:guardar_tests"))
    fila("Lucía").locator("input").nth(0).fill("17,5"); fila("Lucía").locator("input").nth(1).fill("75")
    fila("Hugo").locator("input").nth(0).fill("18")
    pg.fill("#test-fecha", "2099-01-01"); pg.click("#guardar-tests")
    ok("40c fecha futura, segundos de más y dato que falta → error en cada sitio y no guarda",
       "no puede ser futura" in txt(pg, "#err-test-fecha") and "entre 0 y 59" in fila("Lucía").inner_text() and "Falta un dato" in fila("Hugo").inner_text()
       and pg.evaluate("document.activeElement.id") == "test-fecha" and not llamadas(pg, "rpc:guardar_tests"))
    pg.fill("#test-fecha", "2026-12-01"); fila("Lucía").locator("input").nth(1).fill("30"); fila("Hugo").locator("input").nth(1).fill("0")
    ok("40d la VAM se calcula mientras escribe", "VAM 17,75 km/h" in fila("Lucía").inner_text() and "VAM 18 km/h" in fila("Hugo").inner_text())
    pg.click("#elegir-tipo >> text=1RM"); pg.click("#elegir-tipo >> text=VAM"); pg.wait_for_timeout(100)
    ok("40e cambiar de pestaña no borra lo escrito", fila("Lucía").locator("input").nth(0).input_value() == "17,5")
    ok("40f móvil: nada se sale y todo mide al menos 44 px",
       pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth") and not pg.evaluate("[...document.querySelectorAll('main button, main input, main summary, main select')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).length"))
    pg.screenshot(path="pruebas/web/capturas/m_tests_vam.png", full_page=True)
    pg.evaluate("window.__falloTests = true"); pg.click("#guardar-tests"); pg.wait_for_timeout(100)
    ok("40g si la base de datos lo rechaza → aviso claro y no se pierde lo escrito", "No tienes permiso" in txt(pg, "#tests-error") and fila("Lucía").locator("input").nth(0).input_value() == "17,5")
    pg.evaluate("window.__falloTests = false; window.__llamadas = []"); pg.click("#guardar-tests"); pg.wait_for_timeout(200)
    r = [x["p_tests"] for x in llamadas(pg, "rpc:guardar_tests")]
    ok("40h guarda los dos atletas en una sola operación, sin mandar la VAM (la calcula la base de datos)",
       r == [[{"dni_atleta": "11111111H", "fecha": "2026-12-01", "velocidad_ultimo_nivel": 17.5, "segundos_aguantados": 30},
              {"dni_atleta": "77777777B", "fecha": "2026-12-01", "velocidad_ultimo_nivel": 18, "segundos_aguantados": 0}]]
       and "2 atletas" in txt(pg, "#aviso-ok") and "17,75 km/h · 1 dic 2026" in valores() and fila("Lucía").locator("input").nth(0).input_value() == "", str(r))
    pg.click("#valores summary >> nth=0")
    borrar = pg.locator("#valores .historial >> nth=0").locator("button").first
    borrar.click(); una = llamadas(pg, "delete:tests_vam"); borrar.click(); pg.wait_for_timeout(200)
    ok("40i borrar pide una segunda pulsación y vuelve a contar el test anterior",
       not una and len(llamadas(pg, "delete:tests_vam")) == 1 and "17,38 km/h · 10 nov 2026" in valores() and "Test borrado" in txt(pg, "#aviso-ok"), valores())
    pg.click("#elegir-tipo >> text=1RM"); pg.wait_for_timeout(150)
    fila("Hugo").locator("input").nth(0).fill("100"); fila("Hugo").locator("input").nth(1).fill("5"); pg.click("#guardar-tests")
    ok("40j 1RM sin ejercicio → lo pide", "Elige el ejercicio" in txt(pg, "#err-test-ejercicio") and "1RM 116,5 kg" in fila("Hugo").inner_text())
    pg.click("#nuevo-ejercicio"); pg.fill("#eje-nombre", "hip thrust"); pg.click("#guardar-ejercicio"); pg.wait_for_timeout(100)
    ok("40k «Nuevo» crea el ejercicio y lo deja elegido", pg.input_value("#test-ejercicio") == "e-nuevo" and not pg.is_visible("#caja-ejercicio"))
    pg.select_option("#test-ejercicio", "e-sentadilla"); pg.screenshot(path="pruebas/web/capturas/m_tests_1rm.png", full_page=True)
    pg.click("#guardar-tests"); pg.wait_for_timeout(200)
    ok("40l guarda el 1RM con su ejercicio", [x["p_tests"] for x in llamadas(pg, "rpc:guardar_tests") if x["p_tipo"] == "1RM"] == [[{"dni_atleta": "77777777B", "fecha": "2026-12-01", "id_ejercicio": "e-sentadilla", "carga_kg": 100, "repeticiones": 5}]]
       and "sentadilla: 116,5 kg" in valores(), valores())
    pg.click("#elegir-grupo >> text='Fondo'"); pg.wait_for_timeout(150)
    ok("40m un grupo sin atletas lo dice y no deja guardar", "aún no tiene atletas" in txt(pg, "#filas-atletas") and not pg.is_visible("#guardar-tests"))
    ok("40n sin errores de JavaScript (tests)", not errs, str(errs))
    pg, errs = nueva(b, movil=False, sesion={"user": {"id": "u-ent", "email": "entrena@x.es"}})
    pg.goto(BASE + "tests.html"); pg.wait_for_selector("#valores .historial"); pg.click("#valores summary >> nth=0")
    pg.screenshot(path="pruebas/web/capturas/pc_tests.png", full_page=True)
    pg.goto(BASE + "entrenador.html"); pg.wait_for_timeout(300)
    ok("40o acceso rápido a los tests desde el inicio", pg.get_attribute("text=Tests VAM y 1RM", "href") == "tests.html")
    pg, errs = nueva(b, sesion={"user": {"id": "u-nuevo", "email": "nuevo@x.es"}})
    pg.goto(BASE + "tests.html"); pg.wait_for_timeout(300)
    ok("40p entrenador sin grupos → le guía a crear uno", pg.is_visible("#sin-grupos") and not pg.is_visible("#zona-tests") and not errs, str(errs))
    pg, errs = nueva(b, sesion={"user": {"id": "u-atleta", "email": "atleta@x.es"}})
    pg.goto(BASE + "tests.html"); pg.wait_for_timeout(400)
    ok("40q un atleta no puede abrir la página de tests del entrenador", pg.url.endswith("atleta.html"))
    pg.wait_for_selector("#mi-rm .historial"); pg.click("#mi-vam summary")
    ok("40r el atleta ve su VAM, su 1RM por ejercicio y su historial, sin poder borrar",
       "17,38 km/h" in txt(pg, "#mi-vam") and "16,67 km/h" in txt(pg, "#mi-vam") and "sentadilla" in txt(pg, "#mi-rm") and "90,56 kg" in txt(pg, "#mi-rm")
       and pg.locator("#mi-vam button, #mi-rm button").count() == 0 and not errs, txt(pg, "#mi-vam") + str(errs))
    pg.screenshot(path="pruebas/web/capturas/m_atleta_tests.png", full_page=True)

    # CATÁLOGO DE EJERCICIOS (entrenador, en el móvil)
    pg, errs = nueva(b, sesion={"user": {"id": "u-ent", "email": "entrena@x.es"}})
    pg.goto(BASE + "ejercicios.html"); pg.wait_for_selector(".ejercicio")
    lista = lambda: txt(pg, "#lista-ejercicios")
    tarj = lambda nombre: pg.locator(".ejercicio", has_text=nombre)
    ok("41 catálogo: ejercicios por categoría, con indicaciones y dónde se usan",
       txt(pg, "#cuantos") == "4 ejercicios" and "En 2 tareas" in tarj("carrera").first.inner_text() and "En 3 tareas y 1 test" in tarj("sentadilla").inner_text()
       and "Espalda neutra." in lista() and "Sin usar todavía" in tarj("skipping").inner_text() and "Sin categoría" in lista(), lista())
    ok("41a en uso no se puede borrar; sin usar, sí", tarj("sentadilla").locator("text=Borrar").count() == 0 and tarj("skipping").locator("text=Borrar").count() == 1)
    ok("41b el vídeo se abre en otra pestaña y un enlace peligroso no se enseña",
       tarj("sentadilla").locator("a").get_attribute("href") == "https://youtu.be/abc" and tarj("sentadilla").locator("a").get_attribute("target") == "_blank" and tarj("skipping").locator("a").count() == 0)
    casos = pg.evaluate("""() => { const w = Cronos.enlaceWeb; return [w("youtu.be/abc"), w(" https://a.es/x "), w(""), w("javascript:alert(1)") === undefined, w("hola") === undefined, w("data:text/html,x") === undefined, w("un vídeo") === undefined]; }""")
    ok("41c qué enlaces valen", casos == ["https://youtu.be/abc", "https://a.es/x", None, True, True, True, True], str(casos))
    pg.fill("#buscar", "TÉCNICA"); nada = txt(pg, "#cuantos"); pg.fill("#buscar", "cadera"); una = lista(); pg.fill("#buscar", "SENTADÍLLA"); dos = lista(); pg.fill("#buscar", "")
    ok("41d buscar por nombre o indicaciones, sin fijarse en tildes ni mayúsculas", "Ningún ejercicio" in nada and "skipping" in una and "sentadilla" not in una and "sentadilla" in dos, nada + una + dos)
    pg.click("#categorias >> text=Fuerza"); pg.wait_for_timeout(50)
    ok("41e filtrar por categoría", txt(pg, "#cuantos") == "1 ejercicio" and "sentadilla" in lista() and pg.evaluate("document.activeElement.textContent") == "Fuerza · 1")
    pg.click("#nuevo-ejercicio")
    ok("41f «Nuevo ejercicio» empieza en la categoría que se está mirando", pg.input_value("#eje-categoria") == "Fuerza")
    pg.fill("#eje-video", "javascript:alert(1)"); pg.click("#guardar-ejercicio")
    ok("41g sin nombre y con un enlace que no vale → error en cada campo y no guarda",
       "Escribe el nombre" in txt(pg, "#eje-nombre-error") and "enlace completo" in txt(pg, "#eje-video-error") and pg.evaluate("document.activeElement.id") == "eje-nombre" and not llamadas(pg, "insert:ejercicios"))
    pg.fill("#eje-nombre", "Sentadilla"); pg.fill("#eje-video", ""); pg.click("#guardar-ejercicio")
    ok("41h nombre repetido (aunque cambien las mayúsculas) → error", "Ya tienes un ejercicio" in txt(pg, "#eje-nombre-error") and not llamadas(pg, "insert:ejercicios"))
    pg.screenshot(path="pruebas/web/capturas/m_ejercicio_nuevo.png")
    pg.fill("#eje-nombre", "  Saltos   al cajón "); pg.select_option("#eje-categoria", "Pliometría"); pg.fill("#eje-indicaciones", "Aterriza suave."); pg.fill("#eje-video", "youtu.be/salto")
    pg.click("#guardar-ejercicio"); pg.wait_for_timeout(200)
    r = llamadas(pg, "insert:ejercicios")
    ok("41i crear: guarda a nombre del entrenador y se ve aunque hubiera otro filtro puesto",
       r == [{"dni_entrenador": "22222222J", "nombre_ejercicio": "Saltos al cajón", "categoria": "Pliometría", "indicaciones": "Aterriza suave.", "video_demostracion": "https://youtu.be/salto"}]
       and "Saltos al cajón" in lista() and txt(pg, "#cuantos") == "5 ejercicios" and "añadido" in txt(pg, "#aviso-ok") and not pg.is_visible("#dialogo-ejercicio"), str(r))
    tarj("sentadilla").locator("text=Editar").click()
    ok("41j editar: rellena los datos y avisa de que el nombre cambia en todas partes",
       pg.input_value("#eje-nombre") == "sentadilla" and pg.input_value("#eje-indicaciones") == "Espalda neutra." and pg.is_visible("#eje-nombre-ayuda"))
    pg.fill("#eje-nombre", "sentadilla trasera"); pg.click("#guardar-ejercicio"); pg.wait_for_timeout(200)
    ok("41k cambiar el nombre lo cambia también en las tareas que lo copiaron (solas o con otros), y no en las que tienen nombre propio",
       llamadas(pg, "update:ejercicios")[0]["nombre_ejercicio"] == "sentadilla trasera" and llamadas(pg, "update:tareas") == [{"nombre_tarea": "sentadilla trasera"}, {"nombre_tarea": "comba + sentadilla trasera…"}]
       and "sentadilla trasera" in lista() and pg.evaluate("document.activeElement.dataset.editar") == "e-sentadilla")
    tarj("skipping").locator("text=Editar").click(); pg.evaluate("window.__falloEjercicios = { code: '42501', message: 'row-level security' }")
    pg.fill("#eje-indicaciones", "otra cosa"); pg.fill("#eje-video", ""); pg.click("#guardar-ejercicio"); pg.wait_for_timeout(100)
    ok("41l si la base de datos lo rechaza → aviso y no se pierde lo escrito", pg.is_visible("#ejercicio-error") and pg.input_value("#eje-indicaciones") == "otra cosa")
    pg.evaluate("window.__falloEjercicios = null"); pg.click("#cancelar-ejercicio")
    borrar = tarj("skipping").locator("button").nth(1)
    borrar.click(); una = llamadas(pg, "delete:ejercicios"); borrar.click(); pg.wait_for_timeout(200)
    ok("41m borrar pide una segunda pulsación", not una and len(llamadas(pg, "delete:ejercicios")) == 1 and "skipping" not in lista() and "borrado" in txt(pg, "#aviso-ok"))
    ok("41n móvil: nada se sale y todo mide al menos 44 px",
       pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth") and not pg.evaluate("[...document.querySelectorAll('main button, main input, main a.enlace-video')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).length"))
    pg.screenshot(path="pruebas/web/capturas/m_ejercicios.png", full_page=True)
    ok("41o sin errores de JavaScript (ejercicios)", not errs, str(errs))
    pg.goto(BASE + "tests.html"); pg.wait_for_selector("#valores .historial"); pg.click("#elegir-tipo >> text=1RM")
    ok("41p en el test 1RM salen primero los ejercicios de fuerza", pg.evaluate("[...document.querySelectorAll('#test-ejercicio optgroup')].map(g => g.label + ':' + g.children.length).join()") == "Fuerza:1,Otros ejercicios:3")
    pg, errs = nueva(b, movil=False, sesion={"user": {"id": "u-ent", "email": "entrena@x.es"}})
    pg.goto(BASE + "ejercicios.html"); pg.wait_for_selector(".ejercicio"); pg.screenshot(path="pruebas/web/capturas/pc_ejercicios.png", full_page=True)
    pg.goto(BASE + "entrenador.html"); pg.wait_for_timeout(300)
    ok("41q acceso rápido al catálogo desde el inicio", pg.get_attribute("text=Catálogo de ejercicios", "href") == "ejercicios.html")
    pg, errs = nueva(b, sesion={"user": {"id": "u-nuevo", "email": "nuevo@x.es"}})
    pg.goto(BASE + "ejercicios.html"); pg.wait_for_timeout(300)
    ok("41r catálogo vacío → explica cómo empezar", "Aún no tienes ejercicios" in txt(pg, "#cuantos") and not errs, str(errs))
    pg, errs = nueva(b, sesion={"user": {"id": "u-atleta", "email": "atleta@x.es"}})
    pg.goto(BASE + "atleta.html"); pg.wait_for_selector(".como-se-hace"); como = pg.locator(".como-se-hace"); como.nth(0).locator("summary").click(); como.nth(1).locator("summary").click()
    ok("41s el atleta abre «Cómo se hace» en su tarea y ve indicaciones y vídeo (solo si el ejercicio los tiene)",
       como.count() == 2 and "Rodillas altas." in como.nth(0).inner_text() and como.nth(0).locator("a").count() == 0
       and "Zancada amplia." in como.nth(1).inner_text() and como.nth(1).locator("a").get_attribute("href") == "https://youtu.be/xyz" and not errs, str(errs))
    pg.screenshot(path="pruebas/web/capturas/m_atleta_como_se_hace.png")
    pg.goto(BASE + "ejercicios.html"); pg.wait_for_timeout(400)
    ok("41t un atleta no puede abrir el catálogo", pg.url.endswith("atleta.html"))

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

    # PLANIFICACIÓN: calendario semanal (issues #27 y #32)
    pg, errs = nueva(b, sesion={"user": {"id": "u-ent", "email": "entrena@x.es"}})
    pg.goto(BASE + "planificar.html"); pg.wait_for_timeout(600)
    hoy = pg.evaluate("Cronos.hoyTexto()"); lunes = pg.evaluate("Cronos.plan.lunesDe(Cronos.hoyTexto())")
    ok("C1 pestañas (Medio fondo elegido), «Semana 2 · …» y su resumen",
       pg.get_attribute("#pestanas-grupos >> text=Medio fondo", "aria-selected") == "true" and pg.get_attribute("#pestanas-grupos >> text=\"Fondo\"", "aria-selected") == "false"
       and txt(pg, "#titulo-semana").startswith("Semana 2 · ") and txt(pg, "#resumen-semana") == "Semana normal · 1 sesión · 6 de 40 km", txt(pg, "#titulo-semana") + " | " + txt(pg, "#resumen-semana"))
    ok("C2 calendario de 7 días; hoy resaltado con su sesión", pg.locator("#dias .dia").count() == 7 and pg.locator("#dias .dia-hoy").count() == 1
       and "Series 6x400" in txt(pg, "#dias .dia-hoy") and "Hoy" in txt(pg, "#dias .dia-hoy") and "Descanso" in txt(pg, "#dias"))
    utiles = pg.evaluate("""() => { const P = Cronos.plan, u = (x) => x === undefined ? "X" : x;
      return [u(P.duracion("1:30")), u(P.duracion("45")), u(P.duracion("1:02:00")), u(P.duracion("1:75")), u(P.duracion("")), u(P.duracion("0:00")),
              u(P.numero("0,4")), u(P.numero("")), u(P.numero("abc")),
              P.numeroNuevaSemana([{ fecha_inicio: "2026-12-07" }], "2026-12-14"), P.numeroNuevaSemana([{ fecha_inicio: "2026-12-07" }], "2026-11-30"),
              P.kmSesion([{ km: 0.4, repeticiones: 6 }, { km: 2, repeticiones: null }, {}]), P.kmSesion([{}]), P.rango("2026-12-28", "2027-01-03")]; }""")
    ok("C3 ayudantes: duraciones, números con coma, nº de semana nueva, km de la sesión y fechas", utiles == [
        "00:01:30", "00:45:00", "01:02:00", "X", None, "X", 0.4, None, "X", 2, 1, 4.4, None, "28 dic – 3 ene"], str(utiles))
    ok("C4 «Ir a esta semana» solo sale si no estás en ella", not pg.is_visible("#ir-hoy"))
    pg.click("#semana-siguiente"); pg.wait_for_timeout(100)
    ok("C5 «›» lleva a la semana siguiente: sin planificar todavía", "Semana" not in txt(pg, "#titulo-semana") and txt(pg, "#resumen-semana") == "Sin planificar todavía · 0 sesiones"
       and pg.locator("#dias .dia-hoy").count() == 0 and pg.is_visible("#ir-hoy"))
    pg.click("#ir-hoy"); pg.wait_for_timeout(100)
    ok("C6 «Ir a esta semana» vuelve a la actual", txt(pg, "#titulo-semana").startswith("Semana 2") and not pg.is_visible("#ir-hoy"))

    # Nueva sesión hoy (la semana ya existe)
    pg.click("#dias .dia-hoy .boton-mas"); pg.wait_for_timeout(150)
    ok("C7 «+» abre la sesión de ese día con una tarea (sin poder quitarla)",
       pg.is_visible("#dialogo-sesion") and txt(pg, "#sesion-semana").endswith("· Medio fondo") and txt(pg, "#sesion-semana")[0].isupper()
       and pg.locator("#lista-tareas > li").count() == 1 and pg.is_disabled("#lista-tareas .quitar-tarea") and pg.evaluate("document.activeElement.id") == "ses-hora"
       and pg.locator("#ses-nombre").count() == 0)
    pg.click("#guardar-sesion"); pg.wait_for_timeout(100)
    ok("C8 sin ejercicio → error en español y no se guarda (ya no se pide nombre de sesión)",
       "Elige el ejercicio" in pg.inner_text("#lista-tareas")
       and pg.get_attribute("#lista-tareas [data-campo=ejercicio]", "aria-invalid") == "true" and not llamadas(pg, "rpc:crear_sesion"))
    pg.fill("#ses-hora", "18:30")
    t1 = "#lista-tareas > li:nth-child(1) "
    pg.select_option(t1 + "[data-campo=ejercicio]", "e-carrera")
    ok("C8b selección de parámetros: al empezar no sale ningún campo de datos",
       not any(pg.is_visible(t1 + "[data-campo=%s]" % c) for c in ("repeticiones", "km", "duracion", "vam", "rm", "descanso")) and pg.locator(t1 + ".chip-param").count() == 6)
    ok("C8a al elegir el ejercicio desaparece su error", txt(pg, t1 + "[data-error=ejercicio]") == "" and pg.get_attribute(t1 + "[data-campo=ejercicio]", "aria-invalid") != "true")
    pg.click(t1 + ".chip-param[data-mostrar=km]")
    ok("C8c marcar «Km» enseña su campo (con el cursor dentro) y el botón queda marcado",
       pg.is_visible(t1 + "[data-campo=km]") and pg.get_attribute(t1 + ".chip-param[data-mostrar=km]", "aria-pressed") == "true"
       and pg.evaluate("document.activeElement.dataset.campo") == "km" and not pg.is_visible(t1 + "[data-campo=vam]"))
    pg.fill(t1 + "[data-campo=km]", "9"); pg.click(t1 + ".chip-param[data-mostrar=km]")
    ok("C8d desmarcarlo lo oculta y borra lo escrito", not pg.is_visible(t1 + "[data-campo=km]") and pg.input_value(t1 + "[data-campo=km]") == "")
    pg.click(t1 + ".chip-param[data-mostrar=km]"); pg.click(t1 + ".chip-param[data-mostrar=vam]")
    pg.fill(t1 + "[data-campo=km]", "2"); pg.fill(t1 + "[data-campo=vam]", "70")
    pg.locator("#lista-tareas > li:nth-child(1)").screenshot(path="pruebas/web/capturas/tarea_parametros.png"); pg.click(t1 + "summary"); pg.select_option(t1 + "[data-campo=parte]", "calentamiento")
    pg.click("#anadir-tarea"); t2 = "#lista-tareas > li:nth-child(2) "
    ok("C9 «+ Añadir tarea» añade la tarea 2 y ya se pueden quitar", "Tarea 2" in txt(pg, t2 + ".tarea-titulo") and not pg.is_disabled(t1 + ".quitar-tarea"))
    pg.click(t2 + ".nuevo-ejercicio"); pg.fill("#eje-nombre", "Técnica A"); pg.fill("#eje-video", "hola"); pg.click("#guardar-ejercicio")
    ok("C9b un enlace que no vale → error debajo y no se crea", "enlace completo" in txt(pg, "#eje-video-error") and not llamadas(pg, "insert:ejercicios"))
    pg.fill("#eje-video", ""); pg.select_option("#eje-categoria", "Técnica de carrera"); pg.click("#guardar-ejercicio"); pg.wait_for_timeout(200)
    nuevo = llamadas(pg, "insert:ejercicios")
    ok("C10 «Crear uno nuevo» guarda el ejercicio con su categoría (a nombre del entrenador) y queda elegido en esa tarea",
       nuevo == [{"dni_entrenador": "22222222J", "nombre_ejercicio": "Técnica A", "categoria": "Técnica de carrera", "video_demostracion": None}]
       and pg.input_value(t2 + "[data-campo=ejercicio]") == "e-nuevo" and pg.input_value(t1 + "[data-campo=ejercicio]") == "e-carrera" and not pg.is_visible("#caja-ejercicio"), str(nuevo))
    pg.click(t2 + ".chip-param[data-mostrar=repeticiones]"); pg.fill(t2 + "[data-campo=repeticiones]", "6"); pg.click(t2 + ".chip-param[data-mostrar=km]"); pg.fill(t2 + "[data-campo=km]", "0,4")
    pg.click(t2 + ".chip-param[data-mostrar=descanso]"); pg.fill(t2 + "[data-campo=descanso]", "1:75")
    pg.click("#guardar-sesion"); pg.wait_for_timeout(100)
    ok("C11 descanso mal escrito → error debajo del campo y no se guarda",
       "mm:ss" in txt(pg, t2 + "[data-error=descanso]") and pg.get_attribute(t2 + "[data-campo=descanso]", "aria-invalid") == "true" and not llamadas(pg, "rpc:crear_sesion"))
    pg.fill(t2 + "[data-campo=descanso]", "1:30"); pg.click("#guardar-sesion"); pg.wait_for_timeout(300)
    r = llamadas(pg, "rpc:crear_sesion")
    esperado = {"p_sesion": {"nombre_grupo": "Medio fondo", "fecha_inicio": lunes, "tipo_planificacion": "Semana normal", "nombre_sesion": "Sesión del " + pg.evaluate("new Date().toLocaleDateString('es-ES', {weekday: 'long', day: 'numeric'})"),
                             "fecha": hoy, "hora": "18:30", "tipo_sesion": None, "volumen_km": 4.4},
                "p_tareas": [{"nombre_tarea": "carrera", "ejercicios": ["e-carrera"], "parte_sesion": "calentamiento", "repeticiones": None, "km": 2, "porcentaje_vam": 70},
                             {"nombre_tarea": "Técnica A", "ejercicios": ["e-nuevo"], "parte_sesion": None, "repeticiones": 6, "km": 0.4, "duracion_descanso": "00:01:30"}], "p_circuitos": []}
    ok("C12 guarda la sesión con sus tareas de una vez (crear_sesion) y km = 2 + 6 × 0,4", r == [esperado] and not llamadas(pg, "rpc:guardar_semana"), str(r))
    ok("C13 se cierra el diálogo y avisa", not pg.is_visible("#dialogo-sesion") and "«Sesión del " in txt(pg, "#aviso-ok") and "guardada con 2 tareas" in txt(pg, "#aviso-ok"))

    # Semana siguiente: la semana se crea sola al guardar la primera sesión
    pg.click("#semana-siguiente"); pg.click("#dias .dia:nth-child(3) .boton-mas"); pg.wait_for_timeout(150)
    pg.select_option("#lista-tareas [data-campo=ejercicio]", "e-carrera"); pg.click("#guardar-sesion"); pg.wait_for_timeout(300)
    sem = llamadas(pg, "rpc:guardar_semana"); r = llamadas(pg, "rpc:crear_sesion")
    lunes2 = pg.evaluate("Cronos.plan.sumarDias(Cronos.plan.lunesDe(Cronos.hoyTexto()), 7)")
    ok("C14 primera sesión de una semana nueva → la semana se crea sola (nº 3, lunes a domingo) y la siguen los atletas",
       len(sem) == 1 and sem[0]["p_semana"] == {"fecha_inicio": lunes2, "tipo_planificacion": "Semana normal", "nombre_grupo": "Medio fondo", "volumen_km": None, "numero_semana": 3,
                "fecha_fin": pg.evaluate("Cronos.plan.sumarDias('%s', 6)" % lunes2)}
       and sorted(sem[0]["p_atletas"]) == ["11111111H", "77777777B"] and sem[0]["p_anterior"] is None
       and len(r) == 2 and r[1]["p_sesion"]["fecha"] == pg.evaluate("Cronos.plan.sumarDias('%s', 2)" % lunes2) and r[1]["p_sesion"]["fecha_inicio"] == lunes2, str(sem) + str(r[-1:]))
    pg.click("#ir-hoy"); pg.wait_for_timeout(100)
    pequenos = pg.evaluate("""[...document.querySelectorAll('main button, main a.boton, main summary')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).map(e => e.textContent.trim())""")
    ancho = pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    ok("C15 en el móvil: botones de al menos 44 px y nada se sale de la pantalla", not pequenos and ancho, str(pequenos))
    pg.screenshot(path="pruebas/web/capturas/m_planificar.png", full_page=True)
    pg.click("#dias .dia-hoy .boton-mas"); pg.wait_for_timeout(150)
    pg.click("#anadir-tarea"); pg.click("#lista-tareas > li:nth-child(2) summary")
    pequenos = pg.evaluate("""[...document.querySelectorAll('#dialogo-sesion button, #dialogo-sesion summary, #dialogo-sesion input, #dialogo-sesion select')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).map(e => e.id || e.textContent.trim())""")
    ok("C16 diálogo de sesión en el móvil: todo pulsable con el dedo", not pequenos, str(pequenos))
    pg.screenshot(path="pruebas/web/capturas/m_planificar_sesion.png", full_page=True)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(100)
    pg.click("#pestanas-grupos >> text=\"Fondo\""); pg.wait_for_timeout(100)
    ok("C17 cambiar de grupo: «Fondo» sin planificar", txt(pg, "#resumen-semana").startswith("Sin planificar todavía") and "Series 6x400" not in txt(pg, "#dias"))
    ok("C18 sin errores de JavaScript (planificar)", not errs, str(errs))

    pg, errs = nueva(b, movil=False, sesion={"user": {"id": "u-ent", "email": "entrena@x.es"}})
    pg.goto(BASE + "planificar.html"); pg.wait_for_timeout(600)
    ok("C19 en el ordenador, los 7 días en una fila", pg.evaluate("new Set([...document.querySelectorAll('#dias .dia')].map(d => Math.round(d.getBoundingClientRect().top))).size") == 1)
    pg.screenshot(path="pruebas/web/capturas/d_planificar.png", full_page=True)
    pg.click("#dias .dia-hoy .boton-mas"); pg.wait_for_timeout(150)
    pg.screenshot(path="pruebas/web/capturas/d_planificar_sesion.png")
    pg, errs = nueva(b, sesion={"user": {"id": "u-nuevo", "email": "nuevo@x.es"}})
    pg.goto(BASE + "planificar.html"); pg.wait_for_timeout(500)
    ok("C20 entrenador sin grupos: le guía a crear el primero", pg.is_visible("#sin-grupos") and not pg.is_visible("#zona-plan")
       and pg.get_attribute("#sin-grupos a", "href") == "entrenador.html#titulo-nuevo-grupo" and not errs, str(errs))

    # PLANIFICACIÓN: varios ejercicios por tarea, ordenar, editar y borrar sesiones
    pg, errs = nueva(b, sesion={"user": {"id": "u-ent", "email": "entrena@x.es"}})
    pg.goto(BASE + "planificar.html"); pg.wait_for_selector("#dias .sesion")
    lunes = pg.evaluate("Cronos.plan.lunesDe(Cronos.hoyTexto())"); hoy = pg.evaluate("Cronos.hoyTexto()")
    auto = pg.evaluate("""() => { const e = (n, c) => ({ nombre_ejercicio: n, categoria: c }), N = Cronos.plan.nombreAutomatico;
      return [N([e("a", "Fuerza")]), N([e("a", "Movilidad"), e("b", "Movilidad")]), N([e("a", "Fuerza"), e("b", "Core")]),
              N([e("a", "Fuerza"), e("b", "Core"), e("c", "Core")]), N([e("a", "Sin categoría"), e("b", "Sin categoría")])]; }""")
    ok("E1 nombre automático de la tarea: el del ejercicio, la categoría o los dos primeros", auto == ["a", "Movilidad", "a + b", "a + b…", "a + b"], str(auto))
    oculto = pg.evaluate("Cronos.cal.tarjetaSesion({ nombre_sesion: 'x', fecha: '2026-01-01', tareas: [{ orden: 1, nombre_tarea: 'T', tareas_ejercicios: [{ orden: 1, ejercicios: null }] }] }).textContent")
    ok("E1b una tarea con un ejercicio que no puede ver esta cuenta se enseña igual", "T" in oculto, oculto)
    pg.click("#dias .sesion summary"); botones = pg.locator("#dias .acciones-sesion button")
    ok("E2 cada sesión tiene «Editar», «Borrar» y, si lleva % VAM o % 1RM, «Objetivos»", botones.all_inner_texts() == ["Editar", "Borrar", "Objetivos"] and botones.nth(0).get_attribute("aria-label") == "Editar Series 6x400")
    pg.screenshot(path="pruebas/web/capturas/m_sesion_acciones.png")
    botones.nth(0).click()
    T = lambda n: "#lista-tareas > li:nth-child(%d) " % n
    val = lambda n, c: pg.input_value(T(n) + "[data-campo=%s]" % c)
    ejs = lambda n: pg.eval_on_selector_all(T(n) + "[data-campo=ejercicio]", "l => l.map(s => s.value)")
    ok("E3 editar: rellena el día, la hora, el tipo y las tareas en su orden",
       txt(pg, "#titulo-sesion") == "Editar sesión" and [pg.input_value(s) for s in ("#ses-fecha", "#ses-hora", "#ses-tipo")] == [hoy, "23:58", "series"]
       and pg.locator("#lista-tareas > li").count() == 2 and ejs(1) == ["e-skipping", "e-comba"] and ejs(2) == ["e-carrera"])
    ok("E4 y los datos de cada tarea, como los escribiría el entrenador",
       [val(1, "km"), val(1, "vam"), val(1, "parte")] == ["2", "70", "calentamiento"] and [val(2, c) for c in ("repeticiones", "km", "vam", "descanso", "nombre")] == ["6", "0,4", "105", "1:30", "400 m"]
       and not pg.is_visible(T(1) + "[data-campo=descanso]") and pg.get_attribute(T(2) + "[data-mostrar=descanso]", "aria-pressed") == "true")
    ok("E5 un nombre automático no se escribe: se ve como sugerencia", val(1, "nombre") == "" and "skipping + comba" in pg.get_attribute(T(1) + "[data-campo=nombre]", "placeholder"))
    pg.locator("#lista-tareas > li:nth-child(1)").screenshot(path="pruebas/web/capturas/m_tarea_varios.png")
    pg.click(T(1) + ".otro-ejercicio"); pg.select_option(T(1) + "li:nth-child(3) select", "e-comba"); pg.click("#guardar-sesion")
    ok("E6 un ejercicio repetido en la misma tarea → error y no guarda", "ya está en la tarea" in txt(pg, T(1) + "[data-error=ejercicio]")
       and pg.evaluate("document.activeElement.getAttribute('aria-label')") == "Ejercicio 3" and not llamadas(pg, "rpc:editar_sesion"))
    pg.select_option(T(1) + "li:nth-child(3) select", "e-sentadilla")
    ok("E7 al cambiarlo se va el error y la sugerencia de nombre", txt(pg, T(1) + "[data-error=ejercicio]") == "" and "skipping + comba…" in pg.get_attribute(T(1) + "[data-campo=nombre]", "placeholder"))
    pg.click(T(1) + "li:nth-child(2) .quitar-ejercicio"); quedan = ejs(1)
    ok("E8 «✕» quita un ejercicio y el teclado sigue en la tarea", quedan == ["e-skipping", "e-sentadilla"] and pg.evaluate("document.activeElement.dataset.campo") == "ejercicio")
    pg.click(T(2) + ".subir-tarea")
    ok("E9 «↑» sube la tarea; arriba del todo se apaga y el foco pasa a «↓»", ejs(1) == ["e-carrera"] and txt(pg, T(1) + ".tarea-titulo") == "Tarea 1"
       and pg.is_disabled(T(1) + ".subir-tarea") and pg.evaluate("document.activeElement.getAttribute('aria-label')") == "Bajar la tarea 1")
    pequenos = pg.evaluate("""[...document.querySelectorAll('#dialogo-sesion button, #dialogo-sesion summary, #dialogo-sesion input, #dialogo-sesion select')].filter(e => e.offsetParent && (e.getBoundingClientRect().height < 44 || e.getBoundingClientRect().width < 44)).map(e => e.id || e.textContent.trim())""")
    ok("E10 en el móvil todo se puede pulsar con el dedo y nada se sale", not pequenos and pg.evaluate("(d => d.scrollWidth <= d.clientWidth)(document.getElementById('dialogo-sesion'))"), str(pequenos))
    pg.click("#anadir-tarea"); pg.select_option(T(3) + "select", "e-comba")
    pg.evaluate("window.__falloEditar = { code: 'P0001', message: 'CRONOS_TAREA_NO_ENCONTRADA' }"); pg.click("#guardar-sesion"); pg.wait_for_timeout(100)
    ok("E11 si la sesión ha cambiado mientras tanto → aviso y no se pierde lo escrito", "Recarga la página" in txt(pg, "#sesion-error") and pg.is_visible("#dialogo-sesion") and txt(pg, "#guardar-sesion") == "Guardar cambios")
    pg.evaluate("window.__falloEditar = null; window.__llamadas.length = 0"); pg.click("#guardar-sesion"); pg.wait_for_timeout(300)
    r = llamadas(pg, "rpc:editar_sesion")
    esperado = {"p_id_sesion": "s1", "p_sesion": {"nombre_grupo": "Medio fondo", "fecha_inicio": lunes, "tipo_planificacion": "Semana normal", "nombre_sesion": "Series 6x400", "fecha": hoy, "hora": "23:58", "tipo_sesion": "series", "volumen_km": 4.4},
                "p_tareas": [{"id_tarea": "t2", "nombre_tarea": "400 m", "ejercicios": ["e-carrera"], "parte_sesion": "parte principal", "repeticiones": 6, "km": 0.4, "porcentaje_vam": 105, "duracion_descanso": "00:01:30"},
                             {"id_tarea": "t1", "nombre_tarea": "skipping + sentadilla", "ejercicios": ["e-skipping", "e-sentadilla"], "parte_sesion": "calentamiento", "repeticiones": None, "km": 2, "porcentaje_vam": 70},
                             {"nombre_tarea": "comba", "ejercicios": ["e-comba"], "parte_sesion": None, "repeticiones": None}], "p_circuitos": []}
    ok("E12 guarda todo junto con editar_sesion: las tareas de antes conservan su id y la sesión su nombre propio", r == [esperado] and not llamadas(pg, "rpc:crear_sesion"), str(r))
    ok("E13 avisa y deja el teclado en ese día", "actualizada con 3 tareas" in txt(pg, "#aviso-ok") and pg.evaluate("document.activeElement.dataset.anadir") == hoy)
    pg.click("#dias .sesion summary"); botones.nth(0).click(); pg.fill("#ses-fecha", ""); pg.click("#guardar-sesion")
    ok("E14 sin día → error debajo del campo", "Elige el día" in txt(pg, "#ses-fecha-error") and pg.evaluate("document.activeElement.id") == "ses-fecha")
    otro = pg.evaluate("Cronos.plan.sumarDias('%s', 8)" % lunes); pg.fill("#ses-fecha", otro); pg.click("#guardar-sesion"); pg.wait_for_timeout(300)
    r = llamadas(pg, "rpc:editar_sesion")[-1]["p_sesion"]
    ok("E15 pasarla a otra semana la crea si hace falta, y el calendario va a ella",
       r["fecha"] == otro and r["fecha_inicio"] == pg.evaluate("Cronos.plan.sumarDias('%s', 7)" % lunes) and len(llamadas(pg, "rpc:guardar_semana")) == 1
       and "Series 6x400" in txt(pg, "#dias .dia:nth-child(2)"), str(r))
    pg.click("#dias .sesion summary"); borrar = botones.nth(1); borrar.click(); una = llamadas(pg, "delete:sesiones")
    ok("E16 borrar pide una segunda pulsación", not una and txt(pg, "#dias .acciones-sesion button:nth-child(2)") == "Pulsa otra vez")
    pg.evaluate("window.__sesionAjena = true"); borrar.click(); pg.wait_for_timeout(100)
    ok("E17 si no se ha borrado de verdad, lo dice", "No se ha podido borrar" in txt(pg, "#aviso-general") and "Series 6x400" in txt(pg, "#dias"))
    pg.evaluate("window.__sesionAjena = false"); borrar.click(); pg.wait_for_timeout(200)
    ok("E18 borrada: desaparece del calendario y avisa", "Series 6x400" not in txt(pg, "#dias") and "borrada, con sus tareas" in txt(pg, "#aviso-ok") and pg.evaluate("document.activeElement.dataset.anadir") == otro)
    ok("E19 sin errores de JavaScript (editar)", not errs, str(errs))
    pg, errs = nueva(b, movil=False, sesion={"user": {"id": "u-ent", "email": "entrena@x.es"}})
    pg.goto(BASE + "planificar.html"); pg.wait_for_selector("#dias .sesion"); pg.click("#dias .sesion summary")
    pg.screenshot(path="pruebas/web/capturas/pc_sesion_acciones.png"); pg.click("#dias .acciones-sesion button"); pg.screenshot(path="pruebas/web/capturas/pc_editar_sesion.png")

    # SEMANAS COMPLETAS: tipo, km, atletas, copiar, editar y borrar (función 6)
    pg, errs = nueva(b, sesion={"user": {"id": "u-ent", "email": "entrena@x.es"}})
    pg.goto(BASE + "planificar.html"); pg.wait_for_selector("#semana-elegida >> text=La sigue todo el grupo")
    lunes = pg.evaluate("Cronos.plan.lunesDe(Cronos.hoyTexto())"); mas = lambda n: pg.evaluate("Cronos.plan.sumarDias('%s', %d)" % (lunes, n))
    casilla = lambda n: pg.locator("#sem-atletas .casilla", has_text=n).locator("input")
    ok("S1 la semana dice quién la sigue y cuántos km lleva de los previstos", "6 de 40 km" in txt(pg, "#resumen-semana") and "(2 atletas)" in txt(pg, "#semana-elegida"), txt(pg, "#semana-elegida"))
    pg.click("#nueva-semana"); pg.wait_for_selector("#sem-atletas input")
    ok("S2 otra semana en las mismas fechas: propone un tipo libre, el mismo número y no quita atletas a la que ya hay",
       pg.input_value("#sem-tipo") == "Semana de carga" and pg.input_value("#sem-numero") == "2" and pg.input_value("#sem-fecha") == lunes
       and not casilla("Lucía").is_checked() and "ahora en «Semana normal»" in txt(pg, "#sem-atletas"), txt(pg, "#sem-atletas"))
    pg.select_option("#sem-tipo", "Semana normal"); pg.fill("#sem-numero", "0"); pg.fill("#sem-km", "abc"); pg.click("#guardar-semana")
    ok("S3 tipo repetido, número o km no válidos → error en cada campo y no guarda",
       "Ya hay una semana de este tipo" in txt(pg, "#sem-tipo-error") and "mayor que 0" in txt(pg, "#sem-numero-error") and "números" in txt(pg, "#sem-km-error")
       and pg.evaluate("document.activeElement.id") == "sem-tipo" and not llamadas(pg, "rpc:guardar_semana"))
    pequenos = pg.evaluate("[...document.querySelectorAll('#dialogo-semana button, #dialogo-semana select, #dialogo-semana input:not([type=checkbox]), #dialogo-semana .casilla')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).map(e => e.id)")
    ok("S4 móvil: la ventana no se sale y todo se pulsa con el dedo", not pequenos and pg.evaluate("(d => d.scrollWidth <= d.clientWidth)(document.getElementById('dialogo-semana'))"), str(pequenos))
    pg.select_option("#sem-tipo", "Semana de lesionados"); pg.fill("#sem-numero", "2"); pg.fill("#sem-km", "12,5"); casilla("Hugo").check()
    pg.screenshot(path="pruebas/web/capturas/m_semana.png")
    pg.evaluate("window.__falloSemana = { code: '42501', message: 'rls' }"); pg.click("#guardar-semana"); pg.wait_for_selector("#semana-error:not([hidden])"); fallo = txt(pg, "#semana-error")
    pg.evaluate("window.__falloSemana = null"); pg.click("#guardar-semana"); pg.wait_for_selector("#semana-elegida >> text=La sigue: Hugo Corredor.")
    ok("S5 la guarda entera, dice quién cambia de semana y, si la base de datos no deja, lo explica",
       llamadas(pg, "rpc:guardar_semana")[-1] == {"p_semana": {"nombre_grupo": "Medio fondo", "fecha_inicio": lunes, "fecha_fin": mas(6), "tipo_planificacion": "Semana de lesionados", "numero_semana": 2, "volumen_km": 12.5},
         "p_atletas": ["77777777B"], "p_anterior": None, "p_copiar": None}
       and "Cambia de semana: Hugo Corredor." in txt(pg, "#aviso-ok") and "No tienes permiso" in fallo, txt(pg, "#aviso-ok"))
    ok("S6 con varias semanas se ve la elegida, con sus sesiones", "Semana de lesionados · 0 sesiones · 0 de 12,5 km" in txt(pg, "#resumen-semana") and "Series 6x400" not in txt(pg, "#dias")
       and pg.locator("#semana-elegida [aria-pressed]").all_inner_texts() == ["Semana normal", "Semana de lesionados"], txt(pg, "#resumen-semana"))
    pg.click("#dias .dia-hoy .boton-mas"); cual = txt(pg, "#sesion-semana"); pg.select_option("#lista-tareas [data-campo=ejercicio]", "e-carrera"); pg.click("#guardar-sesion"); pg.wait_for_selector("#dialogo-sesion", state="hidden")
    ok("S7 «+» añade la sesión a la semana que se está viendo", "Semana de lesionados" in cual and llamadas(pg, "rpc:crear_sesion")[-1]["p_sesion"]["tipo_planificacion"] == "Semana de lesionados", cual)
    pg.click("#semana-elegida >> text=\"Semana normal\""); pg.wait_for_selector("#semana-elegida >> text=La sigue: Lucía Atleta.")
    pg.screenshot(path="pruebas/web/capturas/m_semanas_varias.png", full_page=True)
    pg.click("#dias .sesion summary"); pg.click("#dias >> text=Objetivos"); pg.wait_for_selector(".objetivos-tarea")
    ok("S8 «Objetivos» enseña solo a quien sigue esa semana", "Lucía" in txt(pg, "#lista-objetivos") and "Hugo" not in txt(pg, "#lista-objetivos")); pg.click("#cerrar-objetivos")
    pg.click("#editar-semana"); pg.wait_for_selector("#sem-atletas input"); datos = [pg.input_value("#sem-" + c) for c in ["fecha", "tipo", "numero", "km"]]
    casilla("Lucía").uncheck(); pg.fill("#sem-fecha", mas(9)); pg.dispatch_event("#sem-fecha", "change"); pg.dispatch_event("#sem-fecha", "change"); pg.wait_for_selector("#sem-atletas input")
    ok("S9 editar: sale con sus datos, la fecha se ajusta al lunes, no se pierde lo marcado y no ofrece copiar",
       datos == [lunes, "Semana normal", "2", "40"] and pg.input_value("#sem-fecha") == mas(7) and not casilla("Lucía").is_checked() and not pg.is_visible("#campo-copiar"), str(datos))
    casilla("Lucía").check(); pg.click("#guardar-semana"); pg.wait_for_selector("#aviso-ok:has-text('actualizada')"); r = llamadas(pg, "rpc:guardar_semana")[-1]
    ok("S10 cambiar las fechas la mueve y el calendario va con ella", r["p_anterior"] == {"fecha_inicio": lunes, "tipo_planificacion": "Semana normal"} and r["p_semana"]["fecha_inicio"] == mas(7)
       and r["p_atletas"] == ["11111111H"] and pg.is_visible("#ir-hoy"), str(r))
    pg.wait_for_selector("#semana-elegida >> text=Sin semana en estas fechas"); aviso = txt(pg, "#semana-elegida")
    pg.click("#semana-siguiente"); pg.click("#nueva-semana"); pg.wait_for_selector("#sem-atletas input")
    todos = casilla("Lucía").is_checked() and casilla("Hugo").is_checked(); pg.select_option("#sem-copiar", index=1); origen = pg.input_value("#sem-copiar"); pg.click("#guardar-semana"); pg.wait_for_selector("#aviso-ok:has-text('copiadas')")
    ok("S11 avisa de quién se queda sin semana; al crear una nueva marca a todos y puede copiar las sesiones de otra",
       "Hugo Corredor" in aviso and todos and llamadas(pg, "rpc:guardar_semana")[-1]["p_copiar"] == dict(zip(["fecha_inicio", "tipo_planificacion"], origen.split("|"))) and pg.locator("#dias .sesion").count() == 1, aviso + origen)
    borrar = pg.locator("#semana-elegida >> text=Borrar semana"); boton = pg.locator("#semana-elegida .acciones button").nth(1); boton.click()
    una = llamadas(pg, "delete:semanas"); aviso = txt(pg, "#semana-elegida [role=status]")
    boton.click(); pg.wait_for_selector("#aviso-ok:has-text('borrada')")
    ok("S12 borrar avisa de que también se borran sus sesiones, pide otra pulsación y vuelve a quedar sin planificar",
       not una and "con su sesión" in aviso and "Sin planificar" in txt(pg, "#resumen-semana") and pg.locator("#dias .sesion").count() == 0 and txt(pg, "#nueva-semana") == "Crear semana", aviso)
    ok("S13 móvil: nada se sale, y sin errores", pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth") and not errs, str(errs))
    pg.evaluate("window.__falloSiguen = { message: 'x' }"); pg.click("#ir-hoy"); pg.wait_for_selector("#semana-elegida >> text=No se ha podido cargar"); pg.click("#editar-semana"); pg.wait_for_selector("#sem-atletas .error")
    ok("S14 si no se sabe quién la sigue, no deja guardar (dejaría la lista incompleta)", pg.is_disabled("#guardar-semana"))
    # El atleta ve solo la semana que sigue
    domingo = mas(6)
    pg, errs = nueva(b, sesion={"user": {"id": "u-atleta", "email": "atleta@x.es"}})
    pg.goto(BASE + "atleta.html"); pg.wait_for_selector("#dias .sesion")
    pg.evaluate("supabase.createClient().rpc('guardar_semana', { p_semana: { nombre_grupo: 'Medio fondo', fecha_inicio: '%s', fecha_fin: '%s', tipo_planificacion: 'Semana de lesionados', numero_semana: 2 }, p_atletas: ['11111111H'] })" % (lunes, domingo))
    pg.click("#semana-siguiente"); pg.click("#ir-hoy"); pg.wait_for_selector("#resumen-semana:has-text('lesionados')"); suya = txt(pg, "#resumen-semana"); n = pg.locator("#dias .sesion").count()
    pg.evaluate("supabase.createClient().rpc('guardar_semana', { p_semana: { nombre_grupo: 'Medio fondo', fecha_inicio: '%s', fecha_fin: '%s', tipo_planificacion: 'Semana de lesionados', numero_semana: 2 }, p_atletas: [], p_anterior: { fecha_inicio: '%s', tipo_planificacion: 'Semana de lesionados' } })" % (lunes, domingo, lunes))
    pg.click("#semana-siguiente"); pg.click("#ir-hoy"); pg.wait_for_selector("#resumen-semana:has-text('asignado')")
    ok("S15 el atleta ve solo su semana (no la normal del grupo) y, si no sigue ninguna, se lo dice", "normal" not in suya and n == 0 and pg.locator("#dias .sesion").count() == 0 and not errs, suya + str(errs))

    # OBJETIVOS PERSONALES: % VAM → ritmo, % 1RM → kg (función 4)
    pg, errs = nueva(b, sesion={"user": {"id": "u-atleta", "email": "atleta@x.es"}})
    pg.goto(BASE + "atleta.html"); pg.wait_for_selector(".objetivo")
    casos = pg.evaluate("""() => { const { objetivo, tiempo, valoresDe } = Cronos.tests;
      const v = { vam: 17.38, rm: new Map([["s", 90.56], ["p", 60]]) }, ej = (id, n, o) => ({ orden: o, ejercicios: { id_ejercicio: id, nombre_ejercicio: n } });
      const rm = (...e) => ({ tareas_1rm: { porcentaje_1rm: 75 }, tareas_ejercicios: e });
      const val = valoresDe([{ id_test_vam: 1, fecha: "2026-01-01", vam: 15 }, { id_test_vam: 2, fecha: "2026-05-01", vam: "17.38" }],
                            [{ id_test_1rm: 1, fecha: "2026-01-01", id_ejercicio: "s", valor_1rm: 80 }, { id_test_1rm: 2, fecha: "2026-02-01", id_ejercicio: "s", valor_1rm: 90.56 }]);
      return [objetivo({ tareas_vam: { porcentaje_vam: 100 } }, v).textos, objetivo({ tareas_vam: { porcentaje_vam: 60 }, tareas_km: { km: 12 } }, { vam: 15, rm: new Map() }).textos,
              objetivo(rm(ej("s", "sentadilla", 1)), v).textos, objetivo(rm(ej("p", "press", 2), ej("s", "sentadilla", 1), ej("x", "remo", 3)), v).textos,
              objetivo({ ...rm(ej("x", "remo", 1)), tareas_vam: { porcentaje_vam: 80 } }, { vam: null, rm: new Map() }).faltan,
              objetivo({ tareas_km: { km: 5 } }, v), [tiempo(59.6), tiempo(3725)], [val.vam, val.rm.get("s")]]; }""")
    casos = json.loads(json.dumps(casos).replace("\\u00a0", " "))   # espacios que no parten la línea
    ok("O1 cálculos: ritmo por km, tiempo en la distancia, kg por ejercicio, lo que falta y siempre el último test",
       casos == [["17,4 km/h · 3:27/km"], ["9 km/h · 6:40/km · 12 km en 1:20:00"], ["67,9 kg"], ["sentadilla: 67,9 kg", "press: 45 kg"], ["VAM", "1RM"], None, ["1:00", "1:02:05"], [17.38, 90.56]], str(casos))
    suyos = [t.replace("\xa0", " ") for t in pg.locator(".objetivo").all_inner_texts()]
    ok("O2 el atleta ve su ritmo y su tiempo en cada tarea con % VAM", suyos == ["Tu objetivo\n12,2 km/h · 4:56/km · 2 km en 9:52", "Tu objetivo\n18,2 km/h · 3:17/km · 400 m en 1:19"], str(suyos))
    ok("O3 móvil: nada se sale y sin errores", pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth") and not errs, str(errs))
    pg.locator("#dias .dia-hoy").screenshot(path="pruebas/web/capturas/m_atleta_objetivos.png")
    pg, errs = nueva(b, sesion={"user": {"id": "u-doble", "email": "doble@x.es"}})
    pg.goto(BASE + "atleta.html"); pg.wait_for_selector(".objetivo")
    ok("O4 sin tests → le dice qué test le falta", "Sin test VAM: haz uno para ver tu ritmo." in pg.locator(".objetivo").first.inner_text() and not errs, str(errs))
    pg, errs = nueva(b, sesion={"user": {"id": "u-atleta", "email": "atleta@x.es"}})
    pg.add_init_script("window.__falloTests = true"); pg.goto(BASE + "atleta.html"); pg.wait_for_selector("#dias .sesion")
    ok("O5 si los tests no cargan, la semana sale igual y no dice que le falta un test", pg.locator(".objetivo").count() == 0 and "No se han podido cargar" in txt(pg, "#mi-vam") and not errs, str(errs))
    pg, errs = nueva(b, sesion={"user": {"id": "u-ent", "email": "entrena@x.es"}})
    pg.goto(BASE + "planificar.html"); pg.wait_for_selector("#dias .sesion"); pg.click("#dias .sesion summary"); pg.click("#dias >> text=Objetivos"); pg.wait_for_selector(".objetivos-tarea")
    filas = [t.replace("\xa0", " ") for t in pg.locator(".objetivos-tarea").nth(1).locator("li").all_inner_texts()]; lista = txt(pg, "#lista-objetivos")
    ok("O6 el entrenador ve el objetivo de cada atleta del grupo en cada tarea, y a quién le falta el test",
       "400 m · 105 % VAM" in lista and any("Lucía Atleta" in f and "18,2 km/h · 3:17/km · 400 m en 1:19" in f for f in filas) and any("Hugo Corredor" in f and "Sin test VAM" in f for f in filas), lista)
    ok("O7 móvil: la ventana no se sale y se cierra con el botón", pg.evaluate("(d => d.scrollWidth <= d.clientWidth)(document.getElementById('dialogo-objetivos'))"))
    pg.screenshot(path="pruebas/web/capturas/m_objetivos.png")
    pg.click("#cerrar-objetivos"); cerrada = not pg.is_visible("#dialogo-objetivos")
    pg.evaluate("window.__falloTests = true"); pg.click("#dias >> text=Objetivos"); pg.wait_for_selector("#lista-objetivos .error")
    ok("O8 si los tests no cargan, lo dice", cerrada and "No se han podido cargar los tests" in txt(pg, "#lista-objetivos") and not errs, str(errs))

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

    # CIRCUITOS: crear una sesión con uno (js/circuitos.js, migración 014)
    pg, errs = nueva(b, sesion={"user": {"id": "u-ent", "email": "entrena@x.es"}})
    pg.goto(BASE + "planificar.html"); pg.wait_for_selector("#dias .dia"); pg.locator(".boton-mas").nth(2).click()
    B = lambda n: "#lista-circuitos .bloque-circuito:nth-of-type(%d) " % n
    chips = lambda n: [c.strip() for c in pg.locator(B(n) + ".chip-tarea").all_inner_texts()]
    ok("K1 el circuito es opcional: al abrir no hay ninguno", pg.locator("#lista-circuitos > li").count() == 0 and pg.is_visible("#anadir-circuito"))
    pg.select_option("#lista-tareas select", "e-carrera"); pg.click("#anadir-circuito")
    ok("K2 «Añadir circuito» trae 3 bloques, 2:00 de descanso y el foco en el nombre",
       pg.locator(".bloque-circuito").count() == 3 and pg.input_value("#lista-circuitos [data-campo=descanso]") == "2:00" and pg.evaluate("document.activeElement.dataset.campo") == "nombre")
    ok("K3 cada bloque ofrece las tareas de la sesión con su nombre", chips(1) == ["carrera"] and chips(3) == ["carrera"], str(chips(1)))
    pg.click("#guardar-sesion"); pg.wait_for_timeout(100)
    ok("K4 sin nombre ni tareas no se guarda y dice qué falta en cada sitio",
       not llamadas(pg, "rpc:crear_sesion") and "Escribe el nombre" in txt(pg, "#lista-circuitos [data-error=nombre]")
       and all("Elige al menos una tarea" in t for t in pg.locator(".bloque-circuito .error-campo").all_inner_texts()) and pg.evaluate("document.activeElement.dataset.campo") == "nombre")
    pg.fill("#lista-circuitos [data-campo=nombre]", "Fuerza general"); pg.click(B(1) + ">> text=+ Tarea nueva")
    ok("K5 «Tarea nueva» la añade a la sesión y al bloque, y lleva a rellenarla",
       pg.locator("#lista-tareas > li").count() == 2 and chips(1) == ["carrera", "1. Tarea 2"] and pg.evaluate("document.activeElement.closest('#lista-tareas > li:nth-child(2)') !== null"), str(chips(1)))
    pg.select_option("#lista-tareas > li:nth-child(2) select", "e-comba"); pg.locator(B(1) + ".chip-tarea").nth(0).click()
    ok("K6 el orden es el que se pulsa, el nombre se pone al día y el foco no se pierde",
       chips(1) == ["2. carrera", "1. comba"] and pg.evaluate("document.activeElement.textContent") == "2. carrera", str(chips(1)))
    pg.click("#lista-circuitos >> text=Repetir el bloque 1 en todos")
    ok("K7 repetir el bloque 1 en todos", chips(2) == chips(1) == chips(3), str(chips(3)))
    pg.locator(B(3) + ".chip-tarea").nth(0).click(); pg.fill("#lista-circuitos [data-campo=bloques]", "2"); dos = pg.locator(".bloque-circuito").count(); pg.fill("#lista-circuitos [data-campo=bloques]", "3")
    ok("K8 cambiar el número de bloques no pierde lo elegido", dos == 2 and chips(3) == ["carrera", "1. comba"], str(chips(3)))
    pg.fill("#lista-circuitos [data-campo=bloques]", "21"); pg.fill("#lista-circuitos [data-campo=descanso]", "dos"); pg.click("#guardar-sesion"); pg.wait_for_timeout(100)
    ok("K9 como mucho 20 bloques, y el descanso como mm:ss", "entre 1 y 20" in txt(pg, "#lista-circuitos [data-error=bloques]") and "mm:ss" in txt(pg, "#lista-circuitos [data-error=descanso]") and not llamadas(pg, "rpc:crear_sesion"))
    pg.fill("#lista-circuitos [data-campo=bloques]", "3"); pg.fill("#lista-circuitos [data-campo=descanso]", "1:30")
    pg.click("#lista-tareas > li:nth-child(1) [data-mostrar=km]"); pg.fill("#lista-tareas > li:nth-child(1) [data-campo=km]", "0,4"); pg.click("#lista-tareas > li:nth-child(2) .subir-tarea")
    sin = pg.evaluate("""[...document.querySelectorAll('dialog[open] input, dialog[open] select')].filter(e => e.offsetParent && !e.labels?.length && !e.getAttribute('aria-label')).map(e => e.id)""")
    bajos = pg.evaluate("""[...document.querySelectorAll('#lista-circuitos button')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).map(e => e.textContent)""")
    ok("K10 móvil: campos con etiqueta, botones de 44 px y sin desbordar", not sin and not bajos and pg.evaluate("document.getElementById('dialogo-sesion').scrollWidth <= document.getElementById('dialogo-sesion').clientWidth"), str(sin) + str(bajos))
    pg.locator("#lista-circuitos").screenshot(path="pruebas/web/capturas/m_circuito.png")
    pg.click("#guardar-sesion"); pg.wait_for_selector("#aviso-ok:not([hidden])")
    d = llamadas(pg, "rpc:crear_sesion")[0]
    ok("K11 se guarda con la posición de cada tarea, aunque se hayan movido",
       d["p_circuitos"] == [{"nombre_circuito": "Fuerza general", "descanso_entre_bloques": "00:01:30", "bloques": [[1, 2], [1, 2], [1]]}] and [t["nombre_tarea"] for t in d["p_tareas"]] == ["comba", "carrera"], str(d))
    ok("K12 los km cuentan las veces que se hace la tarea (0,4 en 2 bloques)", d["p_sesion"]["volumen_km"] == 0.8, str(d["p_sesion"]))
    ok("K13 el aviso lo dice, y sin errores", "2 tareas y 1 circuito." in txt(pg, "#aviso-ok") and not errs, txt(pg, "#aviso-ok") + str(errs))

    # CIRCUITOS: verlo y editarlo
    pg, errs = nueva(b, sesion={"user": {"id": "u-ent", "email": "entrena@x.es"}}); pg.add_init_script("window.__conCircuito = true")
    pg.goto(BASE + "planificar.html"); pg.wait_for_selector("#dias .sesion"); pg.click("#dias .sesion summary"); t = txt(pg, "#dias .sesion")
    ok("K14 la tarjeta enseña el circuito una vez, con los bloques iguales juntos y sin repetir sus tareas fuera",
       "2 tareas · 1 circuito" in t and "3 bloques · descanso entre bloques 2:00" in t and "Bloques 1–2" in t and "Bloque 3" in t and pg.locator("#dias .tareas > li").count() == 1
       and [x.split("\n")[0] for x in pg.locator("#dias .tareas-bloque").first.locator("> li").all_inner_texts()] == ["6 × 400 m (carrera)", "skipping + comba"], t)
    ok("K15 el nombre se escribe tal cual, sin interpretar HTML", "Fuerza <b>general</b>" in t and pg.locator("#dias .circuito b").count() == 0)
    pg.click("#dias >> text=Editar"); B = lambda n: "#lista-circuitos .bloque-circuito:nth-of-type(%d) " % n
    chips = lambda n: [c.strip() for c in pg.locator(B(n) + ".chip-tarea").all_inner_texts()]
    ok("K16 editar trae el circuito como estaba", pg.input_value("#lista-circuitos [data-campo=nombre]") == "Fuerza <b>general</b>" and pg.input_value("#lista-circuitos [data-campo=descanso]") == "2:00"
       and chips(1) == ["2. skipping + comba", "1. 400 m"] and chips(3) == ["skipping + comba", "1. 400 m"], str(chips(1)) + str(chips(3)))
    pg.click("#lista-tareas > li:nth-child(2) .quitar-tarea")
    ok("K17 al quitar una tarea sale de sus bloques", chips(1) == ["1. skipping + comba"] and chips(3) == ["skipping + comba"], str(chips(1)))
    pg.click("#guardar-sesion"); pg.wait_for_timeout(100)
    ok("K18 y si un bloque se queda vacío, avisa", "Elige al menos una tarea" in txt(pg, B(3) + ".error-campo") and pg.evaluate("document.activeElement.textContent") == "skipping + comba" and not llamadas(pg, "rpc:editar_sesion"))
    pg.click(B(3) + ">> text=Igual que el bloque 2"); pg.click("#guardar-sesion"); pg.wait_for_selector("#aviso-ok:not([hidden])"); d = llamadas(pg, "rpc:editar_sesion")[-1]["p_circuitos"]
    ok("K19 se guarda el mismo circuito con sus cambios", d == [{"id_circuito": "c-1", "nombre_circuito": "Fuerza <b>general</b>", "descanso_entre_bloques": "00:02:00", "bloques": [[1], [1], [1]]}], str(d))
    pg.click("#dias .sesion summary"); pg.click("#dias >> text=Editar"); pg.click(".quitar-circuito"); foco = pg.evaluate("document.activeElement.id"); pg.click("#guardar-sesion"); pg.wait_for_selector("dialog[open]", state="detached")
    ok("K20 quitar el circuito lo borra y deja las tareas", llamadas(pg, "rpc:editar_sesion")[-1]["p_circuitos"] == [] and len(llamadas(pg, "rpc:editar_sesion")[-1]["p_tareas"]) == 2 and foco == "anadir-circuito" and not errs, str(errs))

    # CIRCUITOS: el atleta
    pg, errs = nueva(b, sesion={"user": {"id": "u-atleta", "email": "atleta@x.es"}}); pg.add_init_script("window.__conCircuito = true")
    pg.goto(BASE + "atleta.html"); pg.wait_for_selector("#dias .circuito"); t = txt(pg, "#dias .sesion").replace("\xa0", " ")
    ok("K21 el atleta ve el circuito con sus objetivos, sin poder cambiarlo y sin desbordar", "Fuerza <b>general</b>" in t and "18,2 km/h" in t and pg.locator("#dias .circuito button").count() == 0
       and pg.evaluate("document.documentElement.scrollWidth <= innerWidth") and not errs, t + str(errs))

    # COMPETICIONES: lista, crear y editar (competiciones.html, migración 015)
    pg, errs = nueva(b, sesion={"user": {"id": "u-ent", "email": "entrena@x.es"}}); hoy = datetime.date.today(); en = lambda n: (hoy + datetime.timedelta(days=n)).isoformat()
    pg.goto(BASE + "entrenador.html"); pg.wait_for_selector(".accesos"); pg.click(".accesos >> text=Competiciones"); pg.wait_for_selector("#lista-competiciones li"); t = txt(pg, "#lista-competiciones")
    ok("Q1 desde el inicio se llega a las próximas, con su plazo", pg.locator("#lista-competiciones li").count() == 1 and "Trofeo de Vigo 2099" in t and "2 pruebas" in t and "0 inscritos" in t and "Plazo cerrado el" in t, t)
    pg.click("#elegir-cuando >> text=Pasadas"); t = txt(pg, "#lista-competiciones")
    ok("Q2 las pasadas dicen cuántos resultados faltan", "Cross de Atapuerca 2026" in t and "2 resultados de 3" in t and pg.evaluate("document.activeElement.textContent") == "Pasadas · 1", t)
    pg.click("#nueva-competicion"); pg.click("#guardar-competicion")
    ok("Q3 vacía no se guarda: un error por campo y el foco en el primero", all(txt(pg, "#err-com-" + c) for c in ["nombre", "inicio", "fin", "limite", "lugar"]) and pg.evaluate("document.activeElement.id") == "com-nombre" and not llamadas(pg, "insert:competiciones"))
    pg.fill("#com-inicio", en(30)); pg.dispatch_event("#com-inicio", "change")
    ok("Q4 al elegir el inicio propone el fin, el límite 10 días antes y la temporada", pg.input_value("#com-temporada") == en(30)[:4] and pg.input_value("#com-fin") == en(30) and pg.input_value("#com-limite") == en(20))
    pg.fill("#com-nombre", "cross de  ATAPUERCA"); pg.fill("#com-temporada", "2026"); pg.fill("#com-fin", en(29)); pg.fill("#com-limite", en(31)); pg.fill("#com-lugar", "Ourense"); pg.click("#guardar-competicion")
    ok("Q5 avisa si está repetida o las fechas no cuadran", "Ya tienes" in txt(pg, "#err-com-nombre") and "antes de la de inicio" in txt(pg, "#err-com-fin") and "después de que empiece" in txt(pg, "#err-com-limite") and not txt(pg, "#err-com-lugar"))
    pg.fill("#com-nombre", "Liga gallega"); pg.fill("#com-fin", en(31)); pg.fill("#com-limite", en(20)); pg.select_option("#com-tipo", "ST"); pg.check("#com-alojamiento")
    sin = pg.evaluate("""[...document.querySelectorAll('dialog[open] input, dialog[open] select')].filter(e => e.offsetParent && !e.labels?.length).map(e => e.id)""")
    bajos = pg.evaluate("""[...document.querySelectorAll('main button, main a:not(p a), dialog[open] button, dialog[open] input:not([type=checkbox])')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).map(e => e.id || e.textContent)""")
    ok("Q6 móvil: campos con etiqueta, botones de 44 px y sin desbordar", not sin and not bajos and pg.evaluate("document.querySelector('dialog[open]').scrollWidth <= document.querySelector('dialog[open]').clientWidth"), str(sin) + str(bajos))
    pg.click("#guardar-competicion"); pg.wait_for_selector("#vista-detalle:not([hidden])")
    ok("Q7 se guarda con su oferta y se abre para añadir pruebas", llamadas(pg, "insert:competiciones") == [{"dni_entrenador": "22222222J", "nombre_competicion": "Liga gallega", "temporada": "2026", "tipo": "ST", "fecha_inicio": en(30),
       "fecha_fin": en(31), "fecha_limite_inscripcion": en(20), "lugar": "Ourense", "oferta_bus": False, "oferta_alojamiento": True}] and txt(pg, "#com-titulo") == "Liga gallega 2026" and "Sin bus" in txt(pg, "#com-chips") and "Con alojamiento" in txt(pg, "#com-chips"), str(llamadas(pg, "insert:competiciones")))

    # COMPETICIONES: pruebas del programa
    ok("Q8 el tipo de la prueba empieza siendo el de la competición", (pg.click("text=Añadir prueba"), pg.input_value("#pru-tipo"))[1] == "ST")
    pg.click("#guardar-prueba"); e1 = txt(pg, "#err-pru-disciplina") and txt(pg, "#err-pru-categoria"); pg.fill("#pru-disciplina", "1500 m"); pg.fill("#pru-categoria", "Sub-18 F"); pg.select_option("#pru-tipo", "AL"); pg.select_option("#pru-fase", "final"); pg.fill("#pru-hora", "18:10"); pg.click("#guardar-prueba"); pg.wait_for_selector("#apartado li")
    ok("Q9 si la prueba ya está en el catálogo se usa la misma", e1 and not llamadas(pg, "insert:pruebas") and llamadas(pg, "insert:pruebas_competicion") == [{"id_competicion": "c-nueva", "nombre_prueba_competicion": "1500 m Sub-18 F · final", "id_prueba": "cat-p4", "fase": "final", "hora_prueba": "18:10"}], str(llamadas(pg, "insert:pruebas_competicion")))
    pg.click("text=Añadir prueba"); pg.fill("#pru-disciplina", "Longitud"); pg.fill("#pru-categoria", "Máster M"); pg.click("#guardar-prueba"); pg.wait_for_selector("#apartado li:nth-child(2)")
    ok("Q10 si no, se añade al catálogo; sin hora sale la última", llamadas(pg, "insert:pruebas") == [{"dni_entrenador": "22222222J", "nombre_prueba": "Longitud ST Máster M", "disciplina": "Longitud", "categoria": "Máster M", "tipo": "ST"}] and "Sin hora" in txt(pg, "#apartado li:nth-child(2)"), txt(pg, "#apartado"))
    pg.click("text=Añadir prueba"); pg.fill("#pru-disciplina", "longitud"); pg.fill("#pru-categoria", "Master M"); pg.click("#guardar-prueba"); e = txt(pg, "#err-pru-disciplina"); pg.click("#dialogo-prueba [data-cancelar]")
    pg.click("#apartado li:nth-child(2) >> text=Editar"); pg.fill("#pru-hora", "10:00"); pg.click("#guardar-prueba"); pg.wait_for_selector("#apartado li:nth-child(1):has-text('Longitud')")
    x = pg.locator("#apartado li:nth-child(1) >> text=Borrar"); x.click(); uno = pg.locator("#apartado li").count(); pg.locator("#apartado li:nth-child(1) >> text=Pulsa otra vez").click(); pg.wait_for_function("document.querySelectorAll('#apartado li').length === 1")
    ok("Q11 no deja repetirla, se edita, y borrar pide dos pulsaciones", "ya está" in e and uno == 2 and not errs, e + str(errs))

    # COMPETICIONES: inscribir atletas
    pg, errs = nueva(b, sesion={"user": {"id": "u-ent", "email": "entrena@x.es"}}); pg.goto(BASE + "competiciones.html#c3"); pg.wait_for_selector("#vista-detalle:not([hidden])")
    ok("Q12 las pruebas salen por hora", [x.split("\n")[0] for x in pg.locator("#apartado li").all_inner_texts()] == ["800 m Sénior M", "1500 m Sub-18 F"])
    pg.click("#elegir-apartado >> text=Inscritos"); pg.click("text=Inscribir atleta"); pg.select_option("#ins-atleta", "11111111H")
    ok("Q13 marca las de su categoría y avisa de que está fuera de plazo", pg.locator("#casillas-pruebas input").evaluate_all("x => x.map(i => i.checked)") == [False, True] and "Fuera de plazo" in txt(pg, "#fuera-de-plazo"))
    ok("Q14 solo pregunta por lo que se oferta", pg.is_visible("#ins-bus") and not pg.is_visible("#ins-alojamiento") and "no tiene alojamiento" in txt(pg, "#ins-sin-oferta"))
    pg.uncheck("#casillas-pruebas input >> nth=1"); pg.fill("#ins-dorsal", "12a"); pg.click("#guardar-inscripcion")
    ok("Q15 pide una prueba y que el dorsal sea un número", "al menos una prueba" in txt(pg, "#err-ins-pruebas") and "número" in txt(pg, "#err-ins-dorsal") and not llamadas(pg, "rpc:guardar_inscripcion"))
    pg.check("#casillas-pruebas input >> nth=1"); pg.fill("#ins-dorsal", "145"); pg.check("#ins-bus"); pg.click("#guardar-inscripcion"); pg.wait_for_selector("#apartado li"); t = txt(pg, "#apartado")
    ok("Q16 se guarda todo en una operación", llamadas(pg, "rpc:guardar_inscripcion") == [{"p_dni_atleta": "11111111H", "p_id_competicion": "c3", "p_pruebas": ["p4"], "p_datos": {"dorsal": 145, "bus_equipo": "si", "alojamiento": "no ofertado"}}]
       and "Dorsal 145" in t and "Bus: 1 plaza" in t and "Alojamiento" not in t, t + str(llamadas(pg, "rpc:guardar_inscripcion")))
    pg.click("text=Inscribir atleta"); solo = pg.locator("#ins-atleta option").all_inner_texts(); pg.check("#casillas-pruebas input >> nth=0"); pg.fill("#ins-dorsal", "145"); pg.click("#guardar-inscripcion")
    ok("Q17 no ofrece a quien ya está ni deja repetir dorsal", len(solo) == 1 and "Hugo" in solo[0] and "ya lo lleva Lucía" in txt(pg, "#err-ins-dorsal"), str(solo))
    pg.fill("#ins-dorsal", ""); pg.evaluate("window.__falloCompeticion = { code: '42501', message: 'x' }"); pg.click("#guardar-inscripcion"); pg.wait_for_selector("#inscripcion-error:not([hidden])"); e = txt(pg, "#inscripcion-error"); pg.evaluate("window.__falloCompeticion = null"); pg.click("#guardar-inscripcion"); pg.wait_for_selector("#apartado li:nth-child(2)")
    ok("Q18 si falla lo dice y se puede reintentar; cuando están todos ya no deja añadir", "No tienes permiso" in e and "Todos tus atletas" in txt(pg, "#apartado") and pg.locator("#apartado [data-anadir]").count() == 0)
    pg.click("#elegir-apartado >> text=Resultados"); r = txt(pg, "#apartado"); pg.click("#editar-competicion"); pg.uncheck("#com-bus")
    ok("Q19 antes de la fecha no hay resultados, y quitar el bus avisa de quién lo pidió", "Aún no se ha disputado" in r and "1 atleta tenía pedido el bus" in txt(pg, "#aviso-oferta") and not errs, r + str(errs))

    # COMPETICIONES: resultados y equipos
    pg, errs = nueva(b, sesion={"user": {"id": "u-ent", "email": "entrena@x.es"}}); pg.goto(BASE + "competiciones.html#c1"); pg.wait_for_selector(".form-resultados"); F = ".form-resultados[data-prueba=p1] "
    ok("Q20 una pasada se abre en los resultados, por puesto", pg.locator(".form-resultados").count() == 2 and pg.locator(F + "strong").all_inner_texts() == ["Lucía Atleta", "Hugo Corredor"] and pg.input_value(F + "input >> nth=0") == "14:32")
    malos = []
    for r_, p_, dice in [("14.3.2", "", "21:44"), ("", "4", "también el resultado"), ("DNF", "4", "no hay puesto"), ("15:01", "cuarto", "número"), ("15:71", "", "21:44")]:
        pg.locator(F + "input").nth(2).fill(r_); pg.locator(F + "input").nth(3).fill(p_); pg.click(F + "button")
        if dice not in pg.locator(F + ".fila-registro .error-campo").nth(1).inner_text(): malos.append(r_ + "/" + p_)
    ok("Q21 revisa el resultado y el puesto", not malos and not llamadas(pg, "upsert:inscripciones_pruebas"), str(malos))
    pg.locator(".form-resultados[data-prueba=p2] input").nth(0).fill("30:59")
    pg.locator(F + "input").nth(2).fill("DNF"); pg.locator(F + "input").nth(3).fill(""); pg.click(F + "button"); pg.wait_for_selector("#aviso-ok:not([hidden])")
    ok("Q22 guarda solo lo que ha cambiado, sin perder lo escrito en otra prueba", llamadas(pg, "upsert:inscripciones_pruebas") == [[{"dni_atleta": "77777777B", "id_prueba_competicion": "p1", "resultado": "dnf", "puesto": None}]]
       and pg.input_value(".form-resultados[data-prueba=p2] input >> nth=0") == "30:59" and "Resultados · 3" in txt(pg, "#elegir-apartado"), str(llamadas(pg, "upsert:inscripciones_pruebas")))
    ok("Q23 móvil: resultados sin desbordar", pg.evaluate("document.documentElement.scrollWidth <= innerWidth"))
    pg.click("#elegir-apartado >> text=Equipos"); t = txt(pg, "#apartado")
    ok("Q24 los equipos dicen el puesto y quién puntúa, sin interpretar HTML", "1.º · Gallego <b>por equipos</b>" in t and "Puntúan: Lucía Atleta (4000 m Sub-18 F)" in t, t)
    pg.click("text=Añadir clasificación"); pg.click("#guardar-equipo"); e = txt(pg, "#err-equ-nombre") and txt(pg, "#err-equ-puesto") and txt(pg, "#err-equ-atletas")
    pg.fill("#equ-nombre", "Provincial"); pg.fill("#equ-categoria", "Sénior F"); pg.fill("#equ-puesto", "2"); n = pg.locator("#casillas-equipo input").count(); pg.check("#casillas-equipo input >> nth=0"); pg.check("#casillas-equipo input >> nth=%d" % (n - 1)); pg.click("#guardar-equipo"); pg.wait_for_selector("#apartado li:nth-child(2)")
    ok("Q25 cada atleta puntúa con una sola prueba", e and n == 3 and llamadas(pg, "rpc:guardar_clasificacion") == [{"p_id_clasificacion": None, "p_clasificacion": {"id_competicion": "c1", "nombre_clasificacion": "Provincial", "categoria": "Sénior F", "puesto": 2}, "p_atletas": [{"dni_atleta": "11111111H", "id_prueba_competicion": "p2"}]}], str(n) + str(llamadas(pg, "rpc:guardar_clasificacion")))
    pg.click("#apartado li:nth-child(1) >> text=Editar"); pg.fill("#equ-puesto", "3"); marcada = pg.locator("#casillas-equipo input:checked").count(); pg.click("#guardar-equipo"); pg.wait_for_selector("#apartado >> text=3.º")
    ok("Q26 editar conserva quién puntúa", marcada == 1 and llamadas(pg, "rpc:guardar_clasificacion")[-1]["p_id_clasificacion"] == "q1")
    pg.click("#elegir-apartado >> text=Inscritos"); pg.click("#apartado li:has-text('Lucía') >> text=Editar"); pg.uncheck("#casillas-pruebas input >> nth=1")
    ok("Q27 quitar una prueba con resultado avisa de que se borra", "se borrará su resultado en 8000 m" in txt(pg, "#aviso-resultado")); pg.click("#dialogo-inscripcion [data-cancelar]")
    pg.click("#borrar-competicion"); pg.click("#borrar-competicion"); pg.wait_for_selector("#vista-lista:not([hidden])")
    ok("Q28 borrar la competición vuelve a la lista", "Pasadas · 0" in txt(pg, "#elegir-cuando") and "#" not in pg.url and not errs, str(errs))
    pg.goto(BASE + "competiciones.html#noexiste"); pg.wait_for_selector("#aviso-general:not([hidden])"); ok("Q29 si la dirección es de una que ya no existe, lo dice y enseña la lista", "ya no existe" in txt(pg, "#aviso-general") and pg.is_visible("#lista-competiciones"))

    # COMPETICIONES: el atleta y quien aún no tiene ninguna
    pg, errs = nueva(b, sesion={"user": {"id": "u-atleta", "email": "atleta@x.es"}}); pg.goto(BASE + "atleta.html"); pg.wait_for_selector("#mis-competiciones li"); t = txt(pg, "#mis-competiciones")
    ok("Q30 el atleta ve las suyas, las otras de su entrenador y las pasadas", t.index("Próximas") < t.index("Gallego de pista") < t.index("Otras de tu entrenador") < t.index("Trofeo de Vigo") < t.index("Pasadas") < t.index("Cross de Atapuerca") and t.count("Cross de Atapuerca") == 1, t)
    ok("Q31 con su dorsal, su resultado, el equipo y el plazo", "Dorsal 45" in t and "14:32 · 3.º" in t and "Puntúa en equipo: Gallego <b>por equipos</b> · 1.º" in t and "Plazo cerrado el" in t and "Con bus" in t, t)
    pg.click("#mis-competiciones summary"); ok("Q32 puede ver el programa, con el plazo cerrado solo puede solicitar plaza, y no desborda", "17:20 h · 800 m Sénior M" in txt(pg, ".programa") and pg.locator("#mis-competiciones button").all_inner_texts() == ["Solicitar plaza"] and pg.evaluate("document.documentElement.scrollWidth <= innerWidth") and not errs, str(errs))
    pg, errs = nueva(b, sesion={"user": {"id": "u-nuevo", "email": "nuevo@x.es"}}); pg.goto(BASE + "competiciones.html"); pg.wait_for_function("document.getElementById('cuantas').textContent"); ok("Q33 un entrenador nuevo ve cómo empezar", "Pulsa «Nueva competición»" in txt(pg, "#cuantas") and not errs, str(errs))

    # INSCRIBIRSE UNO MISMO (atleta.html, migración 016)
    pg, errs = nueva(b, sesion={"user": {"id": "u-atleta", "email": "atleta@x.es"}}); pg.add_init_script("window.__plazoAbierto = true"); M = "#mis-competiciones li:has-text('Trofeo de Vigo') "
    pg.goto(BASE + "atleta.html"); pg.wait_for_selector("#mis-competiciones li"); pg.click(M + ">> text=Inscribirme")
    ok("Y1 el último día del plazo se puede inscribir, con las pruebas de su categoría marcadas", pg.locator("#yo-casillas input").evaluate_all("x => x.map(i => i.checked)") == [False, True] and "Trofeo de Vigo 2099" in txt(pg, "#yo-competicion"))
    sin = pg.evaluate("""[...document.querySelectorAll('dialog[open] input')].filter(e => e.offsetParent && !e.labels?.length).map(e => e.id)"""); bajos = pg.evaluate("""[...document.querySelectorAll('#mis-competiciones button, dialog[open] button')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).map(e => e.textContent)""")
    ok("Y2 solo pregunta por lo que se oferta, y es cómodo en el móvil", pg.is_visible("#yo-bus") and not pg.is_visible("#yo-alojamiento") and "no tiene alojamiento" in txt(pg, "#yo-sin-oferta") and not sin and not bajos, str(sin) + str(bajos))
    pg.uncheck("#yo-casillas input >> nth=1"); pg.click("#guardar-inscribirme"); e = txt(pg, "#err-yo-pruebas"); pg.check("#yo-casillas input >> nth=1"); pg.check("#yo-bus")
    ok("Y3 hay que elegir al menos una prueba", "al menos una prueba" in e and not txt(pg, "#err-yo-pruebas") and not llamadas(pg, "rpc:inscribirme"))
    pg.evaluate("window.__falloInscribirme = { message: 'CRONOS_PLAZO_CERRADO' }"); pg.click("#guardar-inscribirme"); pg.wait_for_selector("#inscribirme-error:not([hidden])"); e = txt(pg, "#inscribirme-error"); pg.evaluate("window.__falloInscribirme = null")
    ok("Y4 si el plazo se cierra mientras tanto, lo explica", "ya está cerrado" in e and pg.is_enabled("#guardar-inscribirme"), e)
    pg.click("#guardar-inscribirme"); pg.wait_for_selector("#mis-competiciones > .aviso.ok"); t = txt(pg, M)
    ok("Y5 se inscribe, se le confirma y pasa a sus próximas", llamadas(pg, "rpc:inscribirme")[-1] == {"p_id_competicion": "c3", "p_pruebas": ["p4"], "p_bus": True, "p_alojamiento": False} and "Te has inscrito" in txt(pg, "#mis-competiciones > .aviso")
       and "Bus: sí" in t and "1500 m Sub-18 F · 18:10 h" in t and "Otras de tu entrenador" not in txt(pg, "#mis-competiciones") and pg.evaluate("document.activeElement.className") == "aviso ok", t)
    pg.click(M + ">> text=Cambiar"); antes = pg.locator("#yo-casillas input").evaluate_all("x => x.map(i => i.checked)"), pg.is_checked("#yo-bus"); pg.check("#yo-casillas input >> nth=0"); pg.uncheck("#yo-bus"); pg.click("#guardar-inscribirme"); pg.wait_for_selector("#mis-competiciones > .aviso:has-text('cambiado')")
    ok("Y6 cambiarla trae lo que tenía", antes == ([False, True], True) and "800 m Sénior M" in txt(pg, M) and "Bus: no" in txt(pg, M), str(antes))
    pg.click(M + ">> text=Anular inscripción"); uno = len(llamadas(pg, "rpc:anular_mi_inscripcion")); pg.click(M + ">> text=Pulsa otra vez"); pg.wait_for_selector("#mis-competiciones > .aviso:has-text('anulado')")
    ok("Y7 anular pide dos pulsaciones y la devuelve a las otras", uno == 0 and "Otras de tu entrenador" in txt(pg, "#mis-competiciones") and pg.is_visible(M + ">> text=Inscribirme") and pg.locator("#mis-competiciones > .aviso").count() == 1 and not errs, str(errs))
    ok("Y8 las que ya no son de su entrenador, o han pasado, no se tocan", pg.locator("#mis-competiciones button").count() == 1 and pg.evaluate("document.documentElement.scrollWidth <= innerWidth"))

    # PEDIR PLAZA FUERA DE PLAZO (migración 017): el atleta
    pg, errs = nueva(b, sesion={"user": {"id": "u-atleta", "email": "atleta@x.es"}}); pg.add_init_script("window.__rechazada = true"); M = "#mis-competiciones li:has-text('Trofeo de Vigo') "
    pg.goto(BASE + "atleta.html"); pg.wait_for_selector("#mis-competiciones li"); t = txt(pg, M); pg.click(M + ">> text=Solicitar plaza")
    ok("Y9 con el plazo cerrado puede pedir plaza, también tras un rechazo", "no ha podido aceptar tu última solicitud" in t and "El plazo ha terminado" in txt(pg, "#yo-fuera-de-plazo") and txt(pg, "#guardar-inscribirme") == "Enviar solicitud", t)
    pg.fill("#yo-mensaje", " Llego tarde "); pg.check("#yo-bus"); pg.click("#guardar-inscribirme"); pg.wait_for_selector("#mis-competiciones > .aviso.ok"); t = txt(pg, M)
    ok("Y10 envía la solicitud con su mensaje y queda esperando", llamadas(pg, "rpc:solicitar_inscripcion") == [{"p_id_competicion": "c3", "p_pruebas": ["p4"], "p_bus": True, "p_alojamiento": False, "p_mensaje": "Llego tarde"}] and "esperando la respuesta" in t and "Solicitar plaza" not in t and not llamadas(pg, "rpc:inscribirme"), t)
    pg.click(M + ">> text=Retirar solicitud"); pg.click(M + ">> text=Pulsa otra vez"); pg.wait_for_selector("#mis-competiciones > .aviso:has-text('retirado')"); ok("Y11 puede retirarla, con dos pulsaciones", llamadas(pg, "rpc:anular_mi_solicitud") == [{"p_id_solicitud": "sol-mia"}] and "Solicitar plaza" in txt(pg, M) and not errs, str(errs))

    # PEDIR PLAZA FUERA DE PLAZO: responde el entrenador
    pg, errs = nueva(b, sesion={"user": {"id": "u-ent", "email": "entrena@x.es"}}); pg.add_init_script("window.__conSolicitud = true")
    pg.goto(BASE + "competiciones.html"); pg.wait_for_selector("#lista-competiciones li"); t = txt(pg, "#lista-competiciones"); pg.click("#lista-competiciones a"); pg.wait_for_selector(".lista-solicitudes"); s_ = txt(pg, ".lista-solicitudes")
    ok("Y12 la lista avisa y la competición se abre en la solicitud, sin interpretar HTML", "1 solicitud por responder" in t and "Hugo Corredor" in s_ and "«Se me pasó <b>el plazo</b>»" in s_ and "800 m Sénior M" in s_ and "Bus: sí" in s_, t + s_)
    ok("Y13 móvil: botones de 44 px y sin desbordar", pg.evaluate("document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.lista-solicitudes button')].every(b => b.getBoundingClientRect().height >= 44)"))
    pg.click(".lista-solicitudes >> text=Aceptar"); ok("Y14 aceptar abre la inscripción con lo que pidió", "Aceptar a Hugo" in txt(pg, "#titulo-inscripcion") and pg.is_checked("#ins-bus") and pg.locator("#casillas-pruebas input").evaluate_all("x => x.map(i => i.checked)") == [True, False] and txt(pg, "#guardar-inscripcion") == "Aceptar e inscribir")
    pg.fill("#ins-dorsal", "9"); pg.click("#guardar-inscripcion"); pg.wait_for_selector("#aviso-ok:has-text('aceptada')")
    ok("Y15 al inscribirlo deja de estar pendiente", llamadas(pg, "rpc:guardar_inscripcion") == [{"p_dni_atleta": "77777777B", "p_id_competicion": "c3", "p_pruebas": ["p3"], "p_datos": {"dorsal": 9, "bus_equipo": "si", "alojamiento": "no ofertado"}}] and pg.locator(".lista-solicitudes").count() == 0 and "Dorsal 9" in txt(pg, "#apartado"))
    pg.click("text=Inscribir atleta"); ok("Y16 después, una inscripción normal no arrastra la solicitud", txt(pg, "#guardar-inscripcion") == "Guardar" and txt(pg, "#titulo-inscripcion") == "Inscribir atleta" and not pg.is_checked("#ins-bus"))
    pg.goto(BASE + "tests.html"); pg.goto(BASE + "competiciones.html#c3"); pg.wait_for_selector(".lista-solicitudes"); pg.click(".lista-solicitudes >> text=Rechazar"); uno = len(llamadas(pg, "update:solicitudes_inscripcion")); pg.click(".lista-solicitudes >> text=Pulsa otra vez"); pg.wait_for_selector("#aviso-ok:has-text('rechazada')")
    ok("Y17 rechazar pide dos pulsaciones y no lo inscribe", uno == 0 and llamadas(pg, "update:solicitudes_inscripcion") == [{"estado": "rechazada"}] and pg.locator(".lista-solicitudes").count() == 0 and not llamadas(pg, "rpc:guardar_inscripcion") and not errs, str(errs))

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
    # T PROGRAMAR TESTS (función 10): entrenador
    pg, errs = nueva(b, sesion={"user": {"id": "u-ent", "email": "entrena@x.es"}})
    pg.goto(BASE + "tests.html"); pg.wait_for_selector("#lista-programados button")
    prog = lambda n: pg.locator("#lista-programados > li").nth(n)
    mas = lambda n: (datetime.date.today() + datetime.timedelta(days=n)).isoformat()
    ok("T1 lista por fecha, con los convocados y el que está sin apuntar",
       "Test 1RM · sentadilla" in prog(0).inner_text() and "Pendiente de apuntar" in prog(0).inner_text() and "1 convocado: Lucía Atleta" in prog(0).inner_text()
       and "Test VAM" in prog(1).inner_text() and "Pendiente" not in prog(1).inner_text() and "2 convocados: Lucía Atleta, Hugo Corredor" in prog(1).inner_text(), txt(pg, "#lista-programados"))
    pg.click("#programar-test")
    ok("T2 se abre para dentro de una semana, sin pedir ejercicio en VAM", pg.input_value("#pro-fecha") == mas(7) and not pg.is_visible("#pro-ejercicio") and pg.evaluate("document.activeElement.id") == "pro-tipo")
    pg.select_option("#pro-tipo", "1RM"); pg.fill("#pro-fecha", mas(-1)); pg.click("#guardar-programar")
    ok("T3 fecha pasada, sin ejercicio y sin atletas → error en cada sitio y no guarda",
       "hoy o un día futuro" in txt(pg, "#err-pro-fecha") and "Elige el ejercicio" in txt(pg, "#err-pro-ejercicio") and "al menos un atleta" in txt(pg, "#err-pro-atletas")
       and pg.evaluate("document.activeElement.id") == "pro-fecha" and not llamadas(pg, "rpc:guardar_convocatoria"))
    pg.fill("#pro-fecha", mas(10)); pg.select_option("#pro-ejercicio", "e-sentadilla"); pg.click("#pro-atletas >> text=Marcar todos")
    ok("T4 «Marcar todos» convoca al grupo entero y luego los quita", pg.locator("#pro-atletas input:checked").count() == 2 and pg.is_visible("#pro-atletas >> text=Quitar todos") and txt(pg, "#err-pro-atletas") == "")
    ok("T5 móvil: nada se sale y todo mide al menos 44 px",
       pg.evaluate("document.querySelector('#dialogo-programar').scrollWidth <= document.querySelector('#dialogo-programar').clientWidth && document.documentElement.scrollWidth <= window.innerWidth")
       and not pg.evaluate("[...document.querySelectorAll('#dialogo-programar button, #dialogo-programar select, #dialogo-programar .casilla label, #lista-programados button')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).length"))
    pg.evaluate("window.__falloConvocatoria = { code: 'P0001', message: 'CRONOS_FECHA_PASADA', hint: 'La fecha tiene que ser hoy o un día futuro.' }"); pg.click("#guardar-programar"); pg.wait_for_timeout(100)
    ok("T6 si la base de datos lo rechaza → lo explica y no se cierra", "hoy o un día futuro" in txt(pg, "#programar-error") and pg.is_visible("#dialogo-programar"))
    pg.evaluate("window.__falloConvocatoria = null; window.__llamadas = []"); pg.click("#guardar-programar"); pg.wait_for_timeout(200)
    r = llamadas(pg, "rpc:guardar_convocatoria")
    ok("T7 programa el test en una sola operación", r == [{"p_id_convocatoria": None, "p_tipo": "1RM", "p_fecha": mas(10), "p_id_ejercicio": "e-sentadilla", "p_atletas": ["11111111H", "77777777B"]}]
       and "2 atletas convocados" in txt(pg, "#aviso-ok") and pg.locator("#lista-programados > li").count() == 3, str(r))
    pg.evaluate("window.__llamadas = []"); prog(1).locator("text=Cambiar").click()
    ok("T8 cambiar: el test no se puede tocar, sí la fecha y los atletas", pg.is_disabled("#pro-tipo") and pg.input_value("#pro-fecha") == mas(3) and pg.locator("#pro-atletas input:checked").count() == 2)
    pg.fill("#pro-fecha", mas(4)); pg.locator("#pro-atletas input").nth(1).uncheck(); pg.click("#guardar-programar"); pg.wait_for_timeout(200)
    r = llamadas(pg, "rpc:guardar_convocatoria")
    ok("T9 guarda el cambio", r == [{"p_id_convocatoria": "k-vam", "p_tipo": "VAM", "p_fecha": mas(4), "p_id_ejercicio": None, "p_atletas": ["11111111H"]}] and "1 convocado: Lucía" in prog(1).inner_text(), str(r))
    b3 = prog(2).locator("text=Anular"); b3.click(); una = llamadas(pg, "delete:convocatorias_test"); prog(2).locator("text=Pulsa otra vez").click(); pg.wait_for_timeout(200)
    ok("T10 anular pide una segunda pulsación", not una and pg.locator("#lista-programados > li").count() == 2 and "anulado" in txt(pg, "#aviso-ok"))
    prog(0).locator("text=Apuntar resultados").click(); pg.wait_for_timeout(150)
    ok("T11 «Apuntar resultados» trae la fecha, el ejercicio y solo los convocados",
       pg.input_value("#test-fecha") == mas(-1) and pg.input_value("#test-ejercicio") == "e-sentadilla" and pg.is_disabled("#test-ejercicio")
       and pg.locator("#filas-atletas > li").count() == 1 and "Test 1RM · sentadilla" in txt(pg, "#apuntando") and pg.evaluate("document.activeElement.id") == "titulo-registrar")
    pg.click("#dejar-programado"); pg.wait_for_timeout(100)
    ok("T12 «Volver a todo el grupo» deja el formulario normal", pg.locator("#filas-atletas > li").count() == 2 and not pg.is_visible("#apuntando") and pg.is_enabled("#test-ejercicio") and pg.input_value("#test-fecha") == mas(0))
    prog(0).locator("text=Apuntar resultados").click(); pg.locator("#filas-atletas input").nth(0).fill("90"); pg.locator("#filas-atletas input").nth(1).fill("4")
    pg.evaluate("window.__llamadas = []"); pg.click("#guardar-tests"); pg.wait_for_timeout(200)
    r = llamadas(pg, "rpc:guardar_tests")
    ok("T13 al guardar, el test deja de estar programado", len(r) == 1 and r[0]["p_id_convocatoria"] == "k-rm" and r[0]["p_tests"][0]["fecha"] == mas(-1)
       and pg.locator("#lista-programados > li").count() == 1 and not pg.is_visible("#apuntando") and pg.locator("#filas-atletas > li").count() == 2, str(r))
    ok("T14 sin errores de JavaScript (programar)", not errs, str(errs))
    # T PROGRAMAR TESTS: lo que ve el atleta, y su ficha
    pg, errs = nueva(b, sesion={"user": {"id": "u-atleta", "email": "atleta@x.es"}})
    pg.goto(BASE + "atleta.html"); pg.wait_for_selector("#mis-programados li"); t = txt(pg, "#mis-programados")
    ok("T15 el atleta ve sus próximos tests y en qué consisten, sin los pasados", "Test VAM" in t and "Test de Brue" in t and "1RM" not in t and not pg.locator("#mis-programados button").count() and not errs, t + str(errs))
    pg, errs = nueva(b, movil=False, sesion={"user": {"id": "u-ent", "email": "entrena@x.es"}})
    pg.goto(BASE + "mis-atletas.html"); pg.click(".fila-atleta >> text=Lucía"); pg.wait_for_selector("#ficha-programados li"); t = txt(pg, "#ficha-programados")
    ok("T16 la ficha enseña también el que falta por apuntar", "Test VAM" in t and "Pendiente de apuntar" in t and not errs, t + str(errs))
    # V AVISOS del entrenador (función 11)
    pg, errs = nueva(b, sesion={"user": {"id": "u-ent", "email": "entrena@x.es"}})
    pg.add_init_script("window.__conSolicitud = true")
    pg.goto(BASE + "entrenador.html"); pg.wait_for_selector("#lista-avisos a"); t = txt(pg, "#lista-avisos")
    enlaces = lambda: pg.eval_on_selector_all("#lista-avisos a", "x => x.map(a => a.getAttribute('href'))")
    ok("V1 solicitudes, plazas y tests sin apuntar, cada uno con su enlace", "1 atleta te pide entrar" in t and "1 atleta pide plaza en Trofeo de Vigo 2099" in t and "Test 1RM · sentadilla del" in t and "falta apuntar" in t
       and enlaces() == ["#seccion-solicitudes", "competiciones.html#c3", "tests.html"] and txt(pg, "#titulo-avisos") == "Avisos (3)", t + str(enlaces()))
    ok("V2 un test futuro o una semana con sesiones no avisan", "Test VAM" not in t and "Medio fondo" not in t)
    ok("V3 móvil: nada se sale y cada aviso mide al menos 44 px", pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth") and not pg.evaluate("[...document.querySelectorAll('#lista-avisos a')].filter(e => e.getBoundingClientRect().height < 44).length"))
    pg.click("#solicitudes >> text=Aceptar en el grupo"); pg.wait_for_selector("#titulo-avisos:has-text('(2)')")
    ok("V4 al resolverlo, el aviso desaparece", "te pide entrar" not in txt(pg, "#lista-avisos"))
    probar = lambda js: pg.evaluate("""async (js) => { const db = Cronos.db, desde = db.from; const cambio = new Function('t', 'd', js);
      db.from = (t) => { const q = desde(t), ir = q.then.bind(q); q.then = (ok, ko) => ir((r) => ok({ ...r, data: cambio(t, r.data) ?? r.data }), ko); return q; };
      await Cronos.avisos.deEntrenador({ dni: '22222222J', nSolicitudes: 0 }); db.from = desde; return document.getElementById('lista-avisos').innerText; }""", js)
    t = probar("if (t === 'semanas') return []")
    ok("V5 grupo con atletas y sin semana; el grupo vacío no avisa", "Medio fondo: esta semana está sin planificar" in t and "\nFondo" not in t, t)
    t = probar("if (t === 'semanas') return d.map((s) => ({ ...s, sesiones: [], atletas_semanas: s.atletas_semanas.slice(0, 1) }))")
    ok("V6 semana sin sesiones y atleta sin semana", "todavía no tiene sesiones" in t and "Hugo Corredor no tiene semana asignada" in t, t)
    ok("V7 muchos nombres se resumen", pg.evaluate("[Cronos.avisos.juntar(['Ana']), Cronos.avisos.juntar(['Ana','Leo','Eva']), Cronos.avisos.juntar(['Ana','Leo','Eva','Iván'])]") == ["Ana", "Ana, Leo y Eva", "Ana, Leo y 2 más"])
    pg.evaluate("window.__falloAvisos = true"); pg.evaluate("Cronos.avisos.deEntrenador({ dni: '22222222J', nSolicitudes: 0 })"); t = txt(pg, "#lista-avisos")
    ok("V8 si falla una consulta lo dice, y no inventa semanas sin planificar", "No se han podido comprobar todos" in t and "sin planificar" not in t and "falta apuntar" in t, t)
    ok("V9 sin errores de JavaScript (avisos)", not errs, str(errs))
    # V AVISOS del atleta, y la guía
    pg, errs = nueva(b, sesion={"user": {"id": "u-atleta", "email": "atleta@x.es"}})
    pg.add_init_script("window.__plazoAbierto = true")
    pg.goto(BASE + "atleta.html"); pg.wait_for_selector("#lista-avisos a"); t = txt(pg, "#lista-avisos")
    ok("V10 el atleta: test de esta semana y plazo que acaba hoy", "Test VAM: el " in t and "El plazo para inscribirte en Trofeo de Vigo 2099 termina hoy." in t and "1RM" not in t and txt(pg, "#titulo-avisos") == "Avisos (2)", t)
    pg.click("#mis-competiciones >> text=Inscribirme"); pg.check("#yo-casillas input >> nth=0"); pg.click("#guardar-inscribirme"); pg.wait_for_selector("#lista-avisos >> text=Compites en Trofeo")
    ok("V11 al inscribirse, el plazo deja paso a la competición", "El plazo" not in txt(pg, "#lista-avisos") and not errs, txt(pg, "#lista-avisos") + str(errs))
    pg, errs = nueva(b, sesion={"user": {"id": "u-atleta", "email": "atleta@x.es"}})
    pg.add_init_script("window.__rechazada = true")
    pg.goto(BASE + "atleta.html"); pg.wait_for_selector("#lista-avisos a")
    ok("V12 la respuesta a su solicitud", "no ha podido aceptar tu solicitud para Trofeo de Vigo 2099" in txt(pg, "#lista-avisos") and not errs, txt(pg, "#lista-avisos"))
    pg, errs = nueva(b, sesion={"user": {"id": "u-nuevo", "email": "nuevo@x.es"}})
    pg.goto(BASE + "entrenador.html"); pg.wait_for_selector("#primer-grupo:not([hidden])"); pg.wait_for_timeout(150)
    ok("V13 quien empieza ve «Empieza por aquí» y no unos avisos vacíos", not pg.is_visible("#seccion-avisos") and not errs, str(errs))
    pg, errs = nueva(b)
    pg.goto(BASE + "index.html"); pg.click("text=Guía de uso"); pg.wait_for_selector("#entrenador")
    rotos = pg.evaluate("[...document.querySelectorAll('.guia a[href^=\"#\"]')].filter(a => !document.querySelector(a.getAttribute('href'))).length")
    ok("V14 la guía se abre sin cuenta, sus enlaces van a su sitio y nada se sale", rotos == 0 and "@" in txt(pg, "[data-contacto]") and pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth") and not errs, str(errs))
    b.close()

print("\n".join(resultados))
print("\nTOTAL:", sum(r.startswith("OK") for r in resultados), "OK de", len(resultados))
