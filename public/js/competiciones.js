// =====================================================================
// COMPETICIONES DEL ENTRENADOR (competiciones.html)
//   1. Lista: próximas y pasadas. Crear, editar y borrar.
//   2. Una competición (competiciones.html#id), en cuatro apartados:
//      pruebas, inscritos, resultados y equipos.
//
// Sigue el diagrama:
//   Entrenador 1──N Competición 1──N Prueba de competición N──1 Prueba
//   Atleta N──M Competición              (participa en: dorsal, bus, alojamiento)
//   Atleta N──M Prueba de competición    (está inscrita en: resultado, puesto)
//   Atleta N──M Clasificación por equipo (puntúa en, con una prueba)
// Lo que toca varias tablas se guarda con las funciones de la migración 015.
// =====================================================================
(function () {
  const { db, $, el, abrirPanel, avisoGeneral, hoyTexto, confirmado } = window.Cronos;
  const { sumarDias, aTexto } = window.Cronos.cal;
  const { fechaCorta } = window.Cronos.tests;
  const { TIPOS, FASES, nombre, esPasada, plazoCerrado, hora, fechas, plazo, pruebasDe, chips, llano, casilla, casillasPruebas } = window.Cronos.comp;

  const APARTADOS = { pruebas: "Pruebas", inscritos: "Inscritos", resultados: "Resultados", equipos: "Equipos" };
  // Un tiempo (21:44, 1:53.40), una marca (12.31, 6,45), unos puntos (5210) o dnf, dns, dq
  const RESULTADO = /^(dnf|dns|dq|\d{1,4}([.,]\d{1,2})?|\d{1,2}(:[0-5]\d){1,2}([.,]\d{1,2})?)$/i;
  const SIN_PUESTO = /^(dnf|dns|dq)$/i;

  const estado = { dni: null, competiciones: [], pruebas: [], atletas: [], pasadas: false, id: null, apartado: "pruebas", editando: null };

  const actual = () => estado.competiciones.find((c) => c.id_competicion === estado.id);
  const elAtleta = (dni) => estado.atletas.find((a) => a.dni_atleta === dni) || { nombre_apellidos: "Atleta de otro grupo" };
  const nombreAtleta = (dni) => elAtleta(dni).nombre_apellidos;
  const limpio = (id) => $(id).value.trim().replace(/\s+/g, " ");
  const cuantos = (n, uno, varios) => n + " " + (n === 1 ? uno : varios);

  // Todas las inscripciones en pruebas de una competición, cada una con su prueba
  const inscripcionesDe = (c) => pruebasDe(c).flatMap((p) => (p.inscripciones_pruebas || []).map((i) => ({ ...i, prueba: p })));

  // Solicitudes sin responder, de la más antigua a la más nueva (migración 017).
  // Si ya ha pasado la competición no hay nada que decidir.
  const pendientes = (c) => (esPasada(c) ? [] : (c.solicitudes_inscripcion || []).filter((s) => s.estado === "pendiente"))
    .sort((a, b) => a.fecha_solicitud.localeCompare(b.fecha_solicitud));

  function mostrarOk(texto) {
    const p = $("aviso-ok");
    p.textContent = texto; p.hidden = false;
    clearTimeout(mostrarOk.t); mostrarOk.t = setTimeout(() => { p.hidden = true; }, 6000);
  }

  function errorCampo(id, texto) {
    $("err-" + id).textContent = texto || "";
    if (texto) $(id).setAttribute("aria-invalid", "true"); else $(id).removeAttribute("aria-invalid");
  }
  function limpiarErrores(form) {
    form.querySelectorAll(".error-campo").forEach((p) => { p.textContent = ""; });
    form.querySelectorAll("[aria-invalid]").forEach((x) => x.removeAttribute("aria-invalid"));
    form.querySelector(".aviso.error").hidden = true;
  }

  function mensajeError(error) {
    if (!error) return "No se ha guardado. Recarga la página y vuelve a probar.";
    if (error.code === "42501") return "No tienes permiso para hacer este cambio.";
    if (/CRONOS_PRUEBA_DE_OTRA_COMPETICION|CRONOS_CLASIFICACION_NO_ENCONTRADA/.test(error.message) || error.code === "23503")
      return "Algo ha cambiado mientras tanto: recarga la página y vuelve a probar.";
    return "No se ha podido guardar: " + error.message;
  }

  function boton(texto, clase, alPulsar, etiqueta) {
    const b = el("button", texto, clase);
    b.type = "button";
    if (etiqueta) b.setAttribute("aria-label", etiqueta);
    b.addEventListener("click", () => alPulsar(b));
    return b;
  }

  // ---------------------------------------------------------------
  // Cargar
  // ---------------------------------------------------------------
  async function cargar() {
    // Con cada competición viene todo lo suyo: así se cambia de apartado sin esperar
    const [com, pru, atl] = await Promise.all([
      db.from("competiciones").select("*, atletas_competiciones(dni_atleta, dorsal, bus_equipo, alojamiento), " +
        "pruebas_competicion(id_prueba_competicion, nombre_prueba_competicion, fase, hora_prueba, pruebas(id_prueba, disciplina, categoria, tipo), " +
        "inscripciones_pruebas(dni_atleta, resultado, puesto)), " +
        "solicitudes_inscripcion(id_solicitud, dni_atleta, fecha_solicitud, bus_equipo, alojamiento, mensaje, estado, solicitudes_inscripcion_pruebas(id_prueba_competicion)), " +
        "clasificaciones_equipos(id_clasificacion, nombre_clasificacion, categoria, puesto, puntuaciones_equipo(dni_atleta, id_prueba_competicion))")
        .eq("dni_entrenador", estado.dni).order("fecha_inicio"),
      db.from("pruebas").select("id_prueba, nombre_prueba, disciplina, categoria").eq("dni_entrenador", estado.dni),
      db.from("atletas").select("dni_atleta, nombre_apellidos, sexo, categoria_deportiva, nombre_grupo, grupos_entrenamiento!inner(dni_entrenador)")
        .eq("grupos_entrenamiento.dni_entrenador", estado.dni).order("nombre_apellidos"),
    ]);
    const error = com.error || pru.error || atl.error;
    if (error) { avisoGeneral("No se han podido cargar tus competiciones: " + error.message); return false; }
    Object.assign(estado, { competiciones: com.data, pruebas: pru.data, atletas: atl.data });
    const disciplinas = [...new Set(pru.data.map((p) => p.disciplina).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
    $("disciplinas").replaceChildren(...disciplinas.map((d) => new Option(d, d)));
    const categorias = ["Sub-14", "Sub-16", "Sub-18", "Sub-20", "Sub-23", "Sénior", "Máster"].flatMap((c) => [c + " F", c + " M"]);
    $("categorias-prueba").replaceChildren(...[...new Set([...pru.data.map((p) => p.categoria).filter(Boolean), ...categorias])].map((c) => new Option(c, c)));
    return true;
  }

  // Tras guardar: cierra el diálogo, vuelve a pedir los datos y los pinta
  async function terminar(dialogo, texto, foco) {
    if (dialogo) $(dialogo).close();
    avisoGeneral("");
    if (await cargar()) { if (actual()) pintarDetalle(); else pintarLista(); }
    const destino = foco && document.querySelector(foco);
    (destino || $(actual() ? "com-titulo" : "nueva-competicion")).focus();
    mostrarOk(texto);
  }

  // Botones tipo pestaña
  function pestanas(caja, opciones, elegida, alElegir) {
    caja.replaceChildren(...opciones.map(([clave, texto]) => {
      const b = boton(texto, "pestana-grupo", () => {
        alElegir(clave);
        [...caja.children].find((x) => x.dataset.clave === String(clave)).focus();   // se han vuelto a dibujar
      });
      b.dataset.clave = clave;
      b.setAttribute("aria-pressed", String(clave === elegida));
      return b;
    }));
  }

  // ---------------------------------------------------------------
  // 1. Lista
  // ---------------------------------------------------------------
  function pintarLista() {
    const proximas = estado.competiciones.filter((c) => !esPasada(c)), pasadas = estado.competiciones.filter(esPasada).reverse();
    pestanas($("elegir-cuando"), [[false, "Próximas · " + proximas.length], [true, "Pasadas · " + pasadas.length]], estado.pasadas,
      (v) => { estado.pasadas = v; pintarLista(); });
    const visibles = estado.pasadas ? pasadas : proximas;
    $("cuantas").textContent = visibles.length ? "" : estado.pasadas ? "Todavía no hay competiciones pasadas."
      : "No tienes competiciones próximas. Pulsa «Nueva competición» para añadir una.";
    $("lista-competiciones").replaceChildren(...visibles.map((c) => {
      const li = el("li"), a = el("a", null, "fila-competicion"), texto = el("span"), insc = inscripcionesDe(c);
      a.href = "#" + c.id_competicion;
      texto.append(el("strong", nombre(c)), el("span", [fechas(c), c.lugar, TIPOS[c.tipo]].filter(Boolean).join(" · "), "muted"));
      const conResultado = insc.filter((i) => i.resultado).length;
      a.append(texto, chips([cuantos((c.pruebas_competicion || []).length, "prueba", "pruebas"), cuantos((c.atletas_competiciones || []).length, "inscrito", "inscritos"),
        esPasada(c) ? cuantos(conResultado, "resultado", "resultados") + (insc.length > conResultado ? " de " + insc.length : "") : plazo(c)]));
      if (pendientes(c).length) a.lastChild.append(el("span", cuantos(pendientes(c).length, "solicitud por responder", "solicitudes por responder"), "chip chip-aviso"));
      li.append(a);
      return li;
    }));
  }

  // La competición abierta va en la dirección (#id): así funcionan «atrás» y recargar
  function mostrar() {
    estado.id = location.hash.slice(1) || null;
    const c = actual();
    document.querySelectorAll("dialog[open]").forEach((d) => d.close());
    avisoGeneral(estado.id && !c ? "Esa competición ya no existe." : "");
    $("aviso-ok").hidden = true;
    $("vista-lista").hidden = Boolean(c);
    $("vista-detalle").hidden = !c;
    if (c) { estado.apartado = esPasada(c) ? "resultados" : pendientes(c).length ? "inscritos" : "pruebas"; pintarDetalle(); } else pintarLista();
    window.scrollTo(0, 0);
    $(c ? "com-titulo" : "titulo-lista").focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------
  // 2. Una competición
  // ---------------------------------------------------------------
  function pintarDetalle() {
    const c = actual();
    $("com-titulo").textContent = nombre(c);
    $("com-cuando").textContent = [fechas(c), c.lugar].filter(Boolean).join(" · ");
    $("com-chips").replaceChildren(chips([TIPOS[c.tipo], c.oferta_bus ? "Con bus" : "Sin bus", c.oferta_alojamiento ? "Con alojamiento" : "Sin alojamiento",
      esPasada(c) ? "Finalizada" : plazo(c)]));
    const n = { pruebas: (c.pruebas_competicion || []).length, inscritos: (c.atletas_competiciones || []).length,
                resultados: inscripcionesDe(c).filter((i) => i.resultado).length, equipos: (c.clasificaciones_equipos || []).length };
    pestanas($("elegir-apartado"), Object.entries(APARTADOS).map(([k, t]) => [k, t + " · " + n[k]]), estado.apartado,
      (k) => { estado.apartado = k; pintarDetalle(); });
    $("apartado").replaceChildren(...{ pruebas: apartadoPruebas, inscritos: apartadoInscritos, resultados: apartadoResultados, equipos: apartadoEquipos }[estado.apartado](c));
  }

  function anadir(texto, alPulsar) {
    const b = boton(texto, "boton pequeno", alPulsar);
    b.dataset.anadir = "1";
    return b;
  }

  // Tarjeta con un texto a la izquierda y botones a la derecha
  function ficha(textos, botones) {
    const li = el("li", null, "ejercicio"), caja = el("div"), acciones = el("div", null, "acciones");
    caja.append(...textos); acciones.append(...botones); li.append(caja, acciones);
    return li;
  }
  function lista(filas, vacio) {
    if (!filas.length) return el("p", vacio, "muted aviso-vacio");
    const ul = el("ul", null, "lista");
    ul.append(...filas);
    return ul;
  }

  function apartadoPruebas(c) {
    return [anadir("Añadir prueba", () => abrirPrueba()), lista(pruebasDe(c).map((p) => {
      const suyos = (p.inscripciones_pruebas || []).map((i) => nombreAtleta(i.dni_atleta));
      return ficha([el("strong", p.nombre_prueba_competicion),
        el("p", [hora(p) ? hora(p) + " h" : "Sin hora", p.pruebas && TIPOS[p.pruebas.tipo]].filter(Boolean).join(" · "), "muted sin-margen"),
        el("p", suyos.length ? "Corren: " + suyos.join(", ") : "Nadie inscrito todavía", "sin-margen test-datos")],
      [boton("Editar", "boton secundario pequeno", () => abrirPrueba(p), "Editar " + p.nombre_prueba_competicion),
        boton("Borrar", "boton secundario pequeno", (b) => borrar(b, p.nombre_prueba_competicion, "pruebas_competicion", { id_prueba_competicion: p.id_prueba_competicion }),
          "Borrar " + p.nombre_prueba_competicion + ", con sus inscripciones y resultados")]);
    }), "Todavía no hay pruebas. Añade las que vayan a hacer tus atletas.")];
  }

  // Peticiones de atletas que llegan tarde: aceptar abre la inscripción ya rellena
  function solicitudesDe(c) {
    if (!pendientes(c).length) return [];
    const ul = el("ul", null, "lista lista-solicitudes");
    ul.append(...pendientes(c).map((s) => {
      const quien = nombreAtleta(s.dni_atleta), ids = s.solicitudes_inscripcion_pruebas.map((x) => x.id_prueba_competicion);
      const pruebas = pruebasDe(c).filter((p) => ids.includes(p.id_prueba_competicion)).map((p) => p.nombre_prueba_competicion);
      return ficha([el("strong", quien), el("p", pruebas.join(", ") || "Sin pruebas elegidas", "sin-margen"),
        ...(s.mensaje ? [el("p", "«" + s.mensaje + "»", "sin-margen")] : []),
        chips(["Pedida el " + fechaCorta(aTexto(new Date(s.fecha_solicitud))), c.oferta_bus ? "Bus: " + (s.bus_equipo === "si" ? "sí" : "no") : null,
          c.oferta_alojamiento ? "Alojamiento: " + (s.alojamiento === "si" ? "sí" : "no") : null])],
      [boton("Aceptar", "boton pequeno", () => abrirInscripcion(null, s), "Aceptar la solicitud de " + quien),
        boton("Rechazar", "boton secundario pequeno", (b) => rechazar(b, s, quien), "Rechazar la solicitud de " + quien)]);
    }));
    return [el("h2", "Solicitudes fuera de plazo", "titulo-competiciones"), ul];
  }

  async function rechazar(b, s, quien) {
    if (!confirmado(b, "la solicitud de " + quien)) return;
    b.disabled = true;
    const { data, error } = await db.from("solicitudes_inscripcion").update({ estado: "rechazada" })
      .eq("id_solicitud", s.id_solicitud).eq("estado", "pendiente").select("id_solicitud");
    if (error || !data.length) { b.disabled = false; return avisoGeneral(error ? mensajeError(error) : "Esa solicitud ya no está pendiente. Recarga la página."); }
    await terminar(null, "Solicitud de " + quien + " rechazada. Lo verá en su panel.", "#apartado button");
  }

  function apartadoInscritos(c) {
    const libres = estado.atletas.some((a) => !(c.atletas_competiciones || []).some((x) => x.dni_atleta === a.dni_atleta));
    const filas = [...(c.atletas_competiciones || [])].sort((a, b) => nombreAtleta(a.dni_atleta).localeCompare(nombreAtleta(b.dni_atleta), "es")).map((x) => {
      const quien = nombreAtleta(x.dni_atleta);
      const pruebas = inscripcionesDe(c).filter((i) => i.dni_atleta === x.dni_atleta).map((i) => i.prueba.nombre_prueba_competicion);
      return ficha([el("strong", quien), el("p", pruebas.join(", ") || "Sin pruebas asignadas", "sin-margen"),
        chips([x.dorsal != null ? "Dorsal " + x.dorsal : "Sin dorsal", c.oferta_bus ? "Bus: " + (x.bus_equipo === "si" ? "sí" : "no") : null,
          c.oferta_alojamiento ? "Alojamiento: " + (x.alojamiento === "si" ? "sí" : "no") : null])],
      [boton("Editar", "boton secundario pequeno", () => abrirInscripcion(x), "Editar la inscripción de " + quien),
        boton("Quitar", "boton secundario pequeno", (b) => borrar(b, "la inscripción de " + quien, "atletas_competiciones", { id_competicion: c.id_competicion, dni_atleta: x.dni_atleta }),
          "Quitar a " + quien + " de la competición, con sus resultados")]);
    });
    const caja = solicitudesDe(c);
    if (libres) caja.push(anadir("Inscribir atleta", () => abrirInscripcion()));
    else caja.push(el("p", estado.atletas.length ? "Todos tus atletas están inscritos." : "Aún no tienes atletas en tus grupos.", "muted"));
    if (c.oferta_bus || c.oferta_alojamiento) {
      const si = (campo) => (c.atletas_competiciones || []).filter((x) => x[campo] === "si").length;
      caja.push(el("p", [c.oferta_bus ? "Bus: " + cuantos(si("bus_equipo"), "plaza", "plazas") : null,
        c.oferta_alojamiento ? "Alojamiento: " + cuantos(si("alojamiento"), "plaza", "plazas") : null].filter(Boolean).join(" · "), "plazas"));
    }
    return [...caja, lista(filas, "Nadie inscrito todavía.")];
  }

  // Resultados: una tarjeta por prueba, con todos sus inscritos a la vez
  function apartadoResultados(c) {
    if (c.fecha_inicio > hoyTexto()) return [el("p", "Aún no se ha disputado: podrás apuntar los resultados desde el " + fechaCorta(c.fecha_inicio) + ".", "muted aviso-vacio")];
    const conGente = pruebasDe(c).filter((p) => (p.inscripciones_pruebas || []).length);
    if (!conGente.length) return [el("p", "Para apuntar resultados, primero inscribe a tus atletas en alguna prueba.", "muted aviso-vacio")];
    return conGente.map((p, n) => {
      const form = el("form", null, "tarjeta form-resultados");
      form.noValidate = true;
      form.dataset.prueba = p.id_prueba_competicion;
      form.append(el("h2", p.nombre_prueba_competicion));
      if (!n) form.append(el("p", "Escribe un tiempo (21:44 o 1:53.40), una marca (6,45) o dnf (no terminó), dns (no salió) o dq (descalificado).", "ayuda"));
      const filas = [...p.inscripciones_pruebas].sort((a, b) => (a.puesto || 9999) - (b.puesto || 9999) || nombreAtleta(a.dni_atleta).localeCompare(nombreAtleta(b.dni_atleta), "es"))
        .map((i, k) => {
          const caja = el("div", null, "fila-registro"), datos = el("div", null, "dos-datos"), quien = nombreAtleta(i.dni_atleta), id = "res-" + n + "-" + k;
          const campo = (que, valor, max) => {
            const div = el("div", null, "campo"), label = el("label", que), input = el("input");
            input.id = id + "-" + que.toLowerCase(); input.type = "text"; input.maxLength = max; input.autocomplete = "off"; input.value = valor ?? "";
            if (que === "Puesto") input.inputMode = "numeric";
            input.setAttribute("aria-label", que + " de " + quien); input.setAttribute("aria-describedby", "err-" + id);
            label.htmlFor = input.id;
            div.append(label, input); datos.append(div);
            return input;
          };
          const res = campo("Resultado", i.resultado, 12), pue = campo("Puesto", i.puesto, 5), err = el("p", "", "error-campo");
          err.id = "err-" + id; err.setAttribute("aria-live", "polite");
          caja.append(el("strong", quien), datos, err);
          form.append(caja);
          return { i, res, pue, err };
        });
      const guardar = el("button", "Guardar resultados", "boton pequeno"), fallo = el("p", "", "aviso error");
      guardar.type = "submit"; guardar.setAttribute("aria-label", "Guardar resultados de " + p.nombre_prueba_competicion);
      fallo.hidden = true; fallo.setAttribute("role", "alert");
      form.append(fallo, guardar);
      form.addEventListener("submit", (ev) => { ev.preventDefault(); guardarResultados(p, filas, guardar, fallo); });
      return form;
    });
  }

  // Comprueba un resultado y su puesto: { error, campo } o { resultado, puesto }
  function revisar(resultado, puesto) {
    const r = resultado.trim(), p = puesto.trim();
    if (r && !RESULTADO.test(r)) return { campo: "res", error: "Escríbelo como 21:44, 1:53.40, 6,45, dnf, dns o dq." };
    if (p && !/^[1-9]\d*$/.test(p)) return { campo: "pue", error: "El puesto es un número: 1, 2, 3…" };
    if (p && !r) return { campo: "res", error: "Escribe también el resultado." };
    if (p && SIN_PUESTO.test(r)) return { campo: "pue", error: "Con " + r.toLowerCase() + " no hay puesto: déjalo vacío." };
    return { resultado: (SIN_PUESTO.test(r) ? r.toLowerCase() : r) || null, puesto: p ? Number(p) : null };
  }

  async function guardarResultados(p, filas, botonGuardar, fallo) {
    if (botonGuardar.disabled) return;
    const cambios = [];
    let primero = null;
    for (const f of filas) {
      const dato = revisar(f.res.value, f.pue.value);
      f.err.textContent = dato.error || "";
      for (const k of ["res", "pue"]) if (dato.campo === k) f[k].setAttribute("aria-invalid", "true"); else f[k].removeAttribute("aria-invalid");
      if (dato.error) primero = primero || f[dato.campo];
      else if (dato.resultado !== (f.i.resultado || null) || dato.puesto !== (f.i.puesto || null))
        cambios.push({ dni_atleta: f.i.dni_atleta, id_prueba_competicion: p.id_prueba_competicion, ...dato });
    }
    if (primero) return primero.focus();
    if (!cambios.length) return mostrarOk("No hay cambios que guardar en " + p.nombre_prueba_competicion + ".");
    botonGuardar.disabled = true;
    fallo.hidden = true;
    // Todos los de la prueba en una sola operación
    const { error } = await db.from("inscripciones_pruebas").upsert(cambios);
    botonGuardar.disabled = false;
    if (error) { fallo.textContent = mensajeError(error); fallo.hidden = false; return; }
    // Solo se cambian los datos de esta prueba: lo que esté a medio escribir en las demás no se pierde
    for (const f of filas) {
      const x = cambios.find((y) => y.dni_atleta === f.i.dni_atleta);
      if (!x) continue;
      const guardado = p.inscripciones_pruebas.find((y) => y.dni_atleta === f.i.dni_atleta);
      Object.assign(guardado, { resultado: x.resultado, puesto: x.puesto });
      f.i = guardado; f.res.value = x.resultado || ""; f.pue.value = x.puesto || "";
    }
    [...$("elegir-apartado").children].find((b) => b.dataset.clave === "resultados").textContent =
      "Resultados · " + inscripcionesDe(actual()).filter((i) => i.resultado).length;
    mostrarOk(cuantos(cambios.length, "resultado guardado", "resultados guardados") + " en " + p.nombre_prueba_competicion + ".");
  }

  function apartadoEquipos(c) {
    if (!inscripcionesDe(c).some((i) => i.resultado) && !(c.clasificaciones_equipos || []).length)
      return [el("p", "Primero apunta los resultados: después podrás decir quién puntuó para el equipo.", "muted aviso-vacio")];
    const filas = [...(c.clasificaciones_equipos || [])].sort((a, b) => (a.puesto || 9999) - (b.puesto || 9999)).map((q) => {
      const puntuan = (q.puntuaciones_equipo || []).map((x) => {
        const p = (c.pruebas_competicion || []).find((y) => y.id_prueba_competicion === x.id_prueba_competicion);
        return nombreAtleta(x.dni_atleta) + (p ? " (" + p.nombre_prueba_competicion + ")" : "");
      });
      return ficha([el("strong", (q.puesto ? q.puesto + ".º · " : "") + q.nombre_clasificacion), el("p", q.categoria || "", "muted sin-margen"),
        el("p", puntuan.length ? "Puntúan: " + puntuan.join(", ") : "Ya no puntúa nadie: edítala o bórrala.", "sin-margen test-datos")],
      [boton("Editar", "boton secundario pequeno", () => abrirEquipo(q), "Editar " + q.nombre_clasificacion),
        boton("Borrar", "boton secundario pequeno", (b) => borrar(b, q.nombre_clasificacion, "clasificaciones_equipos", { id_clasificacion: q.id_clasificacion }), "Borrar " + q.nombre_clasificacion)]);
    });
    return [anadir("Añadir clasificación", () => abrirEquipo()), lista(filas, "Todavía no hay clasificaciones por equipos.")];
  }

  // Borrar algo: pide una segunda pulsación. Lo que cuelga de ello se borra
  // solo (claves ajenas "on delete cascade" y trigger de la 006).
  async function borrar(b, que, tabla, filtro) {
    if (!confirmado(b, que)) return;
    b.disabled = true;
    let q = db.from(tabla).delete();
    for (const [k, v] of Object.entries(filtro)) q = q.eq(k, v);
    const { data, error } = await q.select(Object.keys(filtro)[0]);
    if (error || !data.length) { b.disabled = false; return avisoGeneral("No se ha podido borrar" + (error ? ": " + error.message : ". Recarga la página y vuelve a probar.")); }
    if (tabla === "competiciones") {      // vuelve a la lista
      estado.id = null; history.replaceState(null, "", location.pathname);
      $("vista-detalle").hidden = true; $("vista-lista").hidden = false;
    }
    await terminar(null, "Hecho: se ha borrado " + que + ".", tabla === "competiciones" ? null : "#apartado [data-anadir]");
  }

  // ---------------------------------------------------------------
  // 3. Formularios
  // ---------------------------------------------------------------

  // Lo común a los cuatro: errores en el primer campo, botón y aviso de fallo.
  // "accion" guarda y devuelve { data, error, fallo } (fallo: ya está explicado)
  async function enviar(form, botonId, errorId, accion, despues) {
    const mal = form.querySelector("[aria-invalid]");
    if (mal) return (mal.matches("fieldset") ? mal.querySelector("input") || mal : mal).focus();
    const b = $(botonId), texto = b.textContent;
    b.disabled = true; b.textContent = "Guardando…";
    $(errorId).hidden = true;
    const r = await accion();
    b.disabled = false; b.textContent = texto;
    if (r.fallo) return;
    if (r.error || (r.data && Array.isArray(r.data) && !r.data.length)) {
      $(errorId).textContent = mensajeError(r.error);
      $(errorId).hidden = false;
      return;
    }
    await despues(r.data);
  }

  // ---- Competición ----
  function abrirCompeticion(c) {
    estado.editando = c || null;
    limpiarErrores($("form-competicion"));
    $("titulo-competicion").textContent = c ? "Editar competición" : "Nueva competición";
    $("com-nombre").value = c ? c.nombre_competicion : "";
    $("com-temporada").value = c ? c.temporada : hoyTexto().slice(0, 4);
    $("com-tipo").value = (c && c.tipo) || "AL";
    $("com-inicio").value = (c && c.fecha_inicio) || "";
    $("com-fin").value = (c && c.fecha_fin) || "";
    $("com-limite").value = (c && c.fecha_limite_inscripcion) || "";
    $("com-lugar").value = (c && c.lugar) || "";
    $("com-bus").checked = Boolean(c && c.oferta_bus);
    $("com-alojamiento").checked = Boolean(c && c.oferta_alojamiento);
    avisarOferta();
    $("dialogo-competicion").showModal();
    $("com-nombre").focus();
  }

  // Al elegir el inicio propone el fin (el mismo día), el límite (10 días antes)
  // y, si es nueva y no se ha cambiado, el año como temporada
  function proponerFechas() {
    const inicio = $("com-inicio").value;
    if (!inicio || inicio < "2000") return;      // año a medio escribir
    if (!estado.editando && $("com-temporada").value === hoyTexto().slice(0, 4)) $("com-temporada").value = inicio.slice(0, 4);
    if (!$("com-fin").value || $("com-fin").value < inicio) $("com-fin").value = inicio;
    if (!$("com-limite").value) {
      const diez = sumarDias(inicio, -10);
      $("com-limite").value = diez < hoyTexto() && inicio >= hoyTexto() ? inicio : diez;
    }
  }

  // Si deja de haber bus o alojamiento, avisa de cuántos lo tenían pedido
  function avisarOferta() {
    const inscritos = (estado.editando && estado.editando.atletas_competiciones) || [];
    const pierden = [["com-bus", "bus_equipo", "el bus"], ["com-alojamiento", "alojamiento", "el alojamiento"]]
      .map(([id, campo, que]) => [$(id).checked ? 0 : inscritos.filter((x) => x[campo] === "si").length, que]).filter(([n]) => n)
      .map(([n, que]) => cuantos(n, "atleta tenía", "atletas tenían") + " pedido " + que);
    $("aviso-oferta").textContent = pierden.length ? pierden.join(" y ") + ": al guardar quedará como «no ofertado»." : "";
    $("aviso-oferta").hidden = !pierden.length;
  }

  function guardarCompeticion(ev) {
    ev.preventDefault();
    const previa = estado.editando, datos = {
      nombre_competicion: limpio("com-nombre"), temporada: limpio("com-temporada"), tipo: $("com-tipo").value,
      fecha_inicio: $("com-inicio").value, fecha_fin: $("com-fin").value, fecha_limite_inscripcion: $("com-limite").value,
      lugar: limpio("com-lugar"), oferta_bus: $("com-bus").checked, oferta_alojamiento: $("com-alojamiento").checked };
    const repetida = estado.competiciones.some((c) => c !== previa && llano(nombre(c)) === llano(nombre(datos)));
    const YA = "Ya tienes una competición con ese nombre en esa temporada.";
    errorCampo("com-nombre", !datos.nombre_competicion ? "Escribe el nombre." : repetida ? YA : "");
    errorCampo("com-temporada", datos.temporada ? "" : "Escribe la temporada, por ejemplo 2027.");
    errorCampo("com-inicio", datos.fecha_inicio ? "" : "Elige la fecha de inicio.");
    errorCampo("com-fin", !datos.fecha_fin ? "Elige la fecha de fin." : datos.fecha_inicio && datos.fecha_fin < datos.fecha_inicio ? "No puede ser antes de la de inicio." : "");
    errorCampo("com-limite", !datos.fecha_limite_inscripcion ? "Elige hasta cuándo se pueden inscribir."
      : datos.fecha_inicio && datos.fecha_limite_inscripcion > datos.fecha_inicio ? "No puede ser después de que empiece la competición." : "");
    errorCampo("com-lugar", datos.lugar ? "" : "Escribe dónde es.");
    return enviar($("form-competicion"), "guardar-competicion", "competicion-error", async () => {
      const r = previa ? await db.from("competiciones").update(datos).eq("id_competicion", previa.id_competicion).select("id_competicion")
        : await db.from("competiciones").insert({ dni_entrenador: estado.dni, ...datos }).select("id_competicion");
      if (r.error && r.error.code === "23505") { errorCampo("com-nombre", YA); $("com-nombre").focus(); return { fallo: true }; }
      return r;
    }, async (data) => {
      if (previa) return terminar("dialogo-competicion", "Competición actualizada.", "#editar-competicion");
      // Recién creada: se abre, para seguir con sus pruebas
      $("dialogo-competicion").close();
      if (!(await cargar())) return;
      history.pushState(null, "", "#" + data[0].id_competicion);
      mostrar();
      mostrarOk("Competición creada. Ahora añade sus pruebas.");
    });
  }

  // ---- Prueba ----
  // «Prueba» es el catálogo del entrenador (1500 m AL Sub-23 F) y «prueba de
  // competición» es esa prueba en una competición, con su fase y su hora
  function abrirPrueba(p) {
    estado.editando = p || null;
    limpiarErrores($("form-prueba"));
    const cat = (p && p.pruebas) || {};
    $("titulo-prueba").textContent = p ? "Editar prueba" : "Añadir prueba";
    $("pru-disciplina").value = cat.disciplina || "";
    $("pru-categoria").value = cat.categoria || "";
    $("pru-tipo").value = cat.tipo || actual().tipo || "AL";
    $("pru-fase").value = (p && p.fase) || "unica";
    $("pru-hora").value = p ? hora(p) : "";
    $("dialogo-prueba").showModal();
    $("pru-disciplina").focus();
  }

  function guardarPrueba(ev) {
    ev.preventDefault();
    const c = actual(), previa = estado.editando, disciplina = limpio("pru-disciplina"), categoria = limpio("pru-categoria"), tipo = $("pru-tipo").value, fase = $("pru-fase").value;
    const nombrePrueba = disciplina + " " + categoria + (fase === "unica" ? "" : " · " + FASES[fase].toLowerCase());
    const repetida = (c.pruebas_competicion || []).some((p) => p !== previa && llano(p.nombre_prueba_competicion) === llano(nombrePrueba));
    errorCampo("pru-disciplina", !disciplina ? "Escribe la disciplina." : repetida ? "Esa prueba ya está en la competición." : "");
    errorCampo("pru-categoria", categoria ? "" : "Escribe la categoría.");
    return enviar($("form-prueba"), "guardar-prueba", "prueba-error", async () => {
      // Si ya está en el catálogo se usa la misma; si no, se añade
      const nombreCatalogo = [disciplina, tipo, categoria].join(" ");
      let suya = estado.pruebas.find((p) => llano(p.nombre_prueba) === llano(nombreCatalogo));
      if (!suya) {
        const nueva = await db.from("pruebas").insert({ dni_entrenador: estado.dni, nombre_prueba: nombreCatalogo, disciplina, categoria, tipo })
          .select("id_prueba, nombre_prueba, disciplina, categoria");
        if (nueva.error || !nueva.data.length) return nueva;
        suya = nueva.data[0];
        estado.pruebas.push(suya);
      }
      const datos = { nombre_prueba_competicion: nombrePrueba, id_prueba: suya.id_prueba, fase, hora_prueba: $("pru-hora").value || null };
      return previa ? db.from("pruebas_competicion").update(datos).eq("id_prueba_competicion", previa.id_prueba_competicion).select("id_prueba_competicion")
        : db.from("pruebas_competicion").insert({ id_competicion: c.id_competicion, ...datos }).select("id_prueba_competicion");
    }, () => terminar("dialogo-prueba", previa ? "Prueba actualizada." : "Prueba añadida: " + nombrePrueba + ".", "#apartado [data-anadir]"));
  }

  // ---- Inscripción ----
  // x: inscripción que se edita · s: solicitud que se acepta · nada: una nueva
  function abrirInscripcion(x, s) {
    const c = actual(), previo = x || s;
    estado.editando = x || null;
    estado.solicitud = s || null;
    limpiarErrores($("form-inscripcion"));
    $("titulo-inscripcion").textContent = s ? "Aceptar a " + nombreAtleta(s.dni_atleta) : x ? "Inscripción de " + nombreAtleta(x.dni_atleta) : "Inscribir atleta";
    $("fuera-de-plazo").hidden = Boolean(x) || !plazoCerrado(c) || esPasada(c);
    $("fuera-de-plazo").textContent = "Fuera de plazo: terminó el " + fechaCorta(c.fecha_limite_inscripcion || hoyTexto()) + ". Puedes inscribirlo si la organización todavía lo admite.";
    $("campo-ins-atleta").hidden = Boolean(previo);
    const libres = estado.atletas.filter((a) => !(c.atletas_competiciones || []).some((y) => y.dni_atleta === a.dni_atleta));
    $("ins-atleta").replaceChildren(...(previo ? [new Option(nombreAtleta(previo.dni_atleta), previo.dni_atleta)] : libres.map((a) => new Option(a.nombre_apellidos + " · " + a.nombre_grupo, a.dni_atleta))));
    $("ins-dorsal").value = x && x.dorsal != null ? x.dorsal : "";
    $("ins-bus").checked = Boolean(previo && previo.bus_equipo === "si");
    $("ins-alojamiento").checked = Boolean(previo && previo.alojamiento === "si");
    $("campo-ins-bus").hidden = !c.oferta_bus;
    $("campo-ins-alojamiento").hidden = !c.oferta_alojamiento;
    const falta = [c.oferta_bus ? null : "bus", c.oferta_alojamiento ? null : "alojamiento"].filter(Boolean);
    $("ins-sin-oferta").hidden = !falta.length;
    $("ins-sin-oferta").textContent = "Esta competición no tiene " + falta.join(" ni ") + ".";
    pintarCasillasPruebas();
    $("dialogo-inscripcion").showModal();
    $("guardar-inscripcion").textContent = s ? "Aceptar e inscribir" : "Guardar";
    if (previo) $("titulo-inscripcion").tabIndex = -1;
    $(previo ? "titulo-inscripcion" : "ins-atleta").focus();
  }

  function pintarCasillasPruebas() {
    const c = actual(), dni = $("ins-atleta").value, a = elAtleta(dni), pruebas = pruebasDe(c);
    const suyas = inscripcionesDe(c).filter((i) => i.dni_atleta === dni);
    $("ayuda-ins-pruebas").textContent = !pruebas.length ? "Esta competición aún no tiene pruebas: puedes inscribirlo ya y elegirlas después."
      : estado.solicitud ? "Salen marcadas las que ha pedido." : estado.editando ? "" : "Salen marcadas las de su categoría. Elige una o varias.";
    $("casillas-pruebas").replaceChildren(...casillasPruebas(c, "ins-prueba", estado.editando ? suyas.map((i) => i.prueba.id_prueba_competicion)
      : estado.solicitud ? estado.solicitud.solicitudes_inscripcion_pruebas.map((x) => x.id_prueba_competicion) : null, a,
      (p) => (suyas.find((i) => i.prueba === p) || {}).resultado));
    avisarResultado();
  }

  const pruebasMarcadas = () => [...$("casillas-pruebas").querySelectorAll("input:checked")].map((i) => i.value);

  // Quitarlo de una prueba con resultado lo borra: que se sepa antes de guardar
  function avisarResultado() {
    const marcadas = pruebasMarcadas(), pierde = !estado.editando ? [] : inscripcionesDe(actual())
      .filter((i) => i.dni_atleta === estado.editando.dni_atleta && i.resultado && !marcadas.includes(i.prueba.id_prueba_competicion));
    $("aviso-resultado").hidden = !pierde.length;
    $("aviso-resultado").textContent = pierde.length ? "Al guardar se borrará su resultado en " + pierde.map((i) => i.prueba.nombre_prueba_competicion).join(" y ") + "." : "";
  }

  function guardarInscripcion(ev) {
    ev.preventDefault();
    const c = actual(), previa = estado.editando, dni = $("ins-atleta").value, dorsal = $("ins-dorsal").value.trim(), pruebas = pruebasMarcadas();
    const otro = (c.atletas_competiciones || []).find((x) => x.dni_atleta !== dni && dorsal && x.dorsal === Number(dorsal));
    const sinPrueba = (c.pruebas_competicion || []).length && !pruebas.length;
    errorCampo("ins-pruebas", sinPrueba ? "Elige al menos una prueba." : "");
    errorCampo("ins-dorsal", dorsal && !/^\d+$/.test(dorsal) ? "El dorsal es un número." : otro ? "Ese dorsal ya lo lleva " + nombreAtleta(otro.dni_atleta) + "." : "");
    return enviar($("form-inscripcion"), "guardar-inscripcion", "inscripcion-error", () => db.rpc("guardar_inscripcion", {
      p_dni_atleta: dni, p_id_competicion: c.id_competicion, p_pruebas: pruebas,
      p_datos: { dorsal: dorsal ? Number(dorsal) : null, bus_equipo: !c.oferta_bus ? "no ofertado" : $("ins-bus").checked ? "si" : "no",
                 alojamiento: !c.oferta_alojamiento ? "no ofertado" : $("ins-alojamiento").checked ? "si" : "no" },
    }), () => terminar("dialogo-inscripcion", previa ? "Inscripción actualizada." : nombreAtleta(dni) + (estado.solicitud ? ": solicitud aceptada e inscripción guardada." : ": inscripción guardada."), "#apartado [data-anadir]"));
  }

  // ---- Clasificación por equipos ----
  function abrirEquipo(q) {
    const c = actual();
    estado.editando = q || null;
    limpiarErrores($("form-equipo"));
    $("titulo-equipo").textContent = q ? "Editar clasificación" : "Añadir clasificación";
    $("equ-nombre").value = q ? q.nombre_clasificacion : "";
    $("equ-categoria").value = (q && q.categoria) || "";
    $("equ-puesto").value = (q && q.puesto) || "";
    const puntuan = (q && q.puntuaciones_equipo) || [];
    const puntua = (i) => puntuan.some((x) => x.dni_atleta === i.dni_atleta && x.id_prueba_competicion === i.prueba.id_prueba_competicion);
    $("casillas-equipo").replaceChildren(...inscripcionesDe(c).filter((i) => i.resultado || puntua(i)).map((i, n) => {
      const div = casilla("equ-atleta-" + n, i.prueba.id_prueba_competicion, nombreAtleta(i.dni_atleta) + " · " + i.prueba.nombre_prueba_competicion + " · " + (i.resultado || "sin resultado"), puntua(i));
      div.firstChild.dataset.dni = i.dni_atleta;
      return div;
    }));
    $("dialogo-equipo").showModal();
    $("equ-nombre").focus();
  }

  function guardarEquipo(ev) {
    ev.preventDefault();
    const c = actual(), previa = estado.editando, puesto = $("equ-puesto").value.trim();
    const datos = { id_competicion: c.id_competicion, nombre_clasificacion: limpio("equ-nombre"), categoria: limpio("equ-categoria"), puesto: Number(puesto) };
    const atletas = [...$("casillas-equipo").querySelectorAll("input:checked")].map((i) => ({ dni_atleta: i.dataset.dni, id_prueba_competicion: i.value }));
    errorCampo("equ-nombre", datos.nombre_clasificacion ? "" : "Escribe el nombre.");
    errorCampo("equ-categoria", datos.categoria ? "" : "Escribe la categoría.");
    errorCampo("equ-puesto", /^[1-9]\d*$/.test(puesto) ? "" : "Escribe el puesto del equipo: 1, 2, 3…");
    $("err-equ-atletas").textContent = atletas.length ? "" : "Elige al menos un atleta.";
    if (!atletas.length && !$("form-equipo").querySelector("[aria-invalid]")) {
      const primera = $("casillas-equipo").querySelector("input");
      return primera && primera.focus();
    }
    return enviar($("form-equipo"), "guardar-equipo", "equipo-error",
      () => db.rpc("guardar_clasificacion", { p_id_clasificacion: previa ? previa.id_clasificacion : null, p_clasificacion: datos, p_atletas: atletas }),
      () => terminar("dialogo-equipo", previa ? "Clasificación actualizada." : "Clasificación añadida.", "#apartado [data-anadir]"));
  }

  // ---------------------------------------------------------------
  // Arranque
  // ---------------------------------------------------------------
  (async function () {
    const cuenta = await abrirPanel("entrenador");
    if (!cuenta.roles.includes("entrenador")) { $("solo-entrenadores").hidden = false; return; }
    estado.dni = cuenta.perfil.dni;
    for (const id of ["com-tipo", "pru-tipo"]) $(id).replaceChildren(...Object.entries(TIPOS).map(([k, t]) => new Option(t, k)));
    $("pru-fase").replaceChildren(...Object.entries(FASES).map(([k, t]) => new Option(t, k)));
    $("nueva-competicion").addEventListener("click", () => abrirCompeticion());
    $("editar-competicion").addEventListener("click", () => abrirCompeticion(actual()));
    $("borrar-competicion").addEventListener("click", (ev) => borrar(ev.currentTarget, nombre(actual()), "competiciones", { id_competicion: estado.id }));
    $("com-inicio").addEventListener("change", proponerFechas);
    for (const id of ["com-bus", "com-alojamiento"]) $(id).addEventListener("change", avisarOferta);
    $("ins-atleta").addEventListener("change", pintarCasillasPruebas);
    $("casillas-pruebas").addEventListener("change", () => { errorCampo("ins-pruebas", ""); avisarResultado(); });
    // Cada atleta puntúa con una sola prueba: al marcar otra se quita la anterior
    $("casillas-equipo").addEventListener("change", (ev) => {
      $("err-equ-atletas").textContent = "";
      if (ev.target.checked) for (const x of $("casillas-equipo").querySelectorAll("input:checked")) if (x !== ev.target && x.dataset.dni === ev.target.dataset.dni) x.checked = false;
    });
    $("form-competicion").addEventListener("submit", guardarCompeticion);
    $("form-prueba").addEventListener("submit", guardarPrueba);
    $("form-inscripcion").addEventListener("submit", guardarInscripcion);
    $("form-equipo").addEventListener("submit", guardarEquipo);
    document.querySelectorAll("dialog [data-cancelar]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));
    // El error de un campo se quita al corregirlo
    document.querySelectorAll("dialog input[aria-describedby]").forEach((i) => i.addEventListener("input", () => errorCampo(i.id, "")));
    if (!(await cargar())) return;
    window.addEventListener("hashchange", mostrar);
    mostrar();
  })();

  Object.assign(window.Cronos.comp, { revisar });
})();
