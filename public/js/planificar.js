// =====================================================================
// PLANIFICACIÓN (planificar.html) · issues #27 y #32
// Calendario semanal: el entrenador elige un grupo, se mueve por las
// semanas (lunes a domingo) y pulsa «+» en un día para añadir una SESIÓN
// con sus TAREAS. Cada sesión se puede editar o borrar.
// Sigue el diagrama: Grupo → Semana → Sesión → Tarea → Ejercicios.
//
//   · Semana: se crea con «Crear semana» (js/semanas.js) o SOLA al guardar
//     la primera sesión de esas fechas (lunes a domingo, «Semana normal»),
//     y entonces la siguen todos los atletas del grupo (rombo Sigue).
//   · Sesión: SIEMPRE con las funciones crear_sesion y editar_sesion
//     (migración 011), que guardan la sesión y sus tareas juntas.
//   · Tarea: uno o varios ejercicios, en orden (tabla "tareas_ejercicios").
//   · Ejercicio nuevo: se crea desde la propia tarea («Crear uno nuevo»).
//
//   · Circuito: grupos de tareas de la sesión, por bloques (js/circuitos.js).
//
// Datos ajenos siempre con textContent (función el), nunca con innerHTML.
// =====================================================================
(function () {
  const { db, $, el, abrirPanel, avisoGeneral, hoyTexto, enlaceWeb, confirmado, CATEGORIAS, SIN_CATEGORIA } = window.Cronos;
  // Fechas y dibujo de los días y las sesiones: comunes con la vista del atleta (js/calendario.js)
  const { sumarDias, lunesDe, rango, nombreDia, formatoKm, formatoDuracion, pintarDias,
          valor, tareasDe, ejerciciosDe, tarjetaSesion, CAMPOS_SESION } = window.Cronos.cal;
  const { TIPOS, valoresDe, objetivo } = window.Cronos.tests;   // js/valores-tests.js
  const TIPO_POR_DEFECTO = window.Cronos.SEMANA_NORMAL;           // js/semanas.js

  // ---------------------------------------------------------------
  // Ayudantes "puros" (sin pantalla): se prueban solos en las pruebas
  // ---------------------------------------------------------------

  // "0,4" → 0.4 · "" → null · "abc" → undefined (no válido)
  function numero(texto) {
    const t = String(texto ?? "").trim().replace(",", ".");
    if (t === "") return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : undefined;
  }

  // Duración escrita por el entrenador → "HH:MM:SS" (lo que entiende la base de datos)
  //   "1:30" → 1 min 30 s · "1:02:00" → 1 h 2 min · "45" → 45 minutos
  //   "" → null · "1:75" → undefined (no válido)
  function duracion(texto) {
    const t = String(texto ?? "").trim().replace(",", ".");
    if (t === "") return null;
    let h = 0, m = 0, s = 0;
    if (/^\d+(\.\d+)?$/.test(t)) {                   // solo minutos
      const total = Math.round(Number(t) * 60);
      h = Math.floor(total / 3600); m = Math.floor((total % 3600) / 60); s = total % 60;
    } else if (/^\d{1,3}:\d{1,2}$/.test(t)) {         // mm:ss
      [m, s] = t.split(":").map(Number);
      if (s > 59) return undefined;
      h = Math.floor(m / 60); m = m % 60;
    } else if (/^\d{1,2}:\d{1,2}:\d{1,2}$/.test(t)) { // h:mm:ss
      [h, m, s] = t.split(":").map(Number);
      if (m > 59 || s > 59) return undefined;
    } else return undefined;
    if (h + m + s === 0) return undefined;
    const dos = (x) => String(x).padStart(2, "0");
    return dos(h) + ":" + dos(m) + ":" + dos(s);
  }

  // Nº de una semana nueva: las que tiene el grupo antes de ella + 1
  function numeroNuevaSemana(semanasGrupo, lunes) {
    return semanasGrupo.filter((s) => s.fecha_inicio < lunes).length + 1;
  }

  // Km de una sesión = suma de (km × repeticiones × veces) de sus tareas; null si ninguna tiene km.
  // «veces»: en cuántos bloques de un circuito se hace (1 si no está en ninguno)
  function kmSesion(tareas) {
    const conKm = tareas.filter((t) => t.km != null);
    if (!conKm.length) return null;
    return Math.round(conKm.reduce((s, t) => s + t.km * (t.repeticiones || 1) * (t.veces || 1), 0) * 1000) / 1000;
  }

  // Nombre de una tarea sin nombre propio, según sus ejercicios (como en el artefacto):
  //   uno → el suyo · varios de la misma categoría → la categoría ("Movilidad")
  //   varios distintos → "carrera + comba" (y "…" si son más de dos)
  function nombreAutomatico(ejercicios) {
    if (ejercicios.length === 1) return ejercicios[0].nombre_ejercicio;
    const categorias = [...new Set(ejercicios.map((e) => e.categoria))];
    if (categorias.length === 1 && categorias[0] !== SIN_CATEGORIA) return categorias[0];
    return ejercicios.slice(0, 2).map((e) => e.nombre_ejercicio).join(" + ") + (ejercicios.length > 2 ? "…" : "");
  }

  // Las sesiones no se nombran a mano: "Sesión del jueves 10"
  const nombreSesion = (fecha) => "Sesión del " + nombreDia(fecha);

  // Error de Supabase → frase en español para el entrenador
  function mensajeError(error) {
    const m = (error && (error.message || String(error))) || "";
    if (error && error.code === "23505") return "Ya existe: hay otra con los mismos datos.";
    if (m.includes("CRONOS_SESION_SIN_TAREAS")) return "Añade al menos una tarea a la sesión.";
    if (m.includes("CRONOS_TAREA_SIN_EJERCICIOS")) return "Elige al menos un ejercicio en cada tarea.";
    if (m.includes("CRONOS_SEMANA_DE_OTRO_GRUPO")) return "Alguno de los atletas ya no está en este grupo. Recarga la página y vuelve a probar.";
    if (m.includes("CRONOS_SEMANA_NO_ENCONTRADA")) return "Esta semana ha cambiado o ya no existe. Recarga la página y vuelve a probar.";
    if (m.includes("CRONOS_CIRCUITO_BLOQUES") || m.includes("CRONOS_CIRCUITO_SIN_TAREAS")) return "Elige al menos una tarea en cada bloque del circuito.";
    if (m.includes("NO_ENCONTRAD")) return "Esta sesión ha cambiado o ya no existe. Recarga la página y vuelve a probar.";
    if ((error && error.code === "42501") || m.includes("row-level security")) return "No tienes permiso para guardar esto en este grupo.";
    if (error && error.code === "23514") return "Algún dato no es válido (por ejemplo, un número negativo).";
    return "No se ha podido guardar: " + m;
  }

  // ---------------------------------------------------------------
  // Estado de la pantalla
  // ---------------------------------------------------------------
  const estado = { cuenta: null, grupos: [], semanas: [], sesiones: [], ejercicios: [], atletas: [],
                   grupo: null, lunes: lunesDe(hoyTexto()), tipo: null, editando: null, tareaDestino: null };
  let contadorTareas = 0;

  function mostrarOk(texto) {
    const p = $("aviso-ok");
    p.textContent = texto; p.hidden = false;
    clearTimeout(mostrarOk.t); mostrarOk.t = setTimeout(() => { p.hidden = true; }, 6000);
  }

  // Error debajo de un campo (con aria-invalid; aria-describedby ya está puesto)
  function errorCampo(input, cajaError, texto) {
    cajaError.textContent = texto || "";
    if (texto) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
  }

  // Las semanas del grupo: elegir cuál se ve, crear, editar y borrar (js/semanas.js)
  let semanas = null;
  // Los circuitos de la sesión que se está editando (js/circuitos.js)
  let circuitos = null;

  // ---------------------------------------------------------------
  // Cargar datos (las políticas RLS ya filtran: solo lo del entrenador)
  // ---------------------------------------------------------------
  async function cargar() {
    const [grupos, semanas, sesiones, ejercicios, atletas] = await Promise.all([
      db.from("grupos_entrenamiento").select("nombre_grupo").order("nombre_grupo"),
      db.from("semanas").select("fecha_inicio, tipo_planificacion, nombre_grupo, volumen_km, numero_semana, fecha_fin").order("fecha_inicio"),
      db.from("sesiones").select(CAMPOS_SESION + ", fecha_inicio, tipo_planificacion").order("fecha").order("hora"),
      db.from("ejercicios").select("id_ejercicio, nombre_ejercicio, categoria").eq("dni_entrenador", estado.cuenta.perfil.dni).order("nombre_ejercicio"),
      db.from("atletas").select("dni_atleta, nombre_apellidos, nombre_grupo").order("nombre_apellidos"),
    ]);
    const error = grupos.error || semanas.error || sesiones.error || ejercicios.error || atletas.error;
    if (error) { avisoGeneral("No se ha podido cargar la planificación: " + error.message); return false; }
    Object.assign(estado, { grupos: grupos.data, semanas: semanas.data, sesiones: sesiones.data, ejercicios: ejercicios.data, atletas: atletas.data });
    if (!estado.grupo || !estado.grupos.some((g) => g.nombre_grupo === estado.grupo)) {
      const pedido = new URLSearchParams(location.search).get("grupo");
      estado.grupo = (estado.grupos.find((g) => g.nombre_grupo === pedido) || estado.grupos[0] || {}).nombre_grupo || null;
    }
    return true;
  }

  // ---------------------------------------------------------------
  // Pintar: pestañas de grupos y calendario de la semana
  // ---------------------------------------------------------------
  function pintar() {
    const hayGrupos = estado.grupos.length > 0;
    $("sin-grupos").hidden = hayGrupos;
    $("zona-plan").hidden = !hayGrupos;
    if (!hayGrupos) return;

    const pestanas = $("pestanas-grupos");
    pestanas.replaceChildren();
    for (const g of estado.grupos) {
      const b = el("button", g.nombre_grupo, "pestana-grupo");
      b.type = "button";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(g.nombre_grupo === estado.grupo));
      b.addEventListener("click", () => { estado.grupo = g.nombre_grupo; pintar(); });
      pestanas.append(b);
    }
    pintarSemana();
  }

  function pintarSemana() {
    const hoy = hoyTexto();
    const lunes = estado.lunes, domingo = sumarDias(lunes, 6);
    const semana = semanas.elegida(), hayVarias = semanas.enFechas(lunes).length > 1;
    const sesiones = estado.sesiones.filter((x) => x.nombre_grupo === estado.grupo && x.fecha >= lunes && x.fecha <= domingo
      && (!hayVarias || (x.fecha_inicio === semana.fecha_inicio && x.tipo_planificacion === semana.tipo_planificacion)));

    // Cabecera: «Semana 3 · 7 – 13 dic» y su resumen
    $("titulo-semana").textContent = (semana ? "Semana " + semana.numero_semana + " · " : "") + rango(lunes, domingo);
    const km = sesiones.reduce((suma, x) => suma + Number(x.volumen_km || 0), 0);
    const partes = [];
    partes.push(semana ? semana.tipo_planificacion : "Sin planificar todavía");
    partes.push(sesiones.length + (sesiones.length === 1 ? " sesión" : " sesiones"));
    const previstos = semana && semana.volumen_km != null ? formatoKm(semana.volumen_km) : null;
    if (km || previstos) partes.push(formatoKm(km) + (previstos ? " de " + previstos : "") + " km");
    $("resumen-semana").textContent = partes.join(" · ");
    $("ir-hoy").hidden = lunes === lunesDe(hoy);

    // Los 7 días, cada uno con su «+»
    pintarDias($("dias"), { lunes, sesiones, tarjeta: (x) => tarjetaSesion(x, { abierta: false, acciones: acciones(x) }), alAnadir: abrirSesion });
    semanas.pintar();
  }

  // Botones de cada sesión: «Editar», «Borrar» y, si alguna tarea lleva % VAM o % 1RM, «Objetivos»
  function acciones(x) {
    const boton = (texto, alPulsar) => {
      const b = el("button", texto, "boton secundario pequeno");
      b.type = "button";
      b.setAttribute("aria-label", texto + " " + x.nombre_sesion);
      b.addEventListener("click", () => alPulsar(b));
      return b;
    };
    const botones = [boton("Editar", () => abrirSesion(x.fecha, x)), boton("Borrar", (b) => borrarSesion(b, x))];
    if (conObjetivo(x).length) botones.push(boton("Objetivos", () => abrirObjetivos(x)));
    return botones;
  }

  // ---------- Objetivos por atleta: el ritmo o los kg de cada uno en cada tarea ----------
  const conObjetivo = (sesion) => tareasDe(sesion).filter((t) => valor(t.tareas_vam, "porcentaje_vam") != null || valor(t.tareas_1rm, "porcentaje_1rm") != null);

  async function abrirObjetivos(x) {
    const caja = $("lista-objetivos");
    $("objetivos-sesion").textContent = x.nombre_sesion + " · " + x.nombre_grupo;
    caja.replaceChildren(el("p", "Cargando…", "muted"));
    $("dialogo-objetivos").showModal();
    $("titulo-objetivos").focus();

    // Solo los atletas que siguen la semana de esta sesión
    const siguen = await db.from("atletas_semanas").select("dni_atleta").eq("nombre_grupo", x.nombre_grupo)
      .eq("fecha_inicio", x.fecha_inicio).eq("tipo_planificacion", x.tipo_planificacion);
    if (siguen.error) return caja.replaceChildren(el("p", "No se ha podido cargar quién sigue esta semana: " + siguen.error.message, "aviso error"));
    const atletas = estado.atletas.filter((a) => a.nombre_grupo === x.nombre_grupo && siguen.data.some((s) => s.dni_atleta === a.dni_atleta));
    if (!atletas.length) return caja.replaceChildren(el("p", "Ningún atleta sigue esta semana. Asígnaselo con «Editar semana»."));
    const dnis = atletas.map((a) => a.dni_atleta);
    const [vam, rm] = await Promise.all([TIPOS.vam, TIPOS.rm].map((t) => db.from(t.tabla).select(t.campos).in("dni_atleta", dnis)));
    const error = vam.error || rm.error;
    if (error) return caja.replaceChildren(el("p", "No se han podido cargar los tests: " + error.message, "aviso error"));

    const suyos = (tests, a) => tests.data.filter((t) => t.dni_atleta === a.dni_atleta);
    const valores = new Map(atletas.map((a) => [a, valoresDe(suyos(vam, a), suyos(rm, a))]));
    caja.replaceChildren(...conObjetivo(x).map((t) => {
      const seccion = el("section", null, "objetivos-tarea");
      const pVam = valor(t.tareas_vam, "porcentaje_vam"), pRm = valor(t.tareas_1rm, "porcentaje_1rm");
      seccion.append(el("h3", [t.nombre_tarea, pVam != null ? formatoKm(pVam) + " % VAM" : null, pRm != null ? formatoKm(pRm) + " % 1RM" : null].filter(Boolean).join(" · ")));
      const ul = el("ul", null, "lista-tests");
      for (const a of atletas) {
        const o = objetivo(t, valores.get(a)), fila = el("li", null, "fila-test"), texto = el("div", null, "objetivo-atleta");
        for (const linea of o.textos) texto.append(el("strong", linea));
        if (o.faltan.length) texto.append(el("span", "Sin test " + o.faltan.join(" ni "), "muted"));
        fila.append(el("span", a.nombre_apellidos), texto);
        ul.append(fila);
      }
      seccion.append(ul);
      return seccion;
    }));
  }

  // Al volver a dibujar el calendario se pierde el botón que tenía el foco:
  // se pone en el «+» de ese día, para seguir desde ahí con el teclado
  function enfocarDia(fecha) {
    const mas = document.querySelector('[data-anadir="' + fecha + '"]');
    if (mas) mas.focus({ preventScroll: true });
  }

  async function borrarSesion(boton, x) {
    if (!confirmado(boton, x.nombre_sesion)) return;
    boton.disabled = true;
    // .select() devuelve lo borrado: si no vuelve nada, es que no se ha borrado
    const { data, error } = await db.from("sesiones").delete().eq("id_sesion", x.id_sesion).select("id_sesion");
    if (error || !data.length) {
      boton.disabled = false;
      return avisoGeneral("No se ha podido borrar la sesión" + (error ? ": " + error.message : ". Recarga la página y vuelve a probar."));
    }
    avisoGeneral("");
    mostrarOk("«" + x.nombre_sesion + "» borrada, con sus tareas.");
    if (await cargar()) { pintar(); enfocarDia(x.fecha); }
  }

  function moverSemana(dias) {
    estado.lunes = dias === 0 ? lunesDe(hoyTexto()) : sumarDias(estado.lunes, dias);
    pintarSemana();
  }

  // ---------------------------------------------------------------
  // Nueva sesión, o editar una (diálogo), con sus tareas
  // ---------------------------------------------------------------
  function abrirSesion(fecha, sesion = null) {
    estado.editando = sesion;
    const f = $("form-sesion");
    f.reset();
    $("tareas-error").textContent = "";
    $("sesion-error").hidden = true;
    $("caja-ejercicio").hidden = true;
    errorCampo($("ses-fecha"), $("ses-fecha-error"), "");
    $("titulo-sesion").textContent = sesion ? "Editar sesión" : "Nueva sesión";
    $("guardar-sesion").textContent = sesion ? "Guardar cambios" : "Guardar sesión";
    $("campo-fecha").hidden = !sesion;
    $("ses-fecha").value = fecha;
    $("ses-hora").value = sesion && sesion.hora ? sesion.hora.slice(0, 5) : "";
    $("ses-tipo").value = (sesion && sesion.tipo_sesion) || "";
    pintarDia();
    circuitos.abrir(null);
    $("lista-tareas").replaceChildren();
    if (sesion) tareasDe(sesion).forEach(anadirTarea);
    else anadirTarea();
    circuitos.abrir(sesion);
    $("dialogo-sesion").showModal();
    $("ses-hora").focus();
  }

  // «Jueves 10 · Medio fondo» debajo del título
  function pintarDia() {
    const d = $("ses-fecha").value ? nombreDia($("ses-fecha").value) : "Elige el día";
    const semana = semanas.elegida();
    $("sesion-semana").textContent = [d.charAt(0).toUpperCase() + d.slice(1), estado.grupo,
      semana && semanas.enFechas(estado.lunes).length > 1 ? semana.tipo_planificacion : null].filter(Boolean).join(" · ");
  }

  function cerrarSesion() { $("dialogo-sesion").close(); }

  function opcionesEjercicio(select, elegido) {
    select.replaceChildren();
    const vacia = el("option", estado.ejercicios.length ? "Elige un ejercicio…" : "Aún no tienes ejercicios: crea uno nuevo");
    vacia.value = "";
    select.append(vacia);
    for (const c of CATEGORIAS) {
      const deCategoria = estado.ejercicios.filter((e) => e.categoria === c);
      if (!deCategoria.length) continue;
      const grupo = el("optgroup");
      grupo.label = c;
      for (const e of deCategoria) grupo.append(new Option(e.nombre_ejercicio, e.id_ejercicio));
      select.append(grupo);
    }
    select.value = elegido || "";
  }

  // ---------- Los ejercicios de una tarea: una fila por ejercicio ----------
  const selectores = (li) => [...li.querySelectorAll('[data-campo="ejercicio"]')];
  const elegidos = (li) => selectores(li).map((s) => estado.ejercicios.find((e) => e.id_ejercicio === s.value)).filter(Boolean);

  function anadirEjercicio(li, elegido) {
    const fila = el("li"), caja = el("div", null, "con-boton");
    const select = el("select");
    select.dataset.campo = "ejercicio";
    select.setAttribute("aria-describedby", li.querySelector('[data-error="ejercicio"]').id);
    opcionesEjercicio(select, elegido);
    select.addEventListener("change", () => cambianEjercicios(li));
    const quitar = el("button", "✕", "boton secundario pequeno quitar-ejercicio");
    quitar.type = "button";
    quitar.addEventListener("click", () => { fila.remove(); cambianEjercicios(li); selectores(li).at(-1).focus(); });
    caja.append(select, quitar);
    fila.append(caja);
    li.querySelector(".filas-ejercicio").append(fila);
    cambianEjercicios(li);
    return select;
  }

  // Tras añadir, quitar o cambiar un ejercicio: números, avisos y nombre automático
  function cambianEjercicios(li) {
    const lista = selectores(li);
    lista.forEach((s, i) => {
      s.setAttribute("aria-label", "Ejercicio " + (i + 1));
      const quitar = s.parentElement.querySelector(".quitar-ejercicio");
      quitar.hidden = lista.length === 1;
      quitar.setAttribute("aria-label", "Quitar el ejercicio " + (i + 1));
    });
    li.querySelector(".filas-ejercicio").classList.toggle("varios", lista.length > 1);
    const caja = li.querySelector('[data-error="ejercicio"]');
    if (caja.textContent && lista.some((s) => s.value)) for (const s of lista) errorCampo(s, caja, "");
    const e = elegidos(li);
    li.querySelector('[data-campo="nombre"]').placeholder = e.length ? "Si lo dejas vacío: " + nombreAutomatico(e) : "Si lo dejas vacío, el del ejercicio";
    circuitos.refrescar();
  }

  // Cómo se llama ahora una tarea del formulario: su nombre, el automático o «Tarea 2»
  function nombreDeTarea(li) {
    const e = elegidos(li);
    return li.querySelector('[data-campo="nombre"]').value.trim() || (e.length ? nombreAutomatico(e) : li.querySelector(".tarea-titulo").textContent);
  }

  // Enseña u oculta el campo de un parámetro y marca su botón. Al ocultarlo
  // se borra lo escrito, para no guardar un dato que ya no se ve.
  function mostrarParametro(li, nombre, activo) {
    const caja = li.querySelector('[data-param="' + nombre + '"]'), campo = caja.querySelector("[data-campo]");
    li.querySelector('[data-mostrar="' + nombre + '"]').setAttribute("aria-pressed", String(activo));
    caja.hidden = !activo;
    if (!activo) { campo.value = ""; errorCampo(campo, caja.querySelector(".error-campo"), ""); }
    return campo;
  }

  // Añade una tarea al formulario: vacía, o con los datos de «t» si ya existe
  function anadirTarea(t = null) {
    const li = $("plantilla-tarea").content.firstElementChild.cloneNode(true);
    const id = "t" + (++contadorTareas);
    // Cada campo con su id y su etiqueta; cada error enlazado con aria-describedby
    for (const campo of li.querySelectorAll("[data-campo]")) {
      const nombre = campo.dataset.campo;
      campo.id = id + "-" + nombre;
      const etiqueta = li.querySelector('[data-para="' + nombre + '"]');
      if (etiqueta) etiqueta.htmlFor = campo.id;
      const err = li.querySelector('[data-error="' + nombre + '"]');
      if (err) { err.id = campo.id + "-error"; campo.setAttribute("aria-describedby", err.id); }
    }
    li.querySelector('[data-error="ejercicio"]').id = id + "-ejercicio-error";
    const ejercicios = t ? ejerciciosDe(t) : [];
    for (const e of ejercicios.length ? ejercicios : [{}]) anadirEjercicio(li, e.id_ejercicio);
    li.querySelector(".otro-ejercicio").addEventListener("click", () => anadirEjercicio(li).focus());
    li.querySelector(".nuevo-ejercicio").addEventListener("click", () => abrirEjercicio(li));
    li.querySelector(".quitar-tarea").addEventListener("click", () => { li.remove(); renumerar(); $("anadir-tarea").focus(); });
    li.querySelector(".subir-tarea").addEventListener("click", (ev) => moverTarea(li, -1, ev.currentTarget));
    li.querySelector(".bajar-tarea").addEventListener("click", (ev) => moverTarea(li, 1, ev.currentTarget));
    for (const chip of li.querySelectorAll(".chip-param")) {
      chip.addEventListener("click", () => {
        const activo = chip.getAttribute("aria-pressed") !== "true";
        const campo = mostrarParametro(li, chip.dataset.mostrar, activo);
        if (activo) campo.focus();
      });
    }
    if (t) rellenarTarea(li, t);
    $("lista-tareas").append(li);
    renumerar();
    return li;
  }

  // Los datos de una tarea que ya existe, tal como los escribiría el entrenador
  function rellenarTarea(li, t) {
    li.dataset.tarea = t.id_tarea;
    const coma = (n) => (n == null ? null : String(n).replace(".", ","));
    const datos = { repeticiones: t.repeticiones, km: coma(valor(t.tareas_km, "km")), duracion: formatoDuracion(valor(t.tareas_duracion, "duracion")),
                    vam: coma(valor(t.tareas_vam, "porcentaje_vam")), rm: coma(valor(t.tareas_1rm, "porcentaje_1rm")),
                    descanso: formatoDuracion(valor(t.tareas_descansos, "duracion_descanso")) };
    for (const [nombre, dato] of Object.entries(datos)) if (dato != null) mostrarParametro(li, nombre, true).value = dato;
    // El nombre solo se escribe si es propio: el automático cambia con los ejercicios
    const nombre = t.nombre_tarea === nombreAutomatico(elegidos(li)) ? "" : t.nombre_tarea;
    li.querySelector('[data-campo="parte"]').value = t.parte_sesion || "";
    li.querySelector('[data-campo="nombre"]').value = nombre;
    li.querySelector(".parametros").open = Boolean(nombre || t.parte_sesion);
  }

  function moverTarea(li, pasos, boton) {
    const vecina = pasos < 0 ? li.previousElementSibling : li.nextElementSibling;
    if (pasos < 0) vecina.before(li); else vecina.after(li);
    renumerar();
    // Al llegar a la punta ese botón se apaga: el foco pasa al otro
    (boton.disabled ? li.querySelector(pasos < 0 ? ".bajar-tarea" : ".subir-tarea") : boton).focus();
    li.scrollIntoView({ block: "nearest" });
  }

  function renumerar() {
    const tareas = [...$("lista-tareas").children];
    tareas.forEach((li, i) => {
      li.querySelector(".tarea-titulo").textContent = "Tarea " + (i + 1);
      const boton = (clase, apagado, texto) => {
        const b = li.querySelector(clase);
        b.disabled = apagado;
        b.setAttribute("aria-label", texto + " la tarea " + (i + 1));
      };
      boton(".subir-tarea", i === 0, "Subir");
      boton(".bajar-tarea", i === tareas.length - 1, "Bajar");
      boton(".quitar-tarea", tareas.length === 1, "Quitar");
    });
    circuitos.refrescar();
  }

  // Lee y comprueba una tarea. Devuelve { datos, primero } (primero = campo con error)
  function leerTarea(li) {
    const v = (n) => li.querySelector('[data-campo="' + n + '"]');
    let primero = null;
    const fallo = (n, texto) => {
      errorCampo(v(n), li.querySelector('[data-error="' + n + '"]'), texto);
      if (texto && !primero) primero = v(n);
    };

    // Ejercicios: al menos uno y sin repetir (una fila vacía de más no molesta)
    const lista = selectores(li), ids = elegidos(li).map((e) => e.id_ejercicio);
    const repetido = lista.find((s, i) => s.value && lista.findIndex((o) => o.value === s.value) < i);
    for (const s of lista) s.removeAttribute("aria-invalid");
    const mal = ids.length ? repetido : lista[0];
    errorCampo(mal || lista[0], li.querySelector('[data-error="ejercicio"]'),
      !ids.length ? "Elige el ejercicio (o créalo con «Crear uno nuevo»)." : repetido ? "Este ejercicio ya está en la tarea: elige otro o quítalo." : "");
    if (mal) primero = mal;

    const reps = numero(v("repeticiones").value);
    fallo("repeticiones", reps === undefined || (reps != null && (!Number.isInteger(reps) || reps < 1)) ? "Escribe un número entero (1, 2, 3…)." : "");
    const km = numero(v("km").value);
    fallo("km", km === undefined || (km != null && km <= 0) ? "Escribe los km con números (por ejemplo 0,4)." : "");
    const dur = duracion(v("duracion").value);
    fallo("duracion", dur === undefined ? "Escríbela como mm:ss (por ejemplo 20:00) o en minutos." : "");
    const desc = duracion(v("descanso").value);
    fallo("descanso", desc === undefined ? "Escríbelo como mm:ss (por ejemplo 1:30)." : "");
    const vam = numero(v("vam").value);
    fallo("vam", vam === undefined || (vam != null && (vam <= 0 || vam > 200)) ? "Escribe un porcentaje (por ejemplo 105)." : "");
    const rm = numero(v("rm").value);
    fallo("rm", rm === undefined || (rm != null && (rm <= 0 || rm > 120)) ? "Escribe un porcentaje (por ejemplo 75)." : "");

    const nombre = v("nombre").value.trim() || (ids.length ? nombreAutomatico(elegidos(li)) : "");
    const datos = { nombre_tarea: nombre, ejercicios: ids, parte_sesion: v("parte").value || null, repeticiones: reps };
    if (li.dataset.tarea) datos.id_tarea = li.dataset.tarea;   // ya existía: se cambia esa misma
    if (km != null) datos.km = km;
    if (dur != null) datos.duracion = dur;
    if (vam != null) datos.porcentaje_vam = vam;
    if (rm != null) datos.porcentaje_1rm = rm;
    if (desc != null) datos.duracion_descanso = desc;
    return { datos, primero };
  }

  // Semana de ese día; si el grupo aún no tiene, se crea (y la siguen sus atletas).
  // «tipo»: si hay varias (normal, lesionados…), la que se prefiere
  async function semanaDelDia(fecha, tipo = TIPO_POR_DEFECTO) {
    const delGrupo = estado.semanas.filter((s) => s.nombre_grupo === estado.grupo && s.fecha_inicio <= fecha && s.fecha_fin >= fecha);
    const existente = delGrupo.find((s) => s.tipo_planificacion === tipo) || delGrupo[0];
    if (existente) return { semana: existente };

    const lunes = lunesDe(fecha);
    const semana = { fecha_inicio: lunes, tipo_planificacion: TIPO_POR_DEFECTO, nombre_grupo: estado.grupo, volumen_km: null,
                     numero_semana: numeroNuevaSemana(estado.semanas.filter((s) => s.nombre_grupo === estado.grupo), lunes), fecha_fin: sumarDias(lunes, 6) };
    // Rombo «Sigue»: todos los atletas del grupo siguen la semana nueva
    const p_atletas = estado.atletas.filter((a) => a.nombre_grupo === estado.grupo).map((a) => a.dni_atleta);
    const { error } = await db.rpc("guardar_semana", { p_semana: semana, p_atletas, p_anterior: null, p_copiar: null });
    if (error) return { error };
    estado.semanas.push(semana);
    return { semana };
  }

  async function guardarSesion(ev) {
    ev.preventDefault();
    const previa = estado.editando, dia = $("ses-fecha").value;
    let primero = null;
    errorCampo($("ses-fecha"), $("ses-fecha-error"), dia ? "" : "Elige el día de la sesión.");
    if (!dia) primero = $("ses-fecha");

    const tareas = [...$("lista-tareas").children];
    $("tareas-error").textContent = tareas.length ? "" : "Añade al menos una tarea.";
    const leidas = tareas.map(leerTarea);
    for (const t of leidas) if (t.primero && !primero) primero = t.primero;
    if (!tareas.length && !primero) primero = $("anadir-tarea");
    const { datos: p_circuitos, veces, primero: malCircuito } = circuitos.leer();
    primero = primero || malCircuito;
    if (primero) return primero.focus();

    const boton = $("guardar-sesion"), textoBoton = boton.textContent;
    boton.disabled = true;
    boton.textContent = "Guardando…";
    const caja = $("sesion-error");
    const fin = (error) => {
      boton.disabled = false;
      boton.textContent = textoBoton;
      if (error) { caja.textContent = mensajeError(error); caja.hidden = false; }
      return !error;
    };

    const { semana, error: errSemana } = await semanaDelDia(dia, (previa || semanas.elegida() || {}).tipo_planificacion);
    if (errSemana) return fin(errSemana);
    // El nombre se pone solo; si la sesión ya tenía uno propio, lo conserva
    const nombre = previa && previa.nombre_sesion !== nombreSesion(previa.fecha) ? previa.nombre_sesion : nombreSesion(dia);
    const p_tareas = leidas.map((t) => t.datos);
    const p_sesion = { nombre_grupo: semana.nombre_grupo, fecha_inicio: semana.fecha_inicio, tipo_planificacion: semana.tipo_planificacion,
                       nombre_sesion: nombre, fecha: dia, hora: $("ses-hora").value || null,
                       tipo_sesion: $("ses-tipo").value.trim() || null, volumen_km: kmSesion(p_tareas.map((t, i) => ({ ...t, veces: veces(tareas[i]) }))) };
    const { error } = previa
      ? await db.rpc("editar_sesion", { p_id_sesion: previa.id_sesion, p_sesion, p_tareas, p_circuitos })
      : await db.rpc("crear_sesion", { p_sesion, p_tareas, p_circuitos });
    if (!fin(error)) return;
    cerrarSesion();
    mostrarOk("Sesión «" + nombre + "» " + (previa ? "actualizada" : "guardada") + " con " + p_tareas.length + (p_tareas.length === 1 ? " tarea" : " tareas")
      + (p_circuitos.length ? " y " + p_circuitos.length + (p_circuitos.length === 1 ? " circuito." : " circuitos.") : "."));
    // Si la sesión ha cambiado de semana, el calendario va con ella
    if (previa && lunesDe(dia) !== lunesDe(previa.fecha)) { estado.lunes = lunesDe(dia); estado.tipo = semana.tipo_planificacion; }
    if (await cargar()) { pintar(); enfocarDia(dia); }
  }

  // ---------------------------------------------------------------
  // Nuevo ejercicio (catálogo propio del entrenador)
  // ---------------------------------------------------------------
  function abrirEjercicio(li) {
    estado.tareaDestino = li;
    $("eje-nombre").value = ""; $("eje-video").value = ""; $("eje-categoria").value = SIN_CATEGORIA;
    errorCampo($("eje-nombre"), $("eje-nombre-error"), "");
    errorCampo($("eje-video"), $("eje-video-error"), "");
    $("caja-ejercicio").hidden = false;
    $("eje-nombre").focus();
  }
  function cerrarEjercicio() {
    $("caja-ejercicio").hidden = true;
    const li = estado.tareaDestino;
    if (li && li.isConnected) selectores(li).at(-1).focus();
  }

  async function guardarEjercicio() {
    const nombre = $("eje-nombre").value.trim();
    const video = enlaceWeb($("eje-video").value);
    if (!nombre) { errorCampo($("eje-nombre"), $("eje-nombre-error"), "Escribe el nombre del ejercicio."); return $("eje-nombre").focus(); }
    errorCampo($("eje-video"), $("eje-video-error"), video === undefined ? "Copia el enlace completo del vídeo (por ejemplo https://youtu.be/…)." : "");
    if (video === undefined) return $("eje-video").focus();
    const repetido = estado.ejercicios.find((e) => e.nombre_ejercicio.toLowerCase() === nombre.toLowerCase());
    let nuevo = repetido;
    if (!repetido) {
      const boton = $("guardar-ejercicio");
      boton.disabled = true;
      const { data, error } = await db.from("ejercicios")
        .insert({ dni_entrenador: estado.cuenta.perfil.dni, nombre_ejercicio: nombre, categoria: $("eje-categoria").value, video_demostracion: video })
        .select("id_ejercicio, nombre_ejercicio, categoria").single();
      boton.disabled = false;
      if (error) { errorCampo($("eje-nombre"), $("eje-nombre-error"), mensajeError(error)); return $("eje-nombre").focus(); }
      nuevo = data;
      estado.ejercicios.push(nuevo);
      estado.ejercicios.sort((a, b) => a.nombre_ejercicio.localeCompare(b.nombre_ejercicio, "es"));
    }
    // Refrescar todos los desplegables sin perder lo elegido, y elegir el nuevo
    for (const sel of $("lista-tareas").querySelectorAll('[data-campo="ejercicio"]')) opcionesEjercicio(sel, sel.value);
    const li = estado.tareaDestino;
    if (li && li.isConnected) {
      // En la primera fila vacía; si no queda ninguna, en una nueva
      const vacia = selectores(li).find((s) => !s.value);
      if (vacia) { vacia.value = nuevo.id_ejercicio; cambianEjercicios(li); }
      else anadirEjercicio(li, nuevo.id_ejercicio);
    }
    cerrarEjercicio();
  }

  // ---------------------------------------------------------------
  // Arranque
  // ---------------------------------------------------------------
  async function iniciar() {
    estado.cuenta = await abrirPanel("entrenador");
    if (!estado.cuenta.roles.includes("entrenador")) {
      $("solo-entrenadores").hidden = false;
      return;
    }
    $("semana-anterior").addEventListener("click", () => moverSemana(-7));
    $("semana-siguiente").addEventListener("click", () => moverSemana(7));
    $("ir-hoy").addEventListener("click", () => moverSemana(0));
    for (const c of CATEGORIAS) $("eje-categoria").add(new Option(c, c));
    $("form-sesion").addEventListener("submit", guardarSesion);
    $("ses-fecha").addEventListener("change", pintarDia);
    $("cancelar-sesion").addEventListener("click", cerrarSesion);
    $("cerrar-objetivos").addEventListener("click", () => $("dialogo-objetivos").close());
    $("anadir-tarea").addEventListener("click", () => { $("tareas-error").textContent = ""; anadirTarea().querySelector("select").focus(); });
    $("guardar-ejercicio").addEventListener("click", guardarEjercicio);
    $("cancelar-ejercicio").addEventListener("click", cerrarEjercicio);
    $("eje-nombre").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); guardarEjercicio(); } });

    circuitos = window.Cronos.circuitosPlan({ errorCampo, numero, duracion, nombreDeTarea, anadirTarea });
    semanas = window.Cronos.semanasPlan({ estado, numeroNuevaSemana, errorCampo, mensajeError, mostrarOk, pintarSemana,
      recargar: async () => { const bien = await cargar(); if (bien) pintar(); return bien; } });
    if (await cargar()) pintar();
  }

  window.Cronos.plan = { numero, duracion, sumarDias, lunesDe, numeroNuevaSemana, kmSesion, nombreAutomatico, rango, mensajeError };
  iniciar();
})();
