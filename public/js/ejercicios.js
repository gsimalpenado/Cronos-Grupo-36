// =====================================================================
// CATÁLOGO DE EJERCICIOS DEL ENTRENADOR (ejercicios.html)
// Buscar, filtrar por categoría, crear, editar y borrar.
//
// Sigue el diagrama: Entrenador 1──N Ejercicio. "categoria" e
// "indicaciones" son los atributos nuevos de la migración 010.
// Un ejercicio que se usa en una tarea o en un test 1RM no se puede
// borrar: lo impide la base de datos (claves ajenas "on delete restrict").
// =====================================================================
(function () {
  const { db, $, el, abrirPanel, avisoGeneral, enlaceWeb } = window.Cronos;

  // Las mismas que acepta la base de datos (migración 010), en el orden en que se enseñan
  const SIN_CATEGORIA = "Sin categoría";
  const CATEGORIAS = ["Carrera", "Técnica de carrera", "Movilidad", "Estiramientos", "Fuerza", "Core", "Pliometría", "Readaptación", SIN_CATEGORIA];

  const estado = { dni: null, ejercicios: [], categoria: "", editando: null };

  // Para buscar sin fijarse en mayúsculas ni tildes: "Técnica" → "tecnica"
  function sinTildes(texto) { return String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }

  function filtrar(ejercicios, categoria, texto) {
    const buscado = sinTildes(texto).trim();
    return ejercicios.filter((e) => (!categoria || e.categoria === categoria) &&
      (!buscado || sinTildes(e.nombre_ejercicio + " " + (e.indicaciones || "")).includes(buscado)));
  }

  // "En 3 tareas y 1 test" · "" si no se usa
  function uso(e) {
    const contar = (n, uno, varios) => (n ? n + " " + (n === 1 ? uno : varios) : null);
    const partes = [contar((e.tareas || []).length, "tarea", "tareas"), contar((e.tests_1rm || []).length, "test", "tests")].filter(Boolean);
    return partes.length ? "En " + partes.join(" y ") : "";
  }

  function mostrarOk(texto) {
    const p = $("aviso-ok");
    p.textContent = texto; p.hidden = false;
    clearTimeout(mostrarOk.t); mostrarOk.t = setTimeout(() => { p.hidden = true; }, 6000);
  }

  function errorCampo(input, texto) {
    $(input.id + "-error").textContent = texto || "";
    if (texto) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
  }

  // ---------------------------------------------------------------
  // Cargar y pintar
  // ---------------------------------------------------------------
  async function cargar() {
    // Con cada ejercicio vienen las tareas y los tests que lo usan (solo sus ids, para contarlos)
    const { data, error } = await db.from("ejercicios")
      .select("id_ejercicio, nombre_ejercicio, categoria, indicaciones, video_demostracion, tareas(id_tarea), tests_1rm(id_test_1rm)")
      .eq("dni_entrenador", estado.dni).order("nombre_ejercicio");
    if (error) { avisoGeneral("No se ha podido cargar tu catálogo: " + error.message); return false; }
    estado.ejercicios = data.sort((a, b) => a.nombre_ejercicio.localeCompare(b.nombre_ejercicio, "es"));
    return true;
  }

  function pintar() {
    // Botones de categoría: «Todas» y las que tienen algún ejercicio, con cuántos hay
    const cuantos = (c) => estado.ejercicios.filter((e) => e.categoria === c).length;
    if (estado.categoria && !cuantos(estado.categoria)) estado.categoria = "";
    const caja = $("categorias");
    caja.replaceChildren();
    for (const c of ["", ...CATEGORIAS.filter(cuantos)]) {
      const b = el("button", (c || "Todas") + " · " + (c ? cuantos(c) : estado.ejercicios.length), "pestana-grupo");
      b.type = "button";
      b.dataset.categoria = c;
      b.setAttribute("aria-pressed", String(c === estado.categoria));
      b.addEventListener("click", () => {
        estado.categoria = c;
        pintar();
        [...caja.children].find((x) => x.dataset.categoria === c).focus();   // el botón se ha vuelto a dibujar
      });
      caja.append(b);
    }
    pintarLista();
  }

  function pintarLista() {
    const visibles = filtrar(estado.ejercicios, estado.categoria, $("buscar").value);
    const caja = $("lista-ejercicios");
    caja.replaceChildren();
    $("cuantos").textContent = !estado.ejercicios.length ? "Aún no tienes ejercicios. Pulsa «Nuevo ejercicio» para añadir el primero."
      : !visibles.length ? "Ningún ejercicio coincide con lo que buscas."
      : visibles.length === 1 ? "1 ejercicio" : visibles.length + " ejercicios";
    for (const c of CATEGORIAS) {
      const suyos = visibles.filter((e) => e.categoria === c);
      if (!suyos.length) continue;
      const seccion = el("section", null, "seccion-ejercicios");
      const ul = el("ul", null, "lista");
      for (const e of suyos) ul.append(tarjeta(e));
      seccion.append(el("h2", c), ul);
      caja.append(seccion);
    }
  }

  function tarjeta(e) {
    const li = el("li", null, "ejercicio");
    const texto = el("div");
    texto.append(el("strong", e.nombre_ejercicio));
    if (e.indicaciones) texto.append(el("p", e.indicaciones, "sin-margen"));
    const enUso = uso(e);
    texto.append(el("p", enUso || "Sin usar todavía", "muted sin-margen test-datos"));
    const enlace = enlaceWeb(e.video_demostracion);
    if (enlace) {
      const a = el("a", "Ver vídeo", "enlace-video");
      a.href = enlace; a.target = "_blank"; a.rel = "noopener noreferrer";
      a.setAttribute("aria-label", "Ver el vídeo de " + e.nombre_ejercicio + " (se abre en otra pestaña)");
      texto.append(a);
    }

    const acciones = el("div", null, "acciones");
    const editar = el("button", "Editar", "boton secundario pequeno");
    editar.type = "button";
    editar.dataset.editar = e.id_ejercicio;
    editar.setAttribute("aria-label", "Editar " + e.nombre_ejercicio);
    editar.addEventListener("click", () => abrir(e));
    acciones.append(editar);
    if (!enUso) {      // en uso no se puede borrar, así que ni se ofrece
      const borrar = el("button", "Borrar", "boton secundario pequeno");
      borrar.type = "button";
      borrar.setAttribute("aria-label", "Borrar " + e.nombre_ejercicio);
      borrar.addEventListener("click", () => borrarEjercicio(borrar, e));
      acciones.append(borrar);
    }
    li.append(texto, acciones);
    return li;
  }

  // ---------------------------------------------------------------
  // Crear y editar
  // ---------------------------------------------------------------
  function abrir(e) {
    estado.editando = e || null;
    $("titulo-ejercicio").textContent = e ? "Editar ejercicio" : "Nuevo ejercicio";
    $("eje-nombre").value = e ? e.nombre_ejercicio : "";
    $("eje-nombre-ayuda").hidden = !e || !uso(e);
    // Uno nuevo empieza en la categoría que se está mirando
    $("eje-categoria").value = e ? e.categoria : estado.categoria || SIN_CATEGORIA;
    $("eje-indicaciones").value = (e && e.indicaciones) || "";
    $("eje-video").value = (e && e.video_demostracion) || "";
    errorCampo($("eje-nombre"), ""); errorCampo($("eje-video"), "");
    $("ejercicio-error").hidden = true;
    $("dialogo-ejercicio").showModal();
    $("eje-nombre").focus();
  }

  async function guardar(ev) {
    ev.preventDefault();
    const boton = $("guardar-ejercicio");
    if (boton.disabled) return;
    const previo = estado.editando;
    const nombre = $("eje-nombre").value.trim().replace(/\s+/g, " ");
    const repetido = estado.ejercicios.some((e) => e !== previo && e.nombre_ejercicio.toLowerCase() === nombre.toLowerCase());
    errorCampo($("eje-nombre"), !nombre ? "Escribe el nombre del ejercicio." : repetido ? "Ya tienes un ejercicio con ese nombre." : "");
    const video = enlaceWeb($("eje-video").value);
    errorCampo($("eje-video"), video === undefined ? "Copia el enlace completo del vídeo (por ejemplo https://youtu.be/…)." : "");
    const conError = document.querySelector("#form-ejercicio [aria-invalid]");
    if (conError) return conError.focus();

    const datos = { nombre_ejercicio: nombre, categoria: $("eje-categoria").value,
                    indicaciones: $("eje-indicaciones").value.trim() || null, video_demostracion: video };
    boton.disabled = true; boton.textContent = "Guardando…";
    $("ejercicio-error").hidden = true;
    // .select() devuelve lo guardado: si no vuelve nada, es que no se ha guardado
    const { data, error } = previo
      ? await db.from("ejercicios").update(datos).eq("id_ejercicio", previo.id_ejercicio).select("id_ejercicio")
      : await db.from("ejercicios").insert({ dni_entrenador: estado.dni, ...datos }).select("id_ejercicio");
    // Las tareas sin nombre propio copiaron el del ejercicio al crearse: se cambia también en ellas
    let errorTareas = null;
    if (!error && data.length && previo && previo.nombre_ejercicio !== nombre) {
      errorTareas = (await db.from("tareas").update({ nombre_tarea: nombre })
        .eq("id_ejercicio", previo.id_ejercicio).eq("nombre_tarea", previo.nombre_ejercicio)).error;
    }
    boton.disabled = false; boton.textContent = "Guardar";
    if (error || !data.length) {
      if (error && error.code === "23505") { errorCampo($("eje-nombre"), "Ya tienes un ejercicio con ese nombre."); return $("eje-nombre").focus(); }
      $("ejercicio-error").textContent = "No se ha podido guardar" + (error ? ": " + error.message : ". Recarga la página y vuelve a probar.");
      $("ejercicio-error").hidden = false;
      return;
    }

    $("dialogo-ejercicio").close();
    if (await cargar()) {
      // Que se vea lo que se acaba de guardar, aunque hubiera un filtro puesto
      const guardado = estado.ejercicios.find((e) => e.id_ejercicio === data[0].id_ejercicio);
      if (guardado && !filtrar([guardado], estado.categoria, $("buscar").value).length) { estado.categoria = ""; $("buscar").value = ""; }
      pintar();
      ([...document.querySelectorAll("[data-editar]")].find((b) => b.dataset.editar === data[0].id_ejercicio) || $("nuevo-ejercicio")).focus();
    }
    mostrarOk(previo ? "Ejercicio «" + nombre + "» actualizado." : "Ejercicio «" + nombre + "» añadido.");
    if (errorTareas) avisoGeneral("El ejercicio se ha guardado, pero algunas tareas conservan el nombre antiguo: " + errorTareas.message);
  }

  // ---------------------------------------------------------------
  // Borrar: pide una segunda pulsación, porque no se puede deshacer
  // ---------------------------------------------------------------
  async function borrarEjercicio(boton, e) {
    if (boton.dataset.confirmar !== "1") {
      const etiqueta = boton.getAttribute("aria-label");
      boton.dataset.confirmar = "1";
      boton.textContent = "Pulsa otra vez";
      boton.setAttribute("aria-label", "Pulsa otra vez para borrar " + e.nombre_ejercicio);
      setTimeout(() => { boton.dataset.confirmar = ""; boton.textContent = "Borrar"; boton.setAttribute("aria-label", etiqueta); }, 4000);
      return;
    }
    boton.disabled = true;
    const { data, error } = await db.from("ejercicios").delete().eq("id_ejercicio", e.id_ejercicio).select("id_ejercicio");
    if (error || !data.length) {
      boton.disabled = false;
      return avisoGeneral(error && error.code === "23503"
        ? "«" + e.nombre_ejercicio + "» se usa en una tarea o en un test, así que no se puede borrar."
        : "No se ha podido borrar" + (error ? ": " + error.message : ". Recarga la página y vuelve a probar."));
    }
    avisoGeneral("");
    if (await cargar()) pintar();
    $("nuevo-ejercicio").focus();
    mostrarOk("Ejercicio «" + e.nombre_ejercicio + "» borrado.");
  }

  // ---------------------------------------------------------------
  // Arranque
  // ---------------------------------------------------------------
  async function iniciar() {
    const cuenta = await abrirPanel("entrenador");
    if (!cuenta.roles.includes("entrenador")) { $("solo-entrenadores").hidden = false; return; }
    estado.dni = cuenta.perfil.dni;
    for (const c of CATEGORIAS) $("eje-categoria").add(new Option(c, c));
    $("nuevo-ejercicio").addEventListener("click", () => abrir());
    $("cancelar-ejercicio").addEventListener("click", () => $("dialogo-ejercicio").close());
    $("form-ejercicio").addEventListener("submit", guardar);
    $("buscar").addEventListener("input", pintarLista);
    for (const id of ["eje-nombre", "eje-video"]) $(id).addEventListener("input", () => errorCampo($(id), ""));
    if (!(await cargar())) return;
    $("zona-ejercicios").hidden = false;
    pintar();
  }

  window.Cronos.ejercicios = { filtrar, uso, CATEGORIAS };
  iniciar();
})();
