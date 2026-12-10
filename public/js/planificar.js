// =====================================================================
// PLANIFICACIÓN (planificar.html) · issue #27
// El entrenador elige un grupo, crea sus SEMANAS y, dentro de cada una,
// SESIONES con sus TAREAS. Sigue el diagrama: Grupo → Semana → Sesión → Tarea.
//
//   · Semana: se guarda directamente en la tabla "semanas" y todos los
//     atletas del grupo la siguen ("atletas_semanas", rombo Sigue).
//   · Sesión: SIEMPRE con la función crear_sesion (migración 009), que
//     guarda la sesión y sus tareas juntas (una sesión no puede quedarse
//     sin tareas, regla de la 007).
//   · Ejercicio nuevo: se crea desde la propia tarea («Nuevo»).
//
// Datos ajenos siempre con textContent (función el), nunca con innerHTML.
// =====================================================================
(function () {
  const { db, $, el, abrirPanel, avisoGeneral, hoyTexto } = window.Cronos;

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
    if (/^\d+(\.\d+)?$/.test(t)) {                // solo minutos
      const total = Math.round(Number(t) * 60);
      h = Math.floor(total / 3600); m = Math.floor((total % 3600) / 60); s = total % 60;
    } else if (/^\d{1,3}:\d{1,2}$/.test(t)) {      // mm:ss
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

  // Valores que se proponen al crear una semana: la siguiente a la última del grupo
  function semanaPorDefecto(semanasGrupo, hoy) {
    if (!semanasGrupo.length) {
      const inicio = lunesDe(hoy);
      return { fecha_inicio: inicio, fecha_fin: sumarDias(inicio, 6), numero_semana: 1, tipo_planificacion: "Semana normal" };
    }
    const ultimaFin = semanasGrupo.map((s) => s.fecha_fin).sort().pop();
    const inicio = sumarDias(ultimaFin, 1);
    const n = Math.max(...semanasGrupo.map((s) => s.numero_semana || 0)) + 1;
    return { fecha_inicio: inicio, fecha_fin: sumarDias(inicio, 6), numero_semana: n, tipo_planificacion: "Semana normal" };
  }

  // "14 – 20 dic" (o "29 dic – 4 ene")
  function rango(semana) {
    const f1 = aFecha(semana.fecha_inicio), f2 = aFecha(semana.fecha_fin);
    const mes = (f) => f.toLocaleDateString("es-ES", { month: "short" }).replace(".", "");
    return f1.getMonth() === f2.getMonth()
      ? f1.getDate() + " – " + f2.getDate() + " " + mes(f2)
      : f1.getDate() + " " + mes(f1) + " – " + f2.getDate() + " " + mes(f2);
  }

  // "lun 14 · 18:00"
  function diaCorto(sesion) {
    const d = aFecha(sesion.fecha).toLocaleDateString("es-ES", { weekday: "short", day: "numeric" }).replace(".", "");
    return sesion.hora ? d + " · " + sesion.hora.slice(0, 5) : d;
  }

  // Error de Supabase → frase en español para el entrenador
  function mensajeError(error) {
    const m = (error && (error.message || String(error))) || "";
    if (error && error.code === "23505") return "Ya existe: hay otra con los mismos datos.";
    if (m.includes("CRONOS_SESION_SIN_TAREAS")) return "Añade al menos una tarea a la sesión.";
    if ((error && error.code === "42501") || m.includes("row-level security")) return "No tienes permiso para guardar esto en este grupo.";
    if (error && error.code === "23514") return "Algún dato no es válido (por ejemplo, un número negativo).";
    return "No se ha podido guardar: " + m;
  }

  // ---------------------------------------------------------------
  // Estado de la pantalla
  // ---------------------------------------------------------------
  const estado = { cuenta: null, grupos: [], semanas: [], sesiones: [], ejercicios: [], atletas: [], grupo: null, semanaDestino: null, tareaDestino: null };
  let contadorTareas = 0;

  function mostrarOk(texto) {
    const p = $("aviso-ok");
    p.textContent = texto; p.hidden = false;
    clearTimeout(mostrarOk.t); mostrarOk.t = setTimeout(() => { p.hidden = true; }, 6000);
  }

  // Error debajo de un campo (con aria-invalid y aria-describedby ya puestos)
  function errorCampo(input, cajaError, texto) {
    cajaError.textContent = texto || "";
    if (texto) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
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
  // Pintar: pestañas de grupos y lista de semanas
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
      b.addEventListener("click", () => { estado.grupo = g.nombre_grupo; cerrarFormSemana(); pintar(); });
      pestanas.append(b);
    }
    $("titulo-semanas").textContent = "Semanas de " + estado.grupo;
    pintarSemanas();
  }

  function pintarSemanas() {
    const hoy = hoyTexto();
    const caja = $("lista-semanas");
    caja.replaceChildren();
    const delGrupo = estado.semanas.filter((s) => s.nombre_grupo === estado.grupo);
    if (!delGrupo.length) {
      caja.append(el("p", "Este grupo aún no tiene semanas. Crea la primera con «+ Nueva semana».", "muted"));
      return;
    }
    const vigentes = delGrupo.filter((s) => s.fecha_fin >= hoy).sort((a, b) => a.fecha_inicio.localeCompare(b.fecha_inicio));
    const pasadas = delGrupo.filter((s) => s.fecha_fin < hoy).sort((a, b) => b.fecha_inicio.localeCompare(a.fecha_inicio));
    for (const s of vigentes) caja.append(tarjetaSemana(s, hoy));
    if (!vigentes.length) caja.append(el("p", "No hay semanas actuales ni futuras. Crea la siguiente con «+ Nueva semana».", "muted"));
    if (pasadas.length) {
      const d = el("details", null, "semanas-pasadas");
      d.append(el("summary", "Semanas pasadas (" + pasadas.length + ")"));
      for (const s of pasadas) d.append(tarjetaSemana(s, hoy));
      caja.append(d);
    }
  }

  function tarjetaSemana(semana, hoy) {
    const sesiones = estado.sesiones.filter((x) => x.nombre_grupo === semana.nombre_grupo &&
      x.fecha_inicio === semana.fecha_inicio && x.tipo_planificacion === semana.tipo_planificacion);
    const actual = semana.fecha_inicio <= hoy && hoy <= semana.fecha_fin;

    const t = el("article", null, "tarjeta semana" + (actual ? " semana-actual" : ""));
    t.append(el("h3", "Semana " + semana.numero_semana + " · " + rango(semana)));
    const chips = el("p", null, "chips");
    chips.append(el("span", semana.tipo_planificacion, "chip" + (/lesionad/i.test(semana.tipo_planificacion) ? " chip-aviso" : " chip-hoy")));
    if (actual) chips.append(el("span", "Esta semana", "chip chip-en-curso"));
    t.append(chips);

    const km = sesiones.reduce((suma, x) => suma + Number(x.volumen_km || 0), 0);
    const kmTexto = semana.volumen_km != null ? formatoKm(km) + " de " + formatoKm(semana.volumen_km) + " km planificados" : formatoKm(km) + " km planificados";
    t.append(el("p", kmTexto + " · " + sesiones.length + (sesiones.length === 1 ? " sesión" : " sesiones"), "muted"));

    if (!sesiones.length) t.append(el("p", "Sin sesiones todavía.", "muted"));
    else {
      const ul = el("ul", null, "sesiones-semana");
      for (const x of sesiones) {
        const li = el("li");
        const det = el("details");
        const sum = el("summary");
        sum.append(el("span", diaCorto(x), "sesion-dia"));
        sum.append(el("strong", x.nombre_sesion));
        const n = (x.tareas || []).length;
        sum.append(el("span", [n + (n === 1 ? " tarea" : " tareas"), x.tipo_sesion, x.volumen_km != null ? formatoKm(x.volumen_km) + " km" : null].filter(Boolean).join(" · "), "muted"));
        det.append(sum);
        const ol = el("ol", null, "tareas");
        for (const ta of x.tareas || []) {
          const ej = ta.ejercicios ? ta.ejercicios.nombre_ejercicio : null;
          ol.append(el("li", [ta.repeticiones ? ta.repeticiones + " ×" : null, ta.nombre_tarea, ej && ej !== ta.nombre_tarea ? "(" + ej + ")" : null].filter(Boolean).join(" ")));
        }
        det.append(ol);
        li.append(det);
        ul.append(li);
      }
      t.append(ul);
    }

    const b = el("button", "+ Sesión en esta semana", "boton secundario pequeno");
    b.type = "button";
    b.addEventListener("click", () => abrirSesion(semana));
    t.append(b);
    return t;
  }

  const formatoKm = (n) => Number(n).toLocaleString("es-ES", { maximumFractionDigits: 2 });

  // ---------------------------------------------------------------
  // Nueva semana
  // ---------------------------------------------------------------
  function abrirFormSemana() {
    const f = $("form-semana");
    const def = semanaPorDefecto(estado.semanas.filter((s) => s.nombre_grupo === estado.grupo), hoyTexto());
    $("sem-inicio").value = def.fecha_inicio;
    $("sem-fin").value = def.fecha_fin;
    $("sem-numero").value = def.numero_semana;
    $("sem-tipo").value = def.tipo_planificacion;
    $("sem-volumen").value = "";
    for (const id of ["sem-inicio", "sem-fin", "sem-numero", "sem-tipo", "sem-volumen"]) errorCampo($(id), $(id + "-error"), "");
    f.hidden = false;
    $("abrir-semana").setAttribute("aria-expanded", "true");
    $("sem-inicio").focus();
  }
  function cerrarFormSemana() {
    $("form-semana").hidden = true;
    $("abrir-semana").setAttribute("aria-expanded", "false");
  }

  async function guardarSemana(ev) {
    ev.preventDefault();
    const inicio = $("sem-inicio").value, fin = $("sem-fin").value;
    const n = Number($("sem-numero").value), tipo = $("sem-tipo").value.trim(), vol = numero($("sem-volumen").value);
    const errores = {
      "sem-inicio": !inicio ? "Elige el día en que empieza." : "",
      "sem-fin": !fin ? "Elige el día en que termina." : (inicio && fin < inicio ? "Tiene que terminar el mismo día o después de empezar." : ""),
      "sem-numero": !Number.isInteger(n) || n < 1 ? "Escribe un número de semana (1, 2, 3…)." : "",
      "sem-tipo": !tipo ? "Escribe el tipo de planificación." : "",
      "sem-volumen": vol === undefined || (vol != null && vol < 0) ? "Escribe un número de km (por ejemplo 45 o 42,5)." : "",
    };
    let primero = null;
    for (const [id, texto] of Object.entries(errores)) {
      errorCampo($(id), $(id + "-error"), texto);
      if (texto && !primero) primero = $(id);
    }
    if (primero) return primero.focus();

    const boton = ev.submitter || $("form-semana").querySelector("[type=submit]");
    boton.disabled = true;
    const fila = { fecha_inicio: inicio, tipo_planificacion: tipo, nombre_grupo: estado.grupo, volumen_km: vol, numero_semana: n, fecha_fin: fin };
    const { error } = await db.from("semanas").insert(fila);
    if (error) {
      boton.disabled = false;
      if (error.code === "23505") {
        errorCampo($("sem-inicio"), $("sem-inicio-error"), "Este grupo ya tiene una «" + tipo + "» que empieza ese día.");
        return $("sem-inicio").focus();
      }
      return avisoGeneral(mensajeError(error));
    }
    // Rombo «Sigue»: todos los atletas del grupo siguen la semana nueva
    const atletas = estado.atletas.filter((a) => a.nombre_grupo === estado.grupo);
    if (atletas.length) {
      const r = await db.from("atletas_semanas").insert(atletas.map((a) => ({
        dni_atleta: a.dni_atleta, fecha_inicio: inicio, tipo_planificacion: tipo, nombre_grupo: estado.grupo })));
      if (r.error) avisoGeneral("La semana se ha guardado, pero no se ha podido asignar a los atletas: " + r.error.message);
    }
    boton.disabled = false;
    cerrarFormSemana();
    mostrarOk("Semana " + n + " guardada.");
    if (await cargar()) pintar();
  }

  // ---------------------------------------------------------------
  // Nueva sesión (diálogo) con sus tareas
  // ---------------------------------------------------------------
  function abrirSesion(semana) {
    estado.semanaDestino = semana;
    const f = $("form-sesion");
    f.reset();
    for (const id of ["ses-nombre", "ses-fecha", "ses-volumen"]) errorCampo($(id), $(id + "-error"), "");
    $("tareas-error").textContent = "";
    $("sesion-error").hidden = true;
    $("caja-ejercicio").hidden = true;
    $("sesion-semana").textContent = "Semana " + semana.numero_semana + " · " + rango(semana) + " · " + semana.tipo_planificacion + " · " + semana.nombre_grupo;
    const fecha = $("ses-fecha");
    fecha.min = semana.fecha_inicio; fecha.max = semana.fecha_fin;
    const hoy = hoyTexto();
    fecha.value = hoy >= semana.fecha_inicio && hoy <= semana.fecha_fin ? hoy : semana.fecha_inicio;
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
    const marcar = (n, texto) => errorCampo(v(n), li.querySelector('[data-error="' + n + '"]'), texto);
    let primero = null;
    const fallo = (n, texto) => { marcar(n, texto); if (texto && !primero) primero = v(n); };

    const idEj = v("ejercicio").value;
    fallo("ejercicio", idEj ? "" : "Elige el ejercicio (o créalo con «Nuevo»).");
    const reps = numero(v("repeticiones").value);
    fallo("repeticiones", reps === undefined || (reps != null && (!Number.isInteger(reps) || reps < 1)) ? "Escribe un número entero (1, 2, 3…)." : "");
    const km = numero(v("km").value);
    fallo("km", km === undefined || (km != null && km <= 0) ? "Escribe los km con números (por ejemplo 0,4)." : "");
    const dur = duracion(v("duracion").value);
    fallo("duracion", dur === undefined ? "Escríbela como mm:ss (por ejemplo 20:00) o en minutos." : "");
    const vam = numero(v("vam").value);
    fallo("vam", vam === undefined || (vam != null && (vam <= 0 || vam > 200)) ? "Escribe un porcentaje (por ejemplo 105)." : "");
    const rm = numero(v("rm").value);
    fallo("rm", rm === undefined || (rm != null && (rm <= 0 || rm > 120)) ? "Escribe un porcentaje (por ejemplo 75)." : "");
    const desc = duracion(v("descanso").value);
    fallo("descanso", desc === undefined ? "Escríbelo como mm:ss (por ejemplo 1:30)." : "");

    // Si hay un error en los parámetros, abrir su desplegable para que se vea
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

  async function guardarSesion(ev) {
    ev.preventDefault();
    const s = estado.semanaDestino;
    const nombre = $("ses-nombre").value.trim(), fecha = $("ses-fecha").value, vol = numero($("ses-volumen").value);
    let primero = null;
    const fallo = (id, texto) => { errorCampo($(id), $(id + "-error"), texto); if (texto && !primero) primero = $(id); };
    fallo("ses-nombre", nombre ? "" : "Escribe el nombre de la sesión.");
    fallo("ses-fecha", !fecha ? "Elige el día." : (fecha < s.fecha_inicio || fecha > s.fecha_fin ? "Tiene que ser un día de esta semana (" + rango(s) + ")." : ""));
    fallo("ses-volumen", vol === undefined || (vol != null && vol < 0) ? "Escribe un número de km (por ejemplo 6 o 6,5)." : "");

    const tareas = [...$("lista-tareas").children];
    $("tareas-error").textContent = tareas.length ? "" : "Añade al menos una tarea.";
    const leidas = tareas.map(leerTarea);
    for (const t of leidas) if (t.primero && !primero) primero = t.primero;
    if (!tareas.length && !primero) primero = $("anadir-tarea");
    if (primero) return primero.focus();

    const boton = $("guardar-sesion");
    boton.disabled = true;
    boton.textContent = "Guardando…";
    const { error } = await db.rpc("crear_sesion", {
      p_sesion: { nombre_grupo: s.nombre_grupo, fecha_inicio: s.fecha_inicio, tipo_planificacion: s.tipo_planificacion,
                  nombre_sesion: nombre, fecha, hora: $("ses-hora").value || null, tipo_sesion: $("ses-tipo").value.trim() || null, volumen_km: vol },
      p_tareas: leidas.map((t) => t.datos),
    });
    boton.disabled = false;
    boton.textContent = "Guardar sesión";
    if (error) {
      const caja = $("sesion-error");
      caja.textContent = mensajeError(error);
      caja.hidden = false;
      return;
    }
    cerrarSesion();
    mostrarOk("Sesión «" + nombre + "» guardada con " + leidas.length + (leidas.length === 1 ? " tarea." : " tareas."));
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
    $("abrir-semana").addEventListener("click", () => ($("form-semana").hidden ? abrirFormSemana() : cerrarFormSemana()));
    $("cancelar-semana").addEventListener("click", () => { cerrarFormSemana(); $("abrir-semana").focus(); });
    $("form-semana").addEventListener("submit", guardarSemana);
    $("sem-inicio").addEventListener("change", () => { if ($("sem-inicio").value) $("sem-fin").value = sumarDias($("sem-inicio").value, 6); });
    $("form-sesion").addEventListener("submit", guardarSesion);
    $("cancelar-sesion").addEventListener("click", cerrarSesion);
    $("anadir-tarea").addEventListener("click", () => { $("tareas-error").textContent = ""; anadirTarea().querySelector("select").focus(); });
    $("guardar-ejercicio").addEventListener("click", guardarEjercicio);
    $("cancelar-ejercicio").addEventListener("click", cerrarEjercicio);
    $("eje-nombre").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); guardarEjercicio(); } });

    if (await cargar()) pintar();
  }

  window.Cronos.plan = { numero, duracion, sumarDias, lunesDe, semanaPorDefecto, rango, mensajeError };
  iniciar();
})();
