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

  // ---------------------------------------------------------------
  // Las competiciones de un atleta (solo lectura)
  //   entrenador: DNI de su entrenador, para enseñar también las próximas en
  //               las que no participa (solo en el panel del atleta)
  //   enlazar:    true para que el nombre lleve a la competición (entrenador)
  // ---------------------------------------------------------------
  async function deAtleta(destino, { dni, entrenador = null, enlazar = false, vacio }) {
    const caja = el("div");
    caja.append(el("p", "Cargando…", "muted"));
    destino.replaceChildren(caja);
    const campos = "id_competicion, nombre_competicion, temporada, fecha_inicio, fecha_fin, lugar";
    const [part, insc, punt, todas] = await Promise.all([
      db.from("atletas_competiciones").select("dorsal, bus_equipo, alojamiento, competiciones(" + campos + ")").eq("dni_atleta", dni),
      db.from("inscripciones_pruebas")
        .select("resultado, puesto, pruebas_competicion(id_competicion, nombre_prueba_competicion, hora_prueba)").eq("dni_atleta", dni),
      db.from("puntuaciones_equipo").select("clasificaciones_equipos(id_competicion, nombre_clasificacion, puesto)").eq("dni_atleta", dni),
      entrenador ? db.from("competiciones")
        .select(campos + ", fecha_limite_inscripcion, oferta_bus, oferta_alojamiento, pruebas_competicion(nombre_prueba_competicion, hora_prueba)")
        .eq("dni_entrenador", entrenador).order("fecha_inicio") : { data: [] },
    ]);
    caja.replaceChildren();
    const error = part.error || insc.error || punt.error || todas.error;
    if (error) return caja.append(el("p", "No se han podido cargar las competiciones: " + error.message, "aviso error"));

    // De la más nueva a la más antigua; las que no tienen fecha, al principio
    const suyas = part.data.filter((x) => x.competiciones)
      .sort((x, y) => (y.competiciones.fecha_inicio || "9999").localeCompare(x.competiciones.fecha_inicio || "9999"));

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
      "Si quieres ir a alguna, díselo a tu entrenador para que te apunte.");
    bloque("Pasadas", suyas.filter((x) => esPasada(x.competiciones)).map(fila));
  }

  window.Cronos.comp = { TIPOS, FASES, SI_NO, nombre, fin, esPasada, plazoCerrado, hora, fechas, plazo, pruebasDe, resultado, chips, deAtleta };
})();
