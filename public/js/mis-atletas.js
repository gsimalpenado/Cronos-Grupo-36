// =====================================================================
// MIS ATLETAS Y FICHA DEL ATLETA (mis-atletas.html)
//   1. Lista de los atletas del entrenador, por grupo (issue #25).
//   2. Al pulsar en uno, su ficha: datos, tests, semana y competiciones.
//   3. «Editar ficha»: cambia sus datos o lo pasa a otro grupo.
//
// Sigue el diagrama: Grupo 1──N Atleta. Cambiar de grupo es cambiar
// atletas.nombre_grupo; la base de datos ajusta sola las semanas que sigue
// (trigger de la migración 012).
// Las políticas RLS hacen que cada entrenador reciba y cambie solo los
// atletas de SUS grupos (un admin, todos).
// =====================================================================
(function () {
  const { db, $, abrirPanel, el, avisoGeneral, edad, hoyTexto } = window.Cronos;
  const { valor, rango } = window.Cronos.cal;
  const { conComa, fechaCorta, actuales, tarjetaTests, valoresDeTarjetas } = window.Cronos.tests;

  // atletas.categoria_deportiva es texto libre: si un atleta tiene otra, se respeta
  const CATEGORIAS_DEPORTIVAS = ["Sub-10", "Sub-12", "Sub-14", "Sub-16", "Sub-18", "Sub-20", "Sub-23", "Sénior", "Máster"];
  const SI_NO = { si: "sí", no: "no", "no ofertado": "no ofertado" };

  const estado = { grupos: [], atletas: [], vam: new Map(), dni: null };
  let semana = null;

  const elAtleta = () => estado.atletas.find((a) => a.dni_atleta === estado.dni);

  // ---------------------------------------------------------------
  // 1. Lista
  // ---------------------------------------------------------------
  async function cargar() {
    const [grupos, atletas, tests] = await Promise.all([
      db.from("grupos_entrenamiento").select("nombre_grupo, especialidad, dni_entrenador").order("nombre_grupo"),
      db.from("atletas").select("dni_atleta, nombre_apellidos, fecha_nacimiento, sexo, categoria_deportiva, nombre_grupo")
        .order("nombre_apellidos"),
      db.from("tests_vam").select("id_test_vam, dni_atleta, fecha, vam").order("fecha", { ascending: false }),
    ]);
    const error = grupos.error || atletas.error;
    if (error) { avisoGeneral("No se han podido cargar tus atletas: " + error.message); return false; }
    Object.assign(estado, { grupos: grupos.data, atletas: atletas.data, vam: new Map() });
    // Si fallan los tests, la lista sale igual, sin la VAM
    for (const a of atletas.data) {
      const [ultimo] = actuales("vam", (tests.data || []).filter((t) => t.dni_atleta === a.dni_atleta));
      if (ultimo) estado.vam.set(a.dni_atleta, ultimo.vam);
    }
    pintarLista();
    return true;
  }

  function pintarLista() {
    const n = estado.atletas.length;
    $("total-atletas").textContent = n === 1 ? "1 atleta en tus grupos" : n + " atletas en tus grupos";

    const caja = $("lista-atletas");
    caja.replaceChildren();
    if (!estado.grupos.length) {
      caja.append(el("p", "Todavía no tienes grupos. Créalos desde el inicio y comparte su código con tus atletas.", "muted"));
      return;
    }
    for (const g of estado.grupos) {
      const suyos = estado.atletas.filter((a) => a.nombre_grupo === g.nombre_grupo);
      const tarjeta = el("section", null, "tarjeta");
      tarjeta.append(el("h2", g.nombre_grupo));
      tarjeta.append(el("p", [g.especialidad, suyos.length + (suyos.length === 1 ? " atleta" : " atletas")].filter(Boolean).join(" · "), "muted"));
      if (!suyos.length) {
        tarjeta.append(el("p", "Aún no hay atletas en este grupo. Invítalos con un código desde el inicio.", "muted"));
      } else {
        const lista = el("ul", null, "lista lista-atletas");
        for (const a of suyos) {
          const li = el("li"), boton = el("button", null, "fila-atleta");
          boton.type = "button";
          const texto = el("span");
          texto.append(el("strong", a.nombre_apellidos));
          const datos = [a.fecha_nacimiento ? edad(a.fecha_nacimiento) + " años" : null, a.sexo, a.categoria_deportiva].filter(Boolean);
          if (datos.length) texto.append(el("span", datos.join(" · "), "muted"));
          boton.append(texto);
          if (estado.vam.has(a.dni_atleta)) {
            const vam = el("span", null, "vam-atleta");
            vam.append(el("strong", conComa(estado.vam.get(a.dni_atleta))), el("span", "VAM", "muted"));
            boton.append(vam);
          }
          boton.addEventListener("click", () => {
            // El atleta elegido va en el historial del navegador y no en la
            // dirección, para no dejar su DNI escrito en ningún enlace
            history.pushState({ dni: a.dni_atleta }, "");
            mostrar(a.dni_atleta);
          });
          li.append(boton);
          lista.append(li);
        }
        tarjeta.append(lista);
      }
      caja.append(tarjeta);
    }
  }

  // Enseña la ficha de un atleta o, sin DNI, la lista
  function mostrar(dni) {
    estado.dni = dni || null;
    const a = elAtleta();
    if ($("dialogo-ficha").open) $("dialogo-ficha").close();
    avisoGeneral("");
    $("aviso-ok").hidden = true;
    $("vista-lista").hidden = Boolean(a);
    $("vista-ficha").hidden = !a;
    if (a) pintarFicha(a);
    window.scrollTo(0, 0);
    $(a ? "ficha-nombre" : "titulo-lista").focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------
  // 2. Ficha
  // ---------------------------------------------------------------
  function pintarFicha(a) {
    pintarDatos(a);
    const sinTests = "Todavía no tiene ningún test.";
    // Cajas nuevas cada vez: si se abre otro atleta antes de que lleguen estos
    // datos, se escriben en unas cajas que ya no están en la página
    const [vam, rm] = ["ficha-vam", "ficha-rm"].map((id) => {
      const caja = el("div");
      caja.append(el("p", "Cargando…", "muted"));
      $(id).replaceChildren(caja);
      return caja;
    });
    const valores = valoresDeTarjetas([tarjetaTests(vam, "vam", a.dni_atleta, sinTests), tarjetaTests(rm, "rm", a.dni_atleta, sinTests)]);
    semana.ver({ dni: a.dni_atleta, grupo: a.nombre_grupo, valores });
    cargarCompeticiones(a);
  }

  function pintarDatos(a) {
    $("ficha-nombre").textContent = a.nombre_apellidos;
    $("ficha-datos").replaceChildren(
      el("span", "Grupo: " + a.nombre_grupo, "chip chip-hoy"),
      ...[a.categoria_deportiva, a.sexo, a.fecha_nacimiento ? fechaCorta(a.fecha_nacimiento) + " (" + edad(a.fecha_nacimiento) + " años)" : null]
        .filter(Boolean).map((t) => el("span", t, "chip")));
    $("apuntar-test").href = "tests.html?grupo=" + encodeURIComponent(a.nombre_grupo);
  }

  // Participa en (dorsal, bus, alojamiento) y Está inscrita en (resultado, puesto)
  async function cargarCompeticiones(a) {
    const caja = el("div");
    caja.append(el("p", "Cargando…", "muted"));
    $("ficha-competiciones").replaceChildren(caja);
    const [part, insc] = await Promise.all([
      db.from("atletas_competiciones")
        .select("dorsal, bus_equipo, alojamiento, competiciones(id_competicion, nombre_competicion, temporada, fecha_inicio, fecha_fin, lugar)")
        .eq("dni_atleta", a.dni_atleta),
      db.from("inscripciones_pruebas")
        .select("resultado, puesto, pruebas_competicion(id_competicion, nombre_prueba_competicion)")
        .eq("dni_atleta", a.dni_atleta),
    ]);
    caja.replaceChildren();
    const error = part.error || insc.error;
    if (error) return caja.append(el("p", "No se han podido cargar sus competiciones: " + error.message, "aviso error"));
    // De la más nueva a la más antigua; las que no tienen fecha, al principio
    const suyas = part.data.filter((x) => x.competiciones)
      .sort((x, y) => (y.competiciones.fecha_inicio || "9999").localeCompare(x.competiciones.fecha_inicio || "9999"));
    if (!suyas.length) return caja.append(el("p", "No participa en ninguna competición.", "muted"));

    const lista = el("ul", null, "lista");
    for (const x of suyas) {
      const c = x.competiciones, fin = c.fecha_fin || c.fecha_inicio, pasada = Boolean(fin) && fin < hoyTexto();
      const li = el("li");
      const fechas = !c.fecha_inicio ? "Sin fecha"
        : !c.fecha_fin || c.fecha_fin === c.fecha_inicio ? fechaCorta(c.fecha_inicio) : rango(c.fecha_inicio, c.fecha_fin) + " " + c.fecha_fin.slice(0, 4);
      li.append(el("strong", c.nombre_competicion + " " + c.temporada), el("p", [fechas, c.lugar].filter(Boolean).join(" · "), "muted sin-margen"));
      const pruebas = insc.data.filter((i) => valor(i.pruebas_competicion, "id_competicion") === c.id_competicion);
      const textos = pruebas.map((i) => i.pruebas_competicion.nombre_prueba_competicion + (pasada || i.resultado
        ? ": " + (i.resultado || "sin resultado") + (i.puesto ? " · " + i.puesto + ".º" : "") : ""));
      if (!pasada) textos.push(...[x.dorsal != null ? "Dorsal " + x.dorsal : null, x.bus_equipo ? "Bus: " + SI_NO[x.bus_equipo] : null,
        x.alojamiento ? "Alojamiento: " + SI_NO[x.alojamiento] : null].filter(Boolean));
      if (textos.length) {
        const datos = el("p", null, "datos-competicion");
        for (const t of textos) datos.append(el("span", t, "chip"));
        li.append(datos);
      }
      lista.append(li);
    }
    caja.append(lista);
  }

  // ---------------------------------------------------------------
  // 3. Editar la ficha
  // ---------------------------------------------------------------
  function errorCampo(id, texto) {
    $("err-" + id).textContent = texto;
    if (texto) $(id).setAttribute("aria-invalid", "true"); else $(id).removeAttribute("aria-invalid");
  }

  function abrirEditor() {
    const a = elAtleta();
    $("fic-nombre").value = a.nombre_apellidos;
    $("fic-dni").value = a.dni_atleta;
    $("fic-nacimiento").value = a.fecha_nacimiento || "";
    $("fic-nacimiento").max = hoyTexto();
    $("fic-sexo").value = a.sexo || "";
    const categorias = [...CATEGORIAS_DEPORTIVAS];
    if (a.categoria_deportiva && !categorias.includes(a.categoria_deportiva)) categorias.unshift(a.categoria_deportiva);
    $("fic-categoria").replaceChildren(new Option("Sin indicar", ""), ...categorias.map((c) => new Option(c, c)));
    $("fic-categoria").value = a.categoria_deportiva || "";
    // Solo grupos del mismo entrenador (un admin los ve todos): sus tests de
    // 1RM y sus competiciones son del catálogo de ese entrenador
    const { dni_entrenador } = estado.grupos.find((g) => g.nombre_grupo === a.nombre_grupo) || {};
    $("fic-grupo").replaceChildren(...estado.grupos.filter((g) => g.dni_entrenador === dni_entrenador).map((g) => new Option(g.nombre_grupo, g.nombre_grupo)));
    $("fic-grupo").value = a.nombre_grupo;
    avisarCambioGrupo();
    errorCampo("fic-nombre", ""); errorCampo("fic-nacimiento", "");
    $("ficha-error").hidden = true;
    $("dialogo-ficha").showModal();
    $("fic-nombre").focus();
  }

  function avisarCambioGrupo() {
    const de = elAtleta().nombre_grupo, a = $("fic-grupo").value;
    $("aviso-cambio-grupo").hidden = a === de;
    $("aviso-cambio-grupo").textContent = a === de ? "" :
      "Dejará de seguir las semanas de «" + de + "» y seguirá las de «" + a + "» desde la actual. Sus tests y sus competiciones se conservan.";
  }

  function mensajeError(error) {
    if (error.code === "42501") return "No tienes permiso para cambiar esta ficha.";
    if (error.code === "23503") return "Ese grupo ya no existe. Recarga la página y vuelve a probar.";
    return "No se ha podido guardar: " + error.message;
  }

  async function guardar(ev) {
    ev.preventDefault();
    const previa = elAtleta(), boton = $("guardar-ficha");
    if (boton.disabled) return;
    const nombre = $("fic-nombre").value.trim(), nacimiento = $("fic-nacimiento").value;
    errorCampo("fic-nombre", nombre ? "" : "Escribe el nombre y los apellidos.");
    // Una fecha a medio escribir llega vacía: badInput la distingue de «sin fecha»
    errorCampo("fic-nacimiento", $("fic-nacimiento").validity.badInput || (nacimiento && (nacimiento <= "1900-01-01" || nacimiento > hoyTexto()))
      ? "Revisa la fecha de nacimiento." : "");
    const mal = $("form-ficha").querySelector("[aria-invalid=true]");
    if (mal) return mal.focus();

    const datos = { nombre_apellidos: nombre, fecha_nacimiento: nacimiento || null, sexo: $("fic-sexo").value || null,
                    categoria_deportiva: $("fic-categoria").value || null, nombre_grupo: $("fic-grupo").value };
    boton.disabled = true;
    $("ficha-error").hidden = true;
    // .select() devuelve lo guardado: si no vuelve nada, es que no se ha cambiado
    const { data, error } = await db.from("atletas").update(datos).eq("dni_atleta", previa.dni_atleta).select("dni_atleta");
    boton.disabled = false;
    if (error || !data.length) {
      $("ficha-error").textContent = error ? mensajeError(error) : "No se ha guardado: puede que ya no sea atleta tuyo. Recarga la página.";
      $("ficha-error").hidden = false;
      return;
    }
    const cambia = previa.nombre_grupo !== datos.nombre_grupo;
    Object.assign(previa, datos);
    estado.atletas.sort((x, y) => x.nombre_apellidos.localeCompare(y.nombre_apellidos, "es"));
    $("dialogo-ficha").close();
    pintarLista();
    if (cambia) pintarFicha(previa); else pintarDatos(previa);
    $("aviso-ok").textContent = cambia ? "Ficha guardada. Ahora entrena en «" + datos.nombre_grupo + "»." : "Ficha guardada.";
    $("aviso-ok").hidden = false;
    $("aviso-ok").scrollIntoView({ block: "nearest" });
    clearTimeout(guardar.t); guardar.t = setTimeout(() => { $("aviso-ok").hidden = true; }, 6000);
  }

  // ---------------------------------------------------------------
  // Arranque
  // ---------------------------------------------------------------
  (async function () {
    await abrirPanel("entrenador");
    semana = window.Cronos.semanaAtleta({
      alFallar: avisoGeneral,
      sinPlanificar: "Sin sesiones esta semana",
      sinAsignar: "Sin semana asignada en estas fechas",
      tituloObjetivo: "Su objetivo",
      faltaVam: "Sin test VAM: no se puede calcular su ritmo.",
      falta1rm: "Sin test 1RM: no se pueden calcular sus kg.",
    });
    $("volver-lista").addEventListener("click", () => history.back());
    window.addEventListener("popstate", (ev) => mostrar(ev.state && ev.state.dni));
    $("editar-ficha").addEventListener("click", abrirEditor);
    $("fic-grupo").addEventListener("change", avisarCambioGrupo);
    $("form-ficha").addEventListener("submit", guardar);
    $("cancelar-ficha").addEventListener("click", () => $("dialogo-ficha").close());
    // Al recargar la página se queda en la ficha que estaba abierta
    if (await cargar() && history.state && history.state.dni) mostrar(history.state.dni);
  })();
})();
