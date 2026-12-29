// =====================================================================
// PROGRAMAR TESTS (tests.html)
// El entrenador convoca a uno o varios atletas a un test en una fecha futura.
//
// Sigue el diagrama: Entrenador 1──N Convocatoria de test N──M Atleta, y
// Ejercicio 1──N Convocatoria (solo en 1RM). Migración 018.
// Una convocatoria es un test pendiente: al apuntar los resultados, la base
// de datos saca de ella a esos atletas y, si no queda nadie, la borra.
//
// Uso: const programados = Cronos.programarTests({ dni, puede, atletas, grupos, ejercicios, avisar, alApuntar });
//   · puede: si puede programar (un admin que no entrena solo mira)
//   · ejercicios(): su catálogo en ese momento
//   · alApuntar(convocatoria): abre el formulario de resultados con ella
// =====================================================================
(function () {
  const { db, $, el, hoyTexto, fechaLarga, avisoGeneral, confirmado } = window.Cronos;
  const { sumarDias, valor } = window.Cronos.cal;
  const { nombreProgramado, CAMPOS_PROGRAMADO } = window.Cronos.tests;

  function programarTests({ dni, puede, atletas, grupos, ejercicios, avisar, alApuntar }) {
    let lista = [], editando = null;
    const nombreDe = (d) => (atletas.find((a) => a.dni_atleta === d) || {}).nombre_apellidos;

    function errorCampo(id, texto) {
      $("err-" + id).textContent = texto;
      if (!$(id)) return;
      if (texto) $(id).setAttribute("aria-invalid", "true"); else $(id).removeAttribute("aria-invalid");
    }

    // ---------- La lista ----------
    async function cargar() {
      let q = db.from("convocatorias_test").select(CAMPOS_PROGRAMADO + ", atletas_convocatorias(dni_atleta)");
      if (puede) q = q.eq("dni_entrenador", dni);
      const { data, error } = await q.order("fecha");
      if (error) return $("lista-programados").replaceChildren(el("li", "No se han podido cargar los tests programados: " + error.message, "aviso error"));
      lista = data.map((c) => ({ ...c, id_ejercicio: valor(c.convocatorias_ejercicio, "id_ejercicio"),
        dnis: atletas.map((a) => a.dni_atleta).filter((d) => c.atletas_convocatorias.some((x) => x.dni_atleta === d)) }));
      pintar();
    }

    function boton(texto, clase, etiqueta, alPulsar) {
      const b = el("button", texto, "boton pequeno " + clase);
      b.type = "button";
      b.setAttribute("aria-label", etiqueta);
      b.addEventListener("click", () => alPulsar(b));
      return b;
    }

    function pintar() {
      const caja = $("lista-programados"), hoy = hoyTexto();
      caja.replaceChildren();
      if (!lista.length) return caja.append(el("li", "No hay tests programados." + (puede ? " Programa uno y convoca a tus atletas." : ""), "muted"));
      for (const c of lista) {
        const li = el("li"), titulo = el("div", null, "fila-titulo"), que = nombreProgramado(c) + " del " + fechaLarga(c.fecha);
        titulo.append(el("strong", nombreProgramado(c)));
        if (c.fecha <= hoy) titulo.append(el("span", c.fecha === hoy ? "Hoy" : "Pendiente de apuntar", "chip " + (c.fecha === hoy ? "chip-hoy" : "chip-aviso")));
        li.append(titulo, el("p", fechaLarga(c.fecha), "sin-margen"),
          el("p", c.dnis.length + (c.dnis.length === 1 ? " convocado: " : " convocados: ") + c.dnis.map(nombreDe).join(", "), "muted sin-margen"));
        if (puede) {
          const acciones = el("div", null, "acciones acciones-programado");
          acciones.append(
            boton("Apuntar resultados", c.fecha <= hoy ? "" : "secundario", "Apuntar los resultados del " + que, () => alApuntar(c)),
            boton("Cambiar", "secundario", "Cambiar la fecha o los atletas del " + que, () => abrir(c)),
            boton("Anular", "secundario", "Anular el " + que, (b) => anular(b, c)));
          li.append(acciones);
        }
        caja.append(li);
      }
    }

    // Anular pide una segunda pulsación, porque no se puede deshacer
    async function anular(b, c) {
      if (!confirmado(b, "el test programado")) return;
      b.disabled = true;
      const { data, error } = await db.from("convocatorias_test").delete().eq("id_convocatoria", c.id_convocatoria).select("id_convocatoria");
      if (error || !data.length) {
        b.disabled = false;
        return avisoGeneral("No se ha podido anular" + (error ? ": " + error.message : ". Recarga la página y vuelve a probar."));
      }
      avisoGeneral("");
      await cargar();
      $("titulo-programados").focus();
      avisar("Test programado anulado.");
    }

    // ---------- Programar o cambiar ----------
    function abrir(c) {
      editando = c || null;
      $("titulo-programar").textContent = c ? "Cambiar test programado" : "Programar un test";
      $("pro-tipo").value = c ? c.tipo : "VAM";
      $("pro-fecha").value = c ? c.fecha : sumarDias(hoyTexto(), 7);
      const nombre = c && valor(valor(c.convocatorias_ejercicio, "ejercicios"), "nombre_ejercicio");
      const opciones = [...ejercicios()].sort((a, b) => (b.categoria === "Fuerza") - (a.categoria === "Fuerza"));   // primero los de fuerza
      $("pro-ejercicio").replaceChildren(new Option(opciones.length ? "Elige un ejercicio" : "Aún no tienes ejercicios: créalos en el catálogo", ""),
        ...opciones.map((e) => new Option(e.nombre_ejercicio, e.id_ejercicio)));
      if (nombre && !opciones.some((e) => e.id_ejercicio === c.id_ejercicio)) $("pro-ejercicio").append(new Option(nombre, c.id_ejercicio));
      $("pro-ejercicio").value = (c && c.id_ejercicio) || "";
      // Otro tipo u otro ejercicio sería otro test: para eso se anula y se programa
      $("pro-tipo").disabled = $("pro-ejercicio").disabled = Boolean(c);
      pintarAtletas(c ? c.dnis : []);
      for (const id of ["pro-fecha", "pro-ejercicio", "pro-atletas"]) errorCampo(id, "");
      $("programar-error").hidden = true;
      $("guardar-programar").textContent = c ? "Guardar cambios" : "Programar test";
      segunTipo();
      $("dialogo-programar").showModal();
      $(c ? "pro-fecha" : "pro-tipo").focus();
    }

    const segunTipo = () => { $("campo-pro-ejercicio").hidden = $("pro-tipo").value !== "1RM"; };

    // Una casilla por atleta, por grupos, con «Marcar todos» en cada grupo
    function pintarAtletas(marcados) {
      const caja = $("pro-atletas");
      caja.replaceChildren();
      grupos.forEach((g, i) => {
        const suyos = atletas.filter((a) => a.nombre_grupo === g.nombre_grupo);
        if (!suyos.length) return;
        const grupo = el("div", null, "grupo-convocados"), cabecera = el("div", null, "fila-titulo"), casillas = el("div", null, "casillas-atletas");
        const nombre = el("strong", g.nombre_grupo);
        nombre.id = "pro-grupo-" + i;
        grupo.setAttribute("role", "group");
        grupo.setAttribute("aria-labelledby", nombre.id);
        const todos = el("button", null, "enlace-boton");
        todos.type = "button";
        const inputs = suyos.map((a) => {
          const fila = el("div", null, "casilla"), input = el("input"), etiqueta = el("label", a.nombre_apellidos);
          input.type = "checkbox";
          input.value = a.dni_atleta;
          input.checked = marcados.includes(a.dni_atleta);
          input.id = etiqueta.htmlFor = "pro-atleta-" + atletas.indexOf(a);
          fila.append(input, etiqueta);
          casillas.append(fila);
          return input;
        });
        const alDia = () => {
          const quitar = inputs.every((x) => x.checked);
          todos.textContent = quitar ? "Quitar todos" : "Marcar todos";
          todos.setAttribute("aria-label", todos.textContent + " los de " + g.nombre_grupo);
        };
        todos.addEventListener("click", () => {
          const marcar = !inputs.every((x) => x.checked);
          inputs.forEach((x) => { x.checked = marcar; });
          alDia(); errorCampo("pro-atletas", "");
        });
        casillas.addEventListener("change", () => { alDia(); errorCampo("pro-atletas", ""); });
        alDia();
        cabecera.append(nombre, todos);
        grupo.append(cabecera, casillas);
        caja.append(grupo);
      });
      if (!caja.children.length) caja.append(el("p", "Todavía no tienes atletas. Invítalos con un código desde el inicio.", "muted"));
    }

    async function guardar(ev) {
      ev.preventDefault();
      const b = $("guardar-programar");
      if (b.disabled) return;
      const tipo = $("pro-tipo").value, fecha = $("pro-fecha").value, ejercicio = tipo === "1RM" ? $("pro-ejercicio").value : null;
      const dnis = [...$("pro-atletas").querySelectorAll("input:checked")].map((x) => x.value);
      const mismaFecha = editando && editando.fecha === fecha;       // uno ya pasado se puede editar sin moverlo
      errorCampo("pro-fecha", !fecha ? "Elige la fecha del test." : fecha < hoyTexto() && !mismaFecha ? "La fecha tiene que ser hoy o un día futuro." : "");
      errorCampo("pro-ejercicio", ejercicio === "" ? "Elige el ejercicio del test." : "");
      errorCampo("pro-atletas", dnis.length ? "" : "Elige al menos un atleta.");
      const mal = $("form-programar").querySelector("[aria-invalid=true]");
      if (mal) return (mal.id === "pro-atletas" ? mal.querySelector("input") || mal : mal).focus();

      b.disabled = true;
      $("programar-error").hidden = true;
      // La fecha, el ejercicio y los atletas, en una sola operación
      const { error } = await db.rpc("guardar_convocatoria", { p_id_convocatoria: editando ? editando.id_convocatoria : null,
        p_tipo: tipo, p_fecha: fecha, p_id_ejercicio: ejercicio, p_atletas: dnis });
      b.disabled = false;
      if (error) {
        $("programar-error").textContent = /^CRONOS_/.test(error.message) && error.hint ? error.hint
          : error.code === "42501" ? "No tienes permiso: puede que alguno ya no sea atleta tuyo. Recarga la página." : "No se ha podido guardar: " + error.message;
        $("programar-error").hidden = false;
        return;
      }
      $("dialogo-programar").close();
      await cargar();
      $("titulo-programados").focus();
      avisar(editando ? "Test programado actualizado." : dnis.length === 1 ? "Test programado: 1 atleta convocado." : "Test programado: " + dnis.length + " atletas convocados.");
    }

    $("programar-test").hidden = !puede;
    $("programar-test").addEventListener("click", () => abrir());
    $("form-programar").addEventListener("submit", guardar);
    $("cancelar-programar").addEventListener("click", () => $("dialogo-programar").close());
    $("pro-tipo").addEventListener("change", segunTipo);
    for (const id of ["pro-fecha", "pro-ejercicio"]) $(id).addEventListener("input", () => errorCampo(id, ""));
    cargar();
    return { cargar };
  }

  window.Cronos.programarTests = programarTests;
})();
