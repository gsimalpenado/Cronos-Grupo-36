// =====================================================================
// COMÚN A LAS COMPETICIONES (competiciones.html, la ficha y atleta.html)
//   * textos: fechas, tipo, plazo de inscripción, resultado…
//   * las competiciones de UN atleta, solo para consultarlas:
//       Cronos.comp.deAtleta(caja, { dni, … })
//
// Diagrama: Atleta «participa en» Competición (dorsal, bus, alojamiento),
// «está inscrita en» Prueba de competición (resultado, puesto) y
// «puntúa en» Clasificación por equipos.
// =====================================================================
(function () {
  const { db, el, hoyTexto } = window.Cronos;
  const { valor, rango } = window.Cronos.cal;
  const { fechaCorta } = window.Cronos.tests;

  // Los cuatro tipos que acepta la base de datos
  const TIPOS = { AL: "Aire libre", ST: "Pista cubierta", XC: "Campo a través", popular: "Carrera popular" };
  const FASES = { unica: "Única", clasificatoria: "Clasificatoria", semifinal: "Semifinal", final: "Final" };
  const SI_NO = { si: "sí", no: "no", "no ofertado": "no ofertado" };

  const nombre = (c) => c.nombre_competicion + " " + c.temporada;
  const fin = (c) => c.fecha_fin || c.fecha_inicio;
  const esPasada = (c) => Boolean(fin(c)) && fin(c) < hoyTexto();
  const plazoCerrado = (c) => Boolean(c.fecha_limite_inscripcion) && c.fecha_limite_inscripcion < hoyTexto();
  const hora = (p) => (p.hora_prueba ? p.hora_prueba.slice(0, 5) : "");

  function fechas(c) {
    if (!c.fecha_inicio) return "Sin fecha";
    return !c.fecha_fin || c.fecha_fin === c.fecha_inicio ? fechaCorta(c.fecha_inicio)
      : rango(c.fecha_inicio, c.fecha_fin) + " " + c.fecha_fin.slice(0, 4);
  }

  // "Inscripción hasta el 5 ene 2027" · null si no hay fecha límite
  function plazo(c) {
    if (!c.fecha_limite_inscripcion) return null;
    return (plazoCerrado(c) ? "Plazo cerrado el " : "Inscripción hasta el ") + fechaCorta(c.fecha_limite_inscripcion);
  }

  // Pruebas de una competición por hora; las que aún no la tienen, al final
  const pruebasDe = (c) => [...(c.pruebas_competicion || [])].sort((a, b) =>
    (a.hora_prueba || "99").localeCompare(b.hora_prueba || "99") || a.nombre_prueba_competicion.localeCompare(b.nombre_prueba_competicion, "es", { numeric: true }));

  const resultado = (i) => (i.resultado || "sin resultado") + (i.puesto ? " · " + i.puesto + ".º" : "");

  function chips(textos) {
    const p = el("p", null, "datos-competicion");
    for (const t of textos.filter(Boolean)) p.append(el("span", t, "chip"));
    return p;
  }

  // Para comparar categorías sin fijarse en espacios, guiones ni tildes: "Sub-23 F" → "sub23f"
  const llano = (t) => String(t || "").normalize("NFD").replace(/[^a-z0-9]/gi, "").toLowerCase();

  // ¿Es una prueba de su categoría? "Sub-23 F" para una atleta Sub-23
  function esDeSuCategoria(a, p) {
    const suya = llano(a.categoria_deportiva), categoria = llano(p.pruebas && p.pruebas.categoria);
    if (!suya || !categoria.startsWith(suya)) return false;
    const resto = categoria.slice(suya.length);
    return !resto || resto[0] === llano(a.sexo)[0];
  }

  function casilla(id, valor, texto, marcada) {
    const div = el("div", null, "casilla"), input = el("input"), label = el("label", texto);
    input.type = "checkbox"; input.id = id; input.value = valor; input.checked = marcada; label.htmlFor = id;
    div.append(input, label);
    return div;
  }

  // Una casilla por prueba. elegidas: ids que ya tiene, o null si se inscribe
  // ahora (salen marcadas las de su categoría). extra(p): texto al final
  function casillasPruebas(c, id, elegidas, atleta, extra = () => null) {
    return pruebasDe(c).map((p, n) => casilla(id + "-" + n, p.id_prueba_competicion,
      [p.nombre_prueba_competicion, hora(p) ? hora(p) + " h" : null, extra(p)].filter(Boolean).join(" · "),
      elegidas ? elegidas.includes(p.id_prueba_competicion) : esDeSuCategoria(atleta || {}, p)));
  }

  // ---------------------------------------------------------------
  // Las competiciones de un atleta
  //   entrenador: DNI de su entrenador, para enseñar también las próximas en
  //               las que no participa (solo en el panel del atleta)
  //   atleta:     su ficha (categoría y sexo). Con ella puede inscribirse él
  //               mismo (js/inscribirme.js, solo en su panel); sin ella, solo lee
  //   alCambiar:  se llama cuando se inscribe, anula o pide plaza
  //   enlazar:    true para que el nombre lleve a la competición (entrenador)
  // ---------------------------------------------------------------
  async function deAtleta(destino, opciones) {
    const { dni, entrenador = null, atleta = null, enlazar = false, vacio } = opciones;
    const caja = el("div");
    caja.append(el("p", "Cargando…", "muted"));
    destino.replaceChildren(caja);
    const campos = "id_competicion, nombre_competicion, temporada, fecha_inicio, fecha_fin, lugar";
    const [part, insc, punt, todas, sol] = await Promise.all([
      db.from("atletas_competiciones").select("dorsal, bus_equipo, alojamiento, competiciones(" + campos + ")").eq("dni_atleta", dni),
      db.from("inscripciones_pruebas")
        .select("id_prueba_competicion, resultado, puesto, pruebas_competicion(id_competicion, nombre_prueba_competicion, hora_prueba)").eq("dni_atleta", dni),
      db.from("puntuaciones_equipo").select("clasificaciones_equipos(id_competicion, nombre_clasificacion, puesto)").eq("dni_atleta", dni),
      entrenador ? db.from("competiciones")
        .select(campos + ", fecha_limite_inscripcion, oferta_bus, oferta_alojamiento, pruebas_competicion(id_prueba_competicion, nombre_prueba_competicion, hora_prueba, pruebas(categoria))")
        .eq("dni_entrenador", entrenador).order("fecha_inicio") : { data: [] },
      atleta ? db.from("solicitudes_inscripcion").select("id_solicitud, id_competicion, estado").eq("dni_atleta", dni)
        .order("fecha_solicitud", { ascending: false }) : { data: [] },
    ]);
    caja.replaceChildren();
    const error = part.error || insc.error || punt.error || todas.error || sol.error;
    if (error) return caja.append(el("p", "No se han podido cargar las competiciones: " + error.message, "aviso error"));

    // De la más nueva a la más antigua; las que no tienen fecha, al principio
    const suyas = part.data.filter((x) => x.competiciones)
      .sort((x, y) => (y.competiciones.fecha_inicio || "9999").localeCompare(x.competiciones.fecha_inicio || "9999"));

    // Tras inscribirse o anular: vuelve a pedir los datos y lo cuenta arriba
    async function avisar(texto, tipo = "ok") {
      if (tipo === "ok") { await deAtleta(destino, opciones); if (opciones.alCambiar) opciones.alCambiar(); }
      const p = el("p", texto, "aviso " + tipo);
      p.setAttribute("role", "status"); p.tabIndex = -1;
      destino.querySelectorAll(":scope > .aviso").forEach((a) => a.remove());
      destino.prepend(p);
      p.focus();
    }
    function boton(texto, c, clase, alPulsar) {
      const b = el("button", texto, "boton pequeno" + clase);
      b.type = "button"; b.setAttribute("aria-label", texto + ": " + nombre(c));
      b.addEventListener("click", () => alPulsar(b));
      return b;
    }
    // Lo que puede hacer el atleta con una competición que aún no ha pasado.
    // Las de un entrenador anterior no salen en "todas": esas no se tocan.
    function acciones(id, x) {
      const c = atleta && todas.data.find((y) => y.id_competicion === id);
      if (!c || esPasada(c)) return [];
      const caja = el("div", null, "acciones acciones-competicion"), avisos = { alGuardar: avisar, alFallar: (t) => avisar(t, "error") };
      if (plazoCerrado(c) || !c.fecha_limite_inscripcion) {
        if (x) return [el("p", "El plazo está cerrado: para cualquier cambio, habla con tu entrenador.", "ayuda aviso-plazo")];
        const solicitud = sol.data.find((s) => s.id_competicion === id);      // la última
        if (solicitud && solicitud.estado === "pendiente") {
          caja.append(boton("Retirar solicitud", c, " secundario", (b) => window.Cronos.inscribirme.anularSolicitud(b, { c, solicitud, ...avisos })));
          return [el("p", "Solicitud enviada: esperando la respuesta de tu entrenador.", "aviso-plazo"), caja];
        }
        caja.append(boton("Solicitar plaza", c, " secundario", () => window.Cronos.inscribirme.abrir({ c, solicitar: true, atleta, alGuardar: avisar })));
        return [...(solicitud && solicitud.estado === "rechazada" ? [el("p", "Tu entrenador no ha podido aceptar tu última solicitud.", "aviso-plazo")] : []), caja];
      }
      if (!x) caja.append(boton("Inscribirme", c, "", () => window.Cronos.inscribirme.abrir({ c, atleta, alGuardar: avisar })));
      else {
        const suya = { ...x, pruebas: insc.data.filter((i) => valor(i.pruebas_competicion, "id_competicion") === id).map((i) => i.id_prueba_competicion) };
        caja.append(boton("Cambiar", c, " secundario", () => window.Cronos.inscribirme.abrir({ c, suya, atleta, alGuardar: avisar })),
          boton("Anular inscripción", c, " secundario", (b) => window.Cronos.inscribirme.anular(b, { c, ...avisos })));
      }
      return [caja];
    }

    function fila(x) {
      const c = x.competiciones, pasada = esPasada(c), li = el("li"), titulo = el(enlazar ? "a" : "strong", nombre(c));
      if (enlazar) titulo.href = "competiciones.html#" + c.id_competicion;
      li.append(titulo, el("p", [fechas(c), c.lugar].filter(Boolean).join(" · "), "muted sin-margen"));
      const textos = pruebasDe({ pruebas_competicion: insc.data.map((i) => ({ ...i, ...(Array.isArray(i.pruebas_competicion) ? i.pruebas_competicion[0] : i.pruebas_competicion) }))
        .filter((i) => i.id_competicion === c.id_competicion) })
        .map((i) => i.nombre_prueba_competicion + (pasada || i.resultado ? ": " + resultado(i) : hora(i) ? " · " + hora(i) + " h" : ""));
      for (const { clasificaciones_equipos: q } of punt.data.filter((p) => valor(p.clasificaciones_equipos, "id_competicion") === c.id_competicion))
        textos.push("Puntúa en equipo: " + q.nombre_clasificacion + (q.puesto ? " · " + q.puesto + ".º" : ""));
      if (!pasada) textos.push(x.dorsal != null ? "Dorsal " + x.dorsal : null, x.bus_equipo ? "Bus: " + SI_NO[x.bus_equipo] : null,
        x.alojamiento ? "Alojamiento: " + SI_NO[x.alojamiento] : null);
      if (textos.some(Boolean)) li.append(chips(textos));
      if (!pasada) li.append(...acciones(c.id_competicion, x));
      return li;
    }
    function otra(c) {
      const li = el("li");
      li.append(el("strong", nombre(c)), el("p", [fechas(c), c.lugar].filter(Boolean).join(" · "), "muted sin-margen"));
      li.append(chips([plazo(c), c.oferta_bus ? "Con bus" : null, c.oferta_alojamiento ? "Con alojamiento" : null]));
      const pruebas = pruebasDe(c);
      if (pruebas.length) {
        const mas = el("details", null, "ver-programa"), ul = el("ul", null, "programa");
        mas.append(el("summary", pruebas.length === 1 ? "Ver la prueba" : "Ver las " + pruebas.length + " pruebas"), ul);
        for (const p of pruebas) ul.append(el("li", [hora(p) ? hora(p) + " h" : null, p.nombre_prueba_competicion].filter(Boolean).join(" · ")));
        li.append(mas);
      }
      li.append(...acciones(c.id_competicion));
      return li;
    }
    function bloque(titulo, filas, nota) {
      if (!filas.length) return;
      const ul = el("ul", null, "lista");
      ul.append(...filas);
      if (titulo) caja.append(el("h3", titulo, "titulo-competiciones"));
      if (nota) caja.append(el("p", nota, "muted"));
      caja.append(ul);
    }

    if (!suyas.length) caja.append(el("p", vacio, "muted"));
    if (!entrenador) return bloque(null, suyas.map(fila));
    const ids = new Set(suyas.map((x) => x.competiciones.id_competicion));
    // Las próximas, empezando por la más cercana
    bloque("Próximas", suyas.filter((x) => !esPasada(x.competiciones)).reverse().map(fila));
    bloque("Otras de tu entrenador", todas.data.filter((c) => !ids.has(c.id_competicion) && !esPasada(c)).map(otra),
      "Puedes inscribirte tú hasta el día que acaba el plazo. Después, puedes pedírselo a tu entrenador.");
    bloque("Pasadas", suyas.filter((x) => esPasada(x.competiciones)).map(fila));
  }

  window.Cronos.comp = { TIPOS, FASES, SI_NO, nombre, fin, esPasada, plazoCerrado, hora, fechas, plazo, pruebasDe, resultado, chips, llano, casilla, casillasPruebas, deAtleta };
})();
