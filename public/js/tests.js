// =====================================================================
// TESTS VAM Y 1RM DEL ENTRENADOR (tests.html)
//   1. Elige el test (VAM o 1RM) y el grupo.
//   2. Apunta los resultados de uno o varios atletas y los guarda juntos.
//   3. Ve los valores actuales de cada atleta, su historial y puede borrar.
//   4. Los tests programados están en js/programar-tests.js; «Apuntar resultados»
//      deja en el formulario solo a los atletas convocados.
//
// Sigue el diagrama: Atleta 1──N Test VAM · Atleta 1──N Test 1RM N──1 Ejercicio.
// Las políticas RLS dejan a cada entrenador gestionar los tests de SUS atletas.
// Los resultados se guardan con guardar_tests (migración 018), que además
// quita de los tests programados a quien ya lo ha hecho.
// =====================================================================
(function () {
  const { db, $, el, abrirPanel, avisoGeneral, hoyTexto, fechaLarga, confirmado } = window.Cronos;
  const { calcularVam, calcular1rm, leerNumero, conComa, fechaCorta, ordenar, actuales, nombreEjercicio, filaTest, nombreProgramado, TIPOS } = window.Cronos.tests;

  // Los dos datos que se apuntan de cada atleta en cada test.
  // "columna" es la de la base de datos; min y max evitan errores al teclear.
  const CAMPOS = {
    vam: [
      { columna: "velocidad_ultimo_nivel", etiqueta: "Último nivel (km/h)", ejemplo: "17", decimales: 1, min: 1, max: 30,
        error: "El último nivel tiene que ser un número entre 1 y 30 km/h, con un decimal como mucho." },
      { columna: "segundos_aguantados", etiqueta: "Segundos del siguiente", ejemplo: "45", decimales: 0, min: 0, max: 59,
        error: "Los segundos tienen que ser un número entero entre 0 y 59." },
    ],
    rm: [
      { columna: "carga_kg", etiqueta: "Carga (kg)", ejemplo: "80", decimales: 2, min: 0.01, max: 1000,
        error: "La carga tiene que ser un número mayor que 0 y hasta 1000 kg, con dos decimales como mucho." },
      { columna: "repeticiones", etiqueta: "Repeticiones", ejemplo: "4", decimales: 0, min: 1, max: 10,
        error: "Las repeticiones tienen que ser un número entero entre 1 y 10." },
    ],
  };
  const EXPLICACION = {
    vam: "Test de Brue: apunta la velocidad del último nivel completo y los segundos que aguantó del siguiente. La VAM se calcula sola.",
    rm: "Apunta la carga y las repeticiones que hizo (de 1 a 10). El 1RM se calcula solo con la fórmula de Epley.",
  };

  const estado = { cuenta: null, tipo: "vam", grupo: null, grupos: [], atletas: [], ejercicios: [], tests: [],
                   borrador: {}, programado: null, abiertos: new Set(), carga: 0 };

  let programados = null;      // la lista de tests programados (js/programar-tests.js)

  const atletasDelGrupo = () => estado.atletas.filter((a) => a.nombre_grupo === estado.grupo);

  // Los que salen en el formulario: el grupo o, al apuntar un test programado, los convocados
  const atletasDelFormulario = () => (estado.programado ? estado.atletas.filter((a) => estado.programado.dnis.includes(a.dni_atleta)) : atletasDelGrupo());

  // Lo escrito y sin guardar, para no perderlo al cambiar de test o de grupo
  const claveBorrador = () => (estado.programado ? estado.programado.id_convocatoria : estado.tipo + "|" + estado.grupo);
  function borrador() {
    const clave = claveBorrador();
    return (estado.borrador[clave] = estado.borrador[clave] || {});
  }

  function mostrarOk(texto) {
    const p = $("aviso-ok");
    p.textContent = texto; p.hidden = false;
    p.scrollIntoView({ block: "nearest" });
    clearTimeout(mostrarOk.t); mostrarOk.t = setTimeout(() => { p.hidden = true; }, 6000);
  }

  function errorCampo(input, caja, texto) {
    caja.textContent = texto || "";
    if (texto) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
  }

  function mensajeError(error) {
    const m = (error && (error.message || String(error))) || "";
    if (error.code === "42501" || m.includes("row-level security")) return "No tienes permiso para guardar tests de estos atletas.";
    if (error.code === "23514") return "Algún dato no es válido. Revisa los números.";
    return "No se ha podido guardar: " + m;
  }

  // ---------------------------------------------------------------
  // Pestañas: tipo de test y grupo
  // ---------------------------------------------------------------
  function pintarPestanas(caja, opciones, elegida, alElegir) {
    caja.replaceChildren();
    for (const [id, texto] of opciones) {
      const b = el("button", texto, "pestana-grupo");
      b.type = "button";
      b.setAttribute("aria-pressed", String(id === elegida));
      b.addEventListener("click", () => {
        alElegir(id);
        [...caja.children].find((x) => x.textContent === texto).focus();   // el botón se ha vuelto a dibujar
      });
      caja.append(b);
    }
  }

  // Apuntar un test programado: el formulario con su fecha, su ejercicio y sus convocados
  function apuntarProgramado(c) {
    dejarProgramado();
    const primero = estado.atletas.find((a) => c.dnis.includes(a.dni_atleta));
    Object.assign(estado, { programado: c, tipo: c.tipo === "VAM" ? "vam" : "rm", grupo: primero ? primero.nombre_grupo : estado.grupo });
    $("test-fecha").value = c.fecha < hoyTexto() ? c.fecha : hoyTexto();
    if (c.id_ejercicio) $("test-ejercicio").value = c.id_ejercicio;
    $("test-ejercicio").disabled = $("nuevo-ejercicio").disabled = true;
    $("caja-ejercicio").hidden = true;
    errorCampo($("test-fecha"), $("err-test-fecha"), "");
    errorCampo($("test-ejercicio"), $("err-test-ejercicio"), "");
    pintar();
    $("registrar").scrollIntoView({ block: "start" });
    $("titulo-registrar").focus({ preventScroll: true });
  }

  function dejarProgramado() {
    if (!estado.programado) return;
    estado.programado = null;
    $("test-ejercicio").disabled = $("nuevo-ejercicio").disabled = false;
    $("test-fecha").value = hoyTexto();
  }

  function pintar() {
    const c = estado.programado;
    $("apuntando").hidden = !c;
    if (c) $("apuntando-texto").textContent = nombreProgramado(c) + " programado para el " + fechaLarga(c.fecha) + ". Salen solo los atletas convocados.";
    pintarPestanas($("elegir-tipo"), [["vam", "VAM"], ["rm", "1RM"]], estado.tipo, (t) => { estado.tipo = t; dejarProgramado(); pintar(); });
    pintarPestanas($("elegir-grupo"), estado.grupos.map((g) => [g.nombre_grupo, g.nombre_grupo]), estado.grupo, (g) => { estado.grupo = g; dejarProgramado(); pintar(); });
    $("explicacion").textContent = EXPLICACION[estado.tipo];
    $("campo-ejercicio").hidden = estado.tipo !== "rm";
    if (estado.tipo !== "rm") $("caja-ejercicio").hidden = true;
    $("titulo-valores").textContent = (estado.tipo === "vam" ? "VAM" : "1RM") + " de " + estado.grupo;
    $("filas-error").textContent = "";
    $("tests-error").hidden = true;
    pintarFilas();
    cargarTests();
  }

  // ---------------------------------------------------------------
  // Formulario: una fila por atleta con dos datos y el resultado
  // ---------------------------------------------------------------
  function pintarFilas() {
    const caja = $("filas-atletas");
    caja.replaceChildren();
    const atletas = atletasDelFormulario();
    $("guardar-tests").hidden = !atletas.length;
    if (!atletas.length) {
      caja.append(el("li", "Este grupo aún no tiene atletas. Invítalos con un código desde el inicio.", "muted"));
      return;
    }
    atletas.forEach((a, i) => {
      const li = el("li", null, "fila-registro");
      li.dataset.dni = a.dni_atleta;
      li.setAttribute("role", "group");
      li.setAttribute("aria-label", a.nombre_apellidos);
      const salida = el("output", "–", "resultado-test");
      const cabecera = el("div", null, "fila-titulo");
      cabecera.append(el("strong", a.nombre_apellidos), salida);
      const campos = el("div", null, "dos-datos");
      const error = el("p", null, "error-campo");
      error.id = "err-fila-" + i;
      error.setAttribute("aria-live", "polite");
      const guardado = borrador()[a.dni_atleta] || ["", ""];
      CAMPOS[estado.tipo].forEach((c, j) => {
        const campo = el("div", null, "campo");
        const etiqueta = el("label", c.etiqueta);
        const input = el("input");
        input.type = "text";
        input.inputMode = c.decimales ? "decimal" : "numeric";
        input.placeholder = c.ejemplo;
        input.autocomplete = "off";
        input.value = guardado[j];
        input.id = etiqueta.htmlFor = "dato-" + i + "-" + j;
        input.setAttribute("aria-describedby", error.id);
        input.addEventListener("input", () => {
          borrador()[a.dni_atleta] = [...li.querySelectorAll("input")].map((x) => x.value);
          errorCampo(input, error, "");
          $("filas-error").textContent = "";
          calcularFila(li);
        });
        campo.append(etiqueta, input);
        campos.append(campo);
      });
      li.append(cabecera, campos, error);
      caja.append(li);
      calcularFila(li);
    });
  }

  // Lee una fila: { vacia } o { datos } o { error, input }
  function leerFila(li) {
    const inputs = [...li.querySelectorAll("input")];
    if (inputs.every((x) => !x.value.trim())) return { vacia: true };
    const datos = {};
    for (const [j, c] of CAMPOS[estado.tipo].entries()) {
      const n = leerNumero(inputs[j].value, c.decimales);
      if (n == null || n < c.min || n > c.max) {
        return { input: inputs[j], error: n === null ? "Falta un dato: " + c.etiqueta.toLowerCase() + "." : c.error };
      }
      datos[c.columna] = n;
    }
    return { datos };
  }

  function calcularFila(li) {
    const { datos } = leerFila(li);
    li.querySelector("output").textContent = !datos ? "–"
      : estado.tipo === "vam" ? "VAM " + conComa(calcularVam(datos.velocidad_ultimo_nivel, datos.segundos_aguantados)) + " km/h"
      : "1RM " + conComa(calcular1rm(datos.carga_kg, datos.repeticiones)) + " kg";
  }

  async function guardar(e) {
    e.preventDefault();
    const boton = $("guardar-tests");
    if (boton.disabled) return;
    let primero = null;
    const marcar = (input, caja, texto) => { errorCampo(input, caja, texto); if (texto && !primero) primero = input; };

    const fecha = $("test-fecha").value;
    marcar($("test-fecha"), $("err-test-fecha"), !fecha ? "Elige la fecha del test."
      : fecha > hoyTexto() ? "La fecha no puede ser futura: aquí se apuntan tests ya hechos." : "");
    const ejercicio = $("test-ejercicio").value;
    if (estado.tipo === "rm") marcar($("test-ejercicio"), $("err-test-ejercicio"), ejercicio ? "" : "Elige el ejercicio del test.");

    const filas = [];
    for (const li of $("filas-atletas").querySelectorAll(".fila-registro")) {
      const leida = leerFila(li);
      const caja = li.querySelector(".error-campo");
      for (const x of li.querySelectorAll("input")) errorCampo(x, caja, "");
      if (leida.error) marcar(leida.input, caja, leida.error);
      if (leida.datos) filas.push({ dni_atleta: li.dataset.dni, fecha, ...(estado.tipo === "rm" ? { id_ejercicio: ejercicio } : {}), ...leida.datos });
    }
    const vacio = !filas.length && !primero;
    $("filas-error").textContent = vacio ? "Escribe el resultado de al menos un atleta." : "";
    if (vacio) primero = $("filas-atletas").querySelector("input");
    if (primero) return primero.focus();

    // Todas las filas van en una sola operación: o se guardan todas, o ninguna
    const { tipo, programado } = estado, clave = claveBorrador();
    boton.disabled = true; boton.textContent = "Guardando…";
    $("tests-error").hidden = true;
    const { error } = await db.rpc("guardar_tests", {
      p_tipo: tipo === "vam" ? "VAM" : "1RM", p_tests: filas, p_id_convocatoria: programado && programado.id_convocatoria });
    boton.disabled = false; boton.textContent = "Guardar resultados";
    if (error) { $("tests-error").textContent = mensajeError(error); $("tests-error").hidden = false; return; }
    delete estado.borrador[clave];
    if (programado && estado.programado === programado) dejarProgramado();
    pintar();
    programados.cargar();
    const faltan = programado ? programado.dnis.length - filas.length : 0;
    mostrarOk((filas.length === 1 ? "Guardado el test de 1 atleta." : "Guardados los tests de " + filas.length + " atletas.")
      + (faltan ? " Sigue programado para " + (faltan === 1 ? "1 atleta" : faltan + " atletas") + "." : ""));
  }

  // ---------------------------------------------------------------
  // Valores actuales e historial de cada atleta
  // ---------------------------------------------------------------
  async function cargarTests() {
    const { tipo, grupo } = estado;
    const turno = ++estado.carga;
    const caja = $("valores");
    caja.replaceChildren(el("li", "Cargando…", "muted"));
    // atletas!inner: solo los tests de atletas del grupo elegido
    const { data, error } = await db.from(TIPOS[tipo].tabla)
      .select(TIPOS[tipo].campos + ", atletas!inner(nombre_grupo)")
      .eq("atletas.nombre_grupo", grupo).order("fecha", { ascending: false });
    if (turno !== estado.carga) return;          // mientras tanto se ha elegido otro test o grupo
    if (error) return caja.replaceChildren(el("li", "No se han podido cargar los tests: " + error.message, "aviso error"));
    estado.tests = data;
    pintarValores();
  }

  function pintarValores() {
    const { tipo } = estado;
    const caja = $("valores");
    caja.replaceChildren();
    const atletas = atletasDelGrupo();
    if (!atletas.length) return caja.append(el("li", "Sin atletas en este grupo.", "muted"));
    for (const a of atletas) {
      const suyos = ordenar(estado.tests.filter((t) => t.dni_atleta === a.dni_atleta), TIPOS[tipo].clave);
      const li = el("li");
      if (!suyos.length) {
        li.append(el("strong", a.nombre_apellidos), el("p", "Sin test todavía", "muted sin-margen"));
        caja.append(li);
        continue;
      }
      const det = el("details", null, "historial");
      det.open = estado.abiertos.has(a.dni_atleta);
      det.addEventListener("toggle", () => estado.abiertos[det.open ? "add" : "delete"](a.dni_atleta));
      const sum = el("summary");
      sum.append(el("strong", a.nombre_apellidos));
      for (const t of actuales(tipo, suyos)) {
        sum.append(el("span", (tipo === "rm" ? nombreEjercicio(t) + ": " : "") + TIPOS[tipo].resultado(t) + " · " + fechaCorta(t.fecha), "valor-actual"));
      }
      sum.append(el("span", suyos.length === 1 ? "Ver 1 test" : "Ver " + suyos.length + " tests", "ver-historial"));
      const ul = el("ul", null, "lista-tests");
      for (const t of suyos) {
        const fila = filaTest(tipo, t);
        const borrar = el("button", "Borrar", "boton secundario pequeno");
        borrar.type = "button";
        borrar.setAttribute("aria-label", "Borrar el test del " + fechaCorta(t.fecha) + " de " + a.nombre_apellidos);
        borrar.addEventListener("click", () => borrarTest(borrar, t));
        fila.append(borrar);
        ul.append(fila);
      }
      det.append(sum, ul);
      li.append(det);
      caja.append(li);
    }
  }

  // Borrar pide una segunda pulsación, porque no se puede deshacer
  async function borrarTest(boton, t) {
    if (!confirmado(boton, "el test")) return;
    const { tabla, clave } = TIPOS[estado.tipo];
    boton.disabled = true;
    // .select() devuelve lo borrado: si no vuelve nada, es que no se ha borrado
    const { data, error } = await db.from(tabla).delete().eq(clave, t[clave]).select(clave);
    if (error || !data.length) {
      boton.disabled = false;
      return avisoGeneral("No se ha podido borrar el test" + (error ? ": " + error.message : ". Recarga la página y vuelve a probar."));
    }
    avisoGeneral("");
    mostrarOk("Test borrado.");
    $("titulo-valores").focus();
    cargarTests();
  }

  // ---------------------------------------------------------------
  // Ejercicio del 1RM (catálogo propio del entrenador)
  // ---------------------------------------------------------------
  function pintarEjercicios(elegido) {
    const sel = $("test-ejercicio");
    sel.replaceChildren(new Option(estado.ejercicios.length ? "Elige un ejercicio" : "Aún no tienes ejercicios: pulsa «Nuevo»", ""));
    // El 1RM es una prueba de fuerza: esos ejercicios salen primero
    for (const [titulo, grupo] of [["Fuerza", estado.ejercicios.filter((e) => e.categoria === "Fuerza")],
                                   ["Otros ejercicios", estado.ejercicios.filter((e) => e.categoria !== "Fuerza")]]) {
      if (!grupo.length) continue;
      const og = el("optgroup");
      og.label = titulo;
      for (const e of grupo) og.append(new Option(e.nombre_ejercicio, e.id_ejercicio));
      sel.append(og);
    }
    sel.value = elegido || "";
  }

  function cerrarEjercicio() { $("caja-ejercicio").hidden = true; $("test-ejercicio").focus(); }

  async function guardarEjercicio() {
    const campo = $("eje-nombre"), caja = $("eje-nombre-error"), boton = $("guardar-ejercicio");
    if (boton.disabled) return;
    const nombre = campo.value.trim();
    errorCampo(campo, caja, nombre ? "" : "Escribe el nombre del ejercicio.");
    if (!nombre) return campo.focus();
    let ejercicio = estado.ejercicios.find((e) => e.nombre_ejercicio.toLowerCase() === nombre.toLowerCase());
    if (!ejercicio) {
      boton.disabled = true;
      const { data, error } = await db.from("ejercicios")
        .insert({ dni_entrenador: estado.cuenta.perfil.dni, nombre_ejercicio: nombre, categoria: "Fuerza" })
        .select("id_ejercicio, nombre_ejercicio, categoria").single();
      boton.disabled = false;
      if (error) { errorCampo(campo, caja, "No se ha podido crear: " + error.message); return campo.focus(); }
      ejercicio = data;
      estado.ejercicios.push(ejercicio);
      estado.ejercicios.sort((a, b) => a.nombre_ejercicio.localeCompare(b.nombre_ejercicio, "es"));
    }
    pintarEjercicios(ejercicio.id_ejercicio);
    errorCampo($("test-ejercicio"), $("err-test-ejercicio"), "");
    cerrarEjercicio();
  }

  // ---------------------------------------------------------------
  // Arranque
  // ---------------------------------------------------------------
  async function iniciar() {
    estado.cuenta = await abrirPanel("entrenador");
    const dni = estado.cuenta.perfil.dni;
    const esEntrenador = estado.cuenta.roles.includes("entrenador");
    // Un entrenador trabaja con SUS grupos y ejercicios. Un admin que no
    // entrena ve los tests de todos, pero no apunta resultados.
    let grupos = db.from("grupos_entrenamiento").select("nombre_grupo");
    if (esEntrenador) grupos = grupos.eq("dni_entrenador", dni);
    const [g, a, e] = await Promise.all([
      grupos.order("nombre_grupo"),
      db.from("atletas").select("dni_atleta, nombre_apellidos, nombre_grupo").order("nombre_apellidos"),
      db.from("ejercicios").select("id_ejercicio, nombre_ejercicio, categoria").eq("dni_entrenador", dni).order("nombre_ejercicio"),
    ]);
    const error = g.error || a.error || e.error;
    if (error) return avisoGeneral("No se han podido cargar tus datos: " + error.message);
    Object.assign(estado, { grupos: g.data, atletas: a.data, ejercicios: e.data });
    if (!g.data.length) { $("sin-grupos").hidden = false; return; }
    // tests.html?grupo=Fondo abre ese grupo (lo usa la ficha del atleta)
    const pedido = new URLSearchParams(location.search).get("grupo");
    estado.grupo = (g.data.find((x) => x.nombre_grupo === pedido) || g.data[0]).nombre_grupo;

    $("registrar").hidden = !esEntrenador;
    $("solo-entrenadores").hidden = esEntrenador;
    $("test-fecha").value = $("test-fecha").max = hoyTexto();
    pintarEjercicios();
    $("form-tests").addEventListener("submit", guardar);
    $("test-fecha").addEventListener("input", () => errorCampo($("test-fecha"), $("err-test-fecha"), ""));
    $("test-ejercicio").addEventListener("change", () => errorCampo($("test-ejercicio"), $("err-test-ejercicio"), ""));
    $("nuevo-ejercicio").addEventListener("click", () => { $("caja-ejercicio").hidden = false; $("eje-nombre").value = ""; $("eje-nombre").focus(); });
    $("guardar-ejercicio").addEventListener("click", guardarEjercicio);
    $("cancelar-ejercicio").addEventListener("click", cerrarEjercicio);
    $("eje-nombre").addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); guardarEjercicio(); } });
    $("dejar-programado").addEventListener("click", () => { dejarProgramado(); pintar(); $("titulo-registrar").focus(); });
    programados = window.Cronos.programarTests({ dni, puede: esEntrenador, atletas: estado.atletas, grupos: estado.grupos,
      ejercicios: () => estado.ejercicios, avisar: mostrarOk, alApuntar: apuntarProgramado });
    $("zona-tests").hidden = false;
    pintar();
  }

  iniciar();
})();
