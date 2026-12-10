// =====================================================================
// PLANIFICACIÓN (planificar.html) · issues #27 y #32
// Calendario semanal: el entrenador elige un grupo, se mueve por las
// semanas (lunes a domingo) y pulsa «+» en un día para añadir una SESIÓN
// con sus TAREAS. Sigue el diagrama: Grupo → Semana → Sesión → Tarea.
//
//   · Semana: se crea SOLA al guardar la primera sesión de esas fechas
//     (lunes a domingo, «Semana normal») y todos los atletas del grupo
//     la siguen ("atletas_semanas", rombo Sigue).
//   · Sesión: SIEMPRE con la función crear_sesion (migración 009), que
//     guarda la sesión y sus tareas juntas (regla de la 007).
//   · Ejercicio nuevo: se crea desde la propia tarea («Nuevo»).
//
// Datos ajenos siempre con textContent (función el), nunca con innerHTML.
// =====================================================================
(function () {
  const { db, $, el, abrirPanel, avisoGeneral, hoyTexto } = window.Cronos;
  const TIPO_POR_DEFECTO = "Semana normal";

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

  function aFecha(texto) { const [a, m, d] = texto.split("-").map(Number); return new Date(a, m - 1, d); }
  function aTexto(f) { return f.getFullYear() + "-" + String(f.getMonth() + 1).padStart(2, "0") + "-" + String(f.getDate()).padStart(2, "0"); }
  function sumarDias(texto, n) { const f = aFecha(texto); f.setDate(f.getDate() + n); return aTexto(f); }
  function lunesDe(texto) { const f = aFecha(texto); f.setDate(f.getDate() - ((f.getDay() + 6) % 7)); return aTexto(f); }

  // Nº de una semana nueva: las que tiene el grupo antes de ella + 1
  function numeroNuevaSemana(semanasGrupo, lunes) {
    return semanasGrupo.filter((s) => s.fecha_inicio < lunes).length + 1;
  }

  // Km de una sesión = suma de (km × repeticiones) de sus tareas; null si ninguna tiene km
  function kmSesion(tareas) {
    const conKm = tareas.filter((t) => t.km != null);
    if (!conKm.length) return null;
    return Math.round(conKm.reduce((s, t) => s + t.km * (t.repeticiones || 1), 0) * 1000) / 1000;
  }

  // "7 – 13 dic" (o "29 dic – 4 ene")
  function rango(inicio, fin) {
    const f1 = aFecha(inicio), f2 = aFecha(fin);
    const mes = (f) => f.toLocaleDateString("es-ES", { month: "short" }).replace(".", "");
    return f1.getMonth() === f2.getMonth()
      ? f1.getDate() + " – " + f2.getDate() + " " + mes(f2)
      : f1.getDate() + " " + mes(f1) + " – " + f2.getDate() + " " + mes(f2);
  }

  // "lunes 7"
  const nombreDia = (fecha) => aFecha(fecha).toLocaleDateString("es-ES", { weekday: "long", day: "numeric" });

  // Error de Supabase → frase en español para el entrenador
  function mensajeError(error) {
    const m = (error && (error.message || String(error))) || "";
    if (error && error.code === "23505") return "Ya existe: hay otra con los mismos datos.";
    if (m.includes("CRONOS_SESION_SIN_TAREAS")) return "Añade al menos una tarea a la sesión.";
    if ((error && error.code === "42501") || m.includes("row-level security")) return "No tienes permiso para guardar esto en este grupo.";
    if (error && error.code === "23514") return "Algún dato no es válido (por ejemplo, un número negativo).";
    return "No se ha podido guardar: " + m;
  }

  const formatoKm = (n) => Number(n).toLocaleString("es-ES", { maximumFractionDigits: 2 });

  // ---------------------------------------------------------------
  // Estado de la pantalla
  // ---------------------------------------------------------------
  const estado = { cuenta: null, grupos: [], semanas: [], sesiones: [], ejercicios: [], atletas: [],
                   grupo: null, lunes: lunesDe(hoyTexto()), dia: null, tareaDestino: null };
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

  // Semanas del grupo que tocan la semana del calendario (puede haber varias: normal, lesionados…)
  function semanasVisibles() {
    const domingo = sumarDias(estado.lunes, 6);
    return estado.semanas.filter((s) => s.nombre_grupo === estado.grupo && s.fecha_inicio <= domingo && s.fecha_fin >= estado.lunes);
  }

  // ---------------------------------------------------------------
  // Cargar datos (las políticas RLS ya filtran: solo lo del entrenador)
  // ---------------------------------------------------------------
  async function cargar() {
    const [grupos, semanas, sesiones, ejercicios, atletas] = await Promise.all([
      db.from("grupos_entrenamiento").select("nombre_grupo").order("nombre_grupo"),
      db.from("semanas").select("fecha_inicio, tipo_planificacion, nombre_grupo, volumen_km, numero_semana, fecha_fin").order("fecha_inicio"),
      db.from("sesiones").select("id_sesion, nombre_sesion, fecha, hora, tipo_sesion, volumen_km, fecha_inicio, tipo_planificacion, nombre_grupo, " +
                                 "tareas(nombre_tarea, repeticiones, parte_sesion, ejercicios(nombre_ejercicio))")
        .order("fecha").order("hora"),
      db.from("ejercicios").select("id_ejercicio, nombre_ejercicio").eq("dni_entrenador", estado.cuenta.perfil.dni).order("nombre_ejercicio"),
      db.from("atletas").select("dni_atleta, nombre_grupo"),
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
    const semanas = semanasVisibles();
    const sesiones = estado.sesiones.filter((x) => x.nombre_grupo === estado.grupo && x.fecha >= lunes && x.fecha <= domingo);

    // Cabecera: «Semana 3 · 7 – 13 dic» y su resumen
    const principal = semanas.find((s) => s.tipo_planificacion === TIPO_POR_DEFECTO) || semanas[0];
    $("titulo-semana").textContent = (principal ? "Semana " + principal.numero_semana + " · " : "") + rango(lunes, domingo);
    const km = sesiones.reduce((suma, x) => suma + Number(x.volumen_km || 0), 0);
    const partes = [];
    if (semanas.length) partes.push(semanas.map((s) => s.tipo_planificacion).join(" / "));
    else partes.push("Sin planificar todavía");
    partes.push(sesiones.length + (sesiones.length === 1 ? " sesión" : " sesiones"));
    if (km) partes.push(formatoKm(km) + (principal && principal.volumen_km != null ? " de " + formatoKm(principal.volumen_km) : "") + " km");
    $("resumen-semana").textContent = partes.join(" · ");
    $("ir-hoy").hidden = lunes === lunesDe(hoy);

    // Los 7 días
    const caja = $("dias");
    caja.replaceChildren();
    for (let i = 0; i < 7; i++) {
      const fecha = sumarDias(lunes, i);
      const delDia = sesiones.filter((x) => x.fecha === fecha);
      const dia = el("section", null, "dia" + (fecha === hoy ? " dia-hoy" : "") + (fecha < hoy ? " dia-pasado" : ""));
      dia.setAttribute("aria-label", nombreDia(fecha) + (fecha === hoy ? " (hoy)" : ""));
      const cab = el("div", null, "dia-cabecera");
      const titulo = el("h3", null, "dia-titulo");
      titulo.append(el("span", aFecha(fecha).toLocaleDateString("es-ES", { weekday: "short" }).replace(".", ""), "dia-semana"));
      titulo.append(el("span", String(aFecha(fecha).getDate()), "dia-numero"));
      cab.append(titulo);
      if (fecha === hoy) cab.append(el("span", "Hoy", "chip chip-en-curso"));
      const mas = el("button", "+", "boton secundario pequeno boton-mas");
      mas.type = "button";
      mas.setAttribute("aria-label", "Añadir sesión el " + nombreDia(fecha));
      mas.addEventListener("click", () => abrirSesion(fecha));
      cab.append(mas);
      dia.append(cab);

      if (delDia.length) {
        const ul = el("ul", null, "sesiones-dia");
        for (const x of delDia) ul.append(tarjetaSesion(x));
        dia.append(ul);
      } else {
        dia.append(el("p", "Descanso", "muted sin-margen dia-vacio"));
      }
      caja.append(dia);
    }
  }

  function tarjetaSesion(x) {
    const li = el("li");
    const det = el("details", null, "sesion");
    const sum = el("summary");
    if (x.hora) sum.append(el("span", x.hora.slice(0, 5), "sesion-hora"));
    sum.append(el("strong", x.nombre_sesion));
    const n = (x.tareas || []).length;
    sum.append(el("span", [n + (n === 1 ? " tarea" : " tareas"), x.tipo_sesion, x.volumen_km != null ? formatoKm(x.volumen_km) + " km" : null].filter(Boolean).join(" · "), "muted sesion-datos"));
    det.append(sum);
    const ol = el("ol", null, "tareas");
    for (const ta of x.tareas || []) {
      const ej = ta.ejercicios ? ta.ejercicios.nombre_ejercicio : null;
      ol.append(el("li", [ta.repeticiones ? ta.repeticiones + " ×" : null, ta.nombre_tarea, ej && ej !== ta.nombre_tarea ? "(" + ej + ")" : null].filter(Boolean).join(" ")));
    }
    det.append(ol);
    li.append(det);
    return li;
  }

  function moverSemana(dias) {
    estado.lunes = dias === 0 ? lunesDe(hoyTexto()) : sumarDias(estado.lunes, dias);
    pintarSemana();
  }

  // ---------------------------------------------------------------
  // Nueva sesión (diálogo) con sus tareas
  // ---------------------------------------------------------------
  function abrirSesion(fecha) {
    estado.dia = fecha;
    const f = $("form-sesion");
    f.reset();
    errorCampo($("ses-nombre"), $("ses-nombre-error"), "");
    $("tareas-error").textContent = "";
    $("sesion-error").hidden = true;
    $("caja-ejercicio").hidden = true;
    const d = nombreDia(fecha);
    $("sesion-semana").textContent = d.charAt(0).toUpperCase() + d.slice(1) + " · " + estado.grupo;
    $("lista-tareas").replaceChildren();
    anadirTarea();
    $("dialogo-sesion").showModal();
    $("ses-nombre").focus();
  }

  function cerrarSesion() { $("dialogo-sesion").close(); }

  function opcionesEjercicio(select, elegido) {
    select.replaceChildren();
    const vacia = el("option", estado.ejercicios.length ? "Elige un ejercicio…" : "Aún no tienes ejercicios: pulsa «Nuevo»");
    vacia.value = "";
    select.append(vacia);
    for (const e of estado.ejercicios) {
      const o = el("option", e.nombre_ejercicio);
      o.value = e.id_ejercicio;
      select.append(o);
    }
    select.value = elegido || "";
  }

  function anadirTarea() {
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
    opcionesEjercicio(li.querySelector('[data-campo="ejercicio"]'));
    li.querySelector(".quitar-tarea").addEventListener("click", () => { li.remove(); renumerar(); });
    li.querySelector(".nuevo-ejercicio").addEventListener("click", () => abrirEjercicio(li));
    $("lista-tareas").append(li);
    renumerar();
    return li;
  }

  function renumerar() {
    const tareas = [...$("lista-tareas").children];
    tareas.forEach((li, i) => {
      li.querySelector(".tarea-titulo").textContent = "Tarea " + (i + 1);
      const quitar = li.querySelector(".quitar-tarea");
      quitar.disabled = tareas.length === 1;
      quitar.setAttribute("aria-label", "Quitar la tarea " + (i + 1));
      li.querySelector(".nuevo-ejercicio").setAttribute("aria-label", "Nuevo ejercicio para la tarea " + (i + 1));
    });
  }

  // Lee y comprueba una tarea. Devuelve { datos, primero } (primero = campo con error)
  function leerTarea(li) {
    const v = (n) => li.querySelector('[data-campo="' + n + '"]');
    let primero = null;
    const fallo = (n, texto) => {
      errorCampo(v(n), li.querySelector('[data-error="' + n + '"]'), texto);
      if (texto && !primero) primero = v(n);
    };

    const idEj = v("ejercicio").value;
    fallo("ejercicio", idEj ? "" : "Elige el ejercicio (o créalo con «Nuevo»).");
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

    // Si hay un error en «Más datos», abrir el desplegable para que se vea
    if (primero && primero.closest("details")) primero.closest("details").open = true;

    const ejercicio = estado.ejercicios.find((e) => e.id_ejercicio === idEj);
    const nombre = v("nombre").value.trim() || (ejercicio ? ejercicio.nombre_ejercicio : "");
    const datos = { nombre_tarea: nombre, id_ejercicio: idEj, parte_sesion: v("parte").value || null, repeticiones: reps };
    if (km != null) datos.km = km;
    if (dur != null) datos.duracion = dur;
    if (vam != null) datos.porcentaje_vam = vam;
    if (rm != null) datos.porcentaje_1rm = rm;
    if (desc != null) datos.duracion_descanso = desc;
    return { datos, primero };
  }

  // Semana de ese día; si el grupo aún no tiene, se crea (y la siguen sus atletas)
  async function semanaDelDia(fecha) {
    const delGrupo = estado.semanas.filter((s) => s.nombre_grupo === estado.grupo && s.fecha_inicio <= fecha && s.fecha_fin >= fecha);
    const existente = delGrupo.find((s) => s.tipo_planificacion === TIPO_POR_DEFECTO) || delGrupo[0];
    if (existente) return { semana: existente };

    const lunes = lunesDe(fecha);
    const semana = { fecha_inicio: lunes, tipo_planificacion: TIPO_POR_DEFECTO, nombre_grupo: estado.grupo, volumen_km: null,
                     numero_semana: numeroNuevaSemana(estado.semanas.filter((s) => s.nombre_grupo === estado.grupo), lunes), fecha_fin: sumarDias(lunes, 6) };
    const { error } = await db.from("semanas").insert(semana);
    if (error) return { error };
    estado.semanas.push(semana);
    // Rombo «Sigue»: todos los atletas del grupo siguen la semana nueva
    const atletas = estado.atletas.filter((a) => a.nombre_grupo === estado.grupo);
    if (atletas.length) {
      const r = await db.from("atletas_semanas").insert(atletas.map((a) => ({
        dni_atleta: a.dni_atleta, fecha_inicio: lunes, tipo_planificacion: TIPO_POR_DEFECTO, nombre_grupo: estado.grupo })));
      if (r.error) avisoGeneral("La semana se ha creado, pero no se ha podido asignar a los atletas: " + r.error.message);
    }
    return { semana };
  }

  async function guardarSesion(ev) {
    ev.preventDefault();
    const nombre = $("ses-nombre").value.trim();
    let primero = null;
    errorCampo($("ses-nombre"), $("ses-nombre-error"), nombre ? "" : "Escribe el nombre de la sesión.");
    if (!nombre) primero = $("ses-nombre");

    const tareas = [...$("lista-tareas").children];
    $("tareas-error").textContent = tareas.length ? "" : "Añade al menos una tarea.";
    const leidas = tareas.map(leerTarea);
    for (const t of leidas) if (t.primero && !primero) primero = t.primero;
    if (!tareas.length && !primero) primero = $("anadir-tarea");
    if (primero) return primero.focus();

    const boton = $("guardar-sesion");
    boton.disabled = true;
    boton.textContent = "Guardando…";
    const caja = $("sesion-error");
    const fin = (error) => {
      boton.disabled = false;
      boton.textContent = "Guardar sesión";
      if (error) { caja.textContent = mensajeError(error); caja.hidden = false; }
      return !error;
    };

    const { semana, error: errSemana } = await semanaDelDia(estado.dia);
    if (errSemana) return fin(errSemana);
    const datos = leidas.map((t) => t.datos);
    const { error } = await db.rpc("crear_sesion", {
      p_sesion: { nombre_grupo: semana.nombre_grupo, fecha_inicio: semana.fecha_inicio, tipo_planificacion: semana.tipo_planificacion,
                  nombre_sesion: nombre, fecha: estado.dia, hora: $("ses-hora").value || null,
                  tipo_sesion: $("ses-tipo").value.trim() || null, volumen_km: kmSesion(datos) },
      p_tareas: datos,
    });
    if (!fin(error)) return;
    cerrarSesion();
    mostrarOk("Sesión «" + nombre + "» guardada con " + datos.length + (datos.length === 1 ? " tarea." : " tareas."));
    if (await cargar()) pintar();
  }

  // ---------------------------------------------------------------
  // Nuevo ejercicio (catálogo propio del entrenador)
  // ---------------------------------------------------------------
  function abrirEjercicio(li) {
    estado.tareaDestino = li;
    $("eje-nombre").value = ""; $("eje-video").value = "";
    errorCampo($("eje-nombre"), $("eje-nombre-error"), "");
    $("caja-ejercicio").hidden = false;
    $("eje-nombre").focus();
  }
  function cerrarEjercicio() {
    $("caja-ejercicio").hidden = true;
    const li = estado.tareaDestino;
    if (li && li.isConnected) li.querySelector('[data-campo="ejercicio"]').focus();
  }

  async function guardarEjercicio() {
    const nombre = $("eje-nombre").value.trim();
    const video = $("eje-video").value.trim() || null;
    if (!nombre) { errorCampo($("eje-nombre"), $("eje-nombre-error"), "Escribe el nombre del ejercicio."); return $("eje-nombre").focus(); }
    const repetido = estado.ejercicios.find((e) => e.nombre_ejercicio.toLowerCase() === nombre.toLowerCase());
    let nuevo = repetido;
    if (!repetido) {
      const boton = $("guardar-ejercicio");
      boton.disabled = true;
      const { data, error } = await db.from("ejercicios")
        .insert({ dni_entrenador: estado.cuenta.perfil.dni, nombre_ejercicio: nombre, video_demostracion: video })
        .select("id_ejercicio, nombre_ejercicio").single();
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
      const sel = li.querySelector('[data-campo="ejercicio"]');
      sel.value = nuevo.id_ejercicio;
      errorCampo(sel, li.querySelector('[data-error="ejercicio"]'), "");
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
    $("form-sesion").addEventListener("submit", guardarSesion);
    $("cancelar-sesion").addEventListener("click", cerrarSesion);
    $("anadir-tarea").addEventListener("click", () => { $("tareas-error").textContent = ""; anadirTarea().querySelector("select").focus(); });
    $("guardar-ejercicio").addEventListener("click", guardarEjercicio);
    $("cancelar-ejercicio").addEventListener("click", cerrarEjercicio);
    $("eje-nombre").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); guardarEjercicio(); } });

    if (await cargar()) pintar();
  }

  window.Cronos.plan = { numero, duracion, sumarDias, lunesDe, numeroNuevaSemana, kmSesion, rango, mensajeError };
  iniciar();
})();
