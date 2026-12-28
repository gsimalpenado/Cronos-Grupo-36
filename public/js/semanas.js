// =====================================================================
// SEMANAS DE UN GRUPO (parte de planificar.html)
//   · Debajo de la cabecera: la semana que se está viendo, sus km, quién
//     la sigue y «Editar» o «Borrar». Si en esas fechas hay varias (carga,
//     lesionados…), se elige cuál se ve.
//   · Ventana «Nueva semana» / «Editar semana»: fechas, tipo, número, km
//     previstos, qué atletas la siguen y, al crearla, copiar las sesiones de otra.
//
// Sigue el diagrama: Grupo 1──N Semana y Atleta N──M Semana (rombo Sigue).
// Se guarda SIEMPRE con la función guardar_semana (migración 013): la
// semana, sus atletas y sus sesiones, todo o nada.
//
// planificar.js le pasa lo que comparten: Cronos.semanasPlan({ estado, … })
// =====================================================================
(function () {
  const { db, $, el, avisoGeneral, confirmado, hoyTexto } = window.Cronos;
  const { sumarDias, lunesDe, rango, formatoKm } = window.Cronos.cal;
  const { leerNumero } = window.Cronos.tests;

  const TIPO_POR_DEFECTO = "Semana normal";
  const TIPOS = [TIPO_POR_DEFECTO, "Semana de carga", "Semana de descarga", "Semana de competición", "Semana de lesionados", "Semana de transición", "Pretemporada"];

  const misma = (a, b) => a.fecha_inicio === b.fecha_inicio && a.tipo_planificacion === b.tipo_planificacion;

  function semanasPlan({ estado, numeroNuevaSemana, errorCampo, mensajeError, mostrarOk, pintarSemana, recargar }) {
    let turno = 0;
    let editando = null;          // la semana que se edita (null = nueva)
    let otras = new Map();        // en la ventana: dni → tipo de la otra semana que sigue en esas fechas
    let elegidos = null;          // en la ventana: DNI de los atletas marcados (null = aún sin decidir)
    let marcadosAMano = false;

    const delGrupo = () => estado.semanas.filter((s) => s.nombre_grupo === estado.grupo);
    const atletas = () => estado.atletas.filter((a) => a.nombre_grupo === estado.grupo);
    const sesionesDe = (s) => estado.sesiones.filter((x) => x.nombre_grupo === s.nombre_grupo && misma(x, s));
    // Semanas del grupo que tocan esas fechas, primero la normal
    const enFechas = (lunes) => delGrupo().filter((s) => s.fecha_inicio <= sumarDias(lunes, 6) && s.fecha_fin >= lunes)
      .sort((a, b) => (b.tipo_planificacion === TIPO_POR_DEFECTO) - (a.tipo_planificacion === TIPO_POR_DEFECTO) || a.tipo_planificacion.localeCompare(b.tipo_planificacion, "es"));

    // La que se ve en el calendario: la elegida o, si no está en estas fechas, la primera
    function elegida() {
      const aqui = enFechas(estado.lunes);
      return aqui.find((s) => s.tipo_planificacion === estado.tipo) || aqui[0] || null;
    }

    // Quién sigue qué en esas fechas (rombo Sigue)
    async function siguenEn(lunes) {
      const domingo = sumarDias(lunes, 6);
      const { data, error } = await db.from("atletas_semanas").select("dni_atleta, fecha_inicio, tipo_planificacion, nombre_grupo")
        .eq("nombre_grupo", estado.grupo).gte("fecha_inicio", sumarDias(lunes, -6)).lte("fecha_inicio", domingo);
      return error ? { error } : { siguen: data.filter((x) => enFechas(lunes).some((s) => misma(x, s))) };
    }

    function boton(texto, clase, alPulsar) {
      const b = el("button", texto, clase);
      b.type = "button";
      b.addEventListener("click", () => alPulsar(b));
      return b;
    }

    // ---------------------------------------------------------------
    // Debajo de la cabecera del calendario
    // ---------------------------------------------------------------
    async function pintar() {
      const mio = ++turno, caja = $("semana-elegida"), aqui = enFechas(estado.lunes), s = elegida();
      caja.replaceChildren();
      if (aqui.length > 1) {
        const pestanas = el("div", null, "pestanas-grupos pestanas-semanas");
        pestanas.setAttribute("role", "group");
        pestanas.setAttribute("aria-label", "Semanas de estas fechas");
        for (const w of aqui) {
          const b = boton(w.tipo_planificacion, "pestana-grupo", () => {
            estado.tipo = w.tipo_planificacion;
            pintarSemana();
            caja.querySelector("[aria-pressed=true]").focus();
          });
          b.setAttribute("aria-pressed", String(w === s));
          pestanas.append(b);
        }
        caja.append(pestanas);
      }
      const quien = el("p", s ? "Cargando atletas…" : "", "sin-margen muted");
      quien.setAttribute("aria-live", "polite");
      const aviso = el("p", null, "aviso info");
      aviso.setAttribute("role", "status");
      aviso.hidden = true;
      const acciones = el("div", null, "acciones");
      if (s) {
        caja.append(quien);
        const editar = boton("Editar semana", "boton secundario pequeno", () => abrir(s));
        editar.id = "editar-semana";
        const n = sesionesDe(s).length;
        acciones.append(editar, boton("Borrar semana", "boton secundario pequeno", (b) => borrar(b, s, n, aviso)));
      }
      const nueva = boton(s ? "Otra semana en estas fechas" : "Crear semana", "boton secundario pequeno", () => abrir(null));
      nueva.id = "nueva-semana";
      acciones.append(nueva);
      const sinSemana = el("p", null, "aviso info");
      sinSemana.hidden = true;
      caja.append(sinSemana, acciones, aviso);
      if (!s) return;

      const { siguen, error } = await siguenEn(estado.lunes);
      if (mio !== turno) return;          // mientras tanto se ha cambiado de semana o de grupo
      if (error) { quien.textContent = "No se ha podido cargar quién la sigue."; return; }
      const nombres = (lista) => lista.map((a) => a.nombre_apellidos).join(", ");
      const suyos = atletas().filter((a) => siguen.some((x) => x.dni_atleta === a.dni_atleta && misma(x, s)));
      const libres = atletas().filter((a) => !siguen.some((x) => x.dni_atleta === a.dni_atleta));
      quien.textContent = !atletas().length ? "Este grupo todavía no tiene atletas."
        : !suyos.length ? "No la sigue ningún atleta."
        : suyos.length === atletas().length && suyos.length > 1 ? "La sigue todo el grupo (" + suyos.length + " atletas)."
        : "La sigue" + (suyos.length > 1 ? "n: " : ": ") + nombres(suyos) + ".";
      sinSemana.hidden = !libres.length || s.fecha_fin < hoyTexto();   // en semanas ya pasadas no hace falta avisar
      sinSemana.textContent = "Sin semana en estas fechas: " + nombres(libres) + ". Edita una semana o crea otra para asignarles una.";
    }

    async function borrar(b, s, nSesiones, aviso) {
      const que = "«" + s.tipo_planificacion + "» del " + rango(s.fecha_inicio, s.fecha_fin);
      if (!confirmado(b, "la semana " + que)) {
        aviso.textContent = nSesiones ? "Se borrará la semana " + que + " con " + (nSesiones === 1 ? "su sesión." : "sus " + nSesiones + " sesiones.") + " No se puede deshacer."
          : "Se borrará la semana " + que + ", que no tiene sesiones.";
        aviso.hidden = false;
        setTimeout(() => { aviso.hidden = true; }, 4000);
        return;
      }
      b.disabled = true;
      // .select() devuelve lo borrado: si no vuelve nada, es que no se ha borrado
      const { data, error } = await db.from("semanas").delete().eq("nombre_grupo", s.nombre_grupo)
        .eq("fecha_inicio", s.fecha_inicio).eq("tipo_planificacion", s.tipo_planificacion).select("fecha_inicio");
      if (error || !data.length) {
        b.disabled = false;
        return avisoGeneral("No se ha podido borrar la semana" + (error ? ": " + error.message : ". Recarga la página y vuelve a probar."));
      }
      avisoGeneral("");
      mostrarOk("Semana " + que + " borrada.");
      if (await recargar()) $("nueva-semana").focus();
    }

    // ---------------------------------------------------------------
    // Ventana: nueva semana o editar una
    // ---------------------------------------------------------------
    function abrir(s) {
      editando = s;
      marcadosAMano = false;
      elegidos = null;
      const lunes = s ? s.fecha_inicio : estado.lunes;
      $("titulo-dialogo-semana").textContent = s ? "Editar semana" : "Nueva semana";
      $("semana-grupo").textContent = estado.grupo;
      $("sem-fecha").value = lunes;
      const usados = enFechas(lunes).map((x) => x.tipo_planificacion);
      const tipos = s && !TIPOS.includes(s.tipo_planificacion) ? [s.tipo_planificacion, ...TIPOS] : TIPOS;
      $("sem-tipo").replaceChildren(...tipos.map((t) => new Option(t, t)));
      $("sem-tipo").value = s ? s.tipo_planificacion : TIPOS.find((t) => !usados.includes(t)) || TIPO_POR_DEFECTO;
      $("sem-numero").value = s ? s.numero_semana : numeroDe(lunes);
      $("sem-km").value = s && s.volumen_km != null ? String(Number(s.volumen_km)).replace(".", ",") : "";

      // Copiar: solo al crear, y solo semanas con sesiones, de la más nueva a la más antigua
      const conSesiones = delGrupo().filter((x) => sesionesDe(x).length).sort((a, b) => b.fecha_inicio.localeCompare(a.fecha_inicio));
      $("campo-copiar").hidden = Boolean(s) || !conSesiones.length;
      $("sem-copiar").replaceChildren(new Option("No copiar nada", ""), ...conSesiones.map((x) => {
        const n = sesionesDe(x).length;
        return new Option(rango(x.fecha_inicio, x.fecha_fin) + " " + x.fecha_fin.slice(0, 4) + " · " + x.tipo_planificacion + " · " + n + (n === 1 ? " sesión" : " sesiones"),
          x.fecha_inicio + "|" + x.tipo_planificacion);
      }));
      $("ayuda-fecha").textContent = s && sesionesDe(s).length ? "Si cambias las fechas, sus sesiones se mueven con ella." : "Va de lunes a domingo: si eliges otro día, cuenta su lunes.";

      for (const id of ["sem-fecha", "sem-tipo", "sem-numero", "sem-km"]) errorCampo($(id), $(id + "-error"), "");
      $("semana-error").hidden = true;
      pintarAtletas(lunes);
      $("dialogo-semana").showModal();
      $("sem-fecha").focus();
    }

    // Las del mismo tramo de fechas llevan el mismo número
    function numeroDe(lunes) {
      const [ya] = enFechas(lunes);
      if (ya) return ya.numero_semana;
      return numeroNuevaSemana(delGrupo().filter((s, i, todas) => todas.findIndex((x) => x.fecha_inicio === s.fecha_inicio) === i), lunes);
    }

    let turnoAtletas = 0;
    async function pintarAtletas(lunes) {
      const mio = ++turnoAtletas, caja = $("sem-atletas"), boton = $("guardar-semana");
      if (!atletas().length) {
        otras = new Map();
        elegidos = new Set();
        return caja.replaceChildren(el("p", "Este grupo todavía no tiene atletas. Los que entren después la seguirán.", "muted sin-margen"));
      }
      boton.disabled = true;               // hasta saber quién la sigue, para no guardar una lista incompleta
      caja.replaceChildren(el("p", "Cargando…", "muted sin-margen"));
      const { siguen, error } = await siguenEn(lunes);
      if (mio !== turnoAtletas) return;
      if (error) return caja.replaceChildren(el("p", "No se han podido cargar los atletas: " + error.message + ". Cierra esta ventana y vuelve a probar.", "aviso error"));
      boton.disabled = false;
      const esta = (x) => editando && misma(x, editando);
      otras = new Map(siguen.filter((x) => !esta(x)).map((x) => [x.dni_atleta, x.tipo_planificacion]));
      // Al abrir: los que ya la siguen o, en una nueva, los que aún no tienen semana
      // (al cambiar la fecha no se pierde lo que ya se ha marcado a mano)
      if (!elegidos || (!editando && !marcadosAMano)) {
        elegidos = new Set(atletas().map((a) => a.dni_atleta).filter((dni) =>
          (editando ? siguen.some((x) => esta(x) && x.dni_atleta === dni) : !otras.has(dni))));
      }
      caja.replaceChildren(...atletas().map((a, i) => {
        const fila = el("div", null, "casilla"), casilla = el("input"), etiqueta = el("label", a.nombre_apellidos);
        casilla.type = "checkbox";
        casilla.id = "sem-atleta-" + i;
        casilla.value = a.dni_atleta;
        casilla.checked = elegidos.has(a.dni_atleta);
        casilla.addEventListener("change", () => { marcadosAMano = true; elegidos[casilla.checked ? "add" : "delete"](a.dni_atleta); });
        etiqueta.htmlFor = casilla.id;
        if (otras.has(a.dni_atleta)) etiqueta.append(el("span", " · ahora en «" + otras.get(a.dni_atleta) + "»", "muted"));
        fila.append(casilla, etiqueta);
        return fila;
      }));
    }

    function cambiaFecha() {
      const fecha = $("sem-fecha").value;
      if (!fecha) return;
      const lunes = lunesDe(fecha);
      $("sem-fecha").value = lunes;
      if (!editando) $("sem-numero").value = numeroDe(lunes);
      pintarAtletas(lunes);
    }

    async function guardar(ev) {
      ev.preventDefault();
      const b = $("guardar-semana");
      if (b.disabled) return;
      const fecha = $("sem-fecha").value, lunes = fecha && lunesDe(fecha), tipo = $("sem-tipo").value;
      const numero = leerNumero($("sem-numero").value, 0), km = leerNumero($("sem-km").value, 2);
      const repetida = lunes && delGrupo().some((s) => s !== editando && s.fecha_inicio === lunes && s.tipo_planificacion === tipo);
      const errores = [
        ["sem-fecha", lunes ? "" : "Elige la fecha."],
        ["sem-tipo", repetida ? "Ya hay una semana de este tipo en esas fechas. Elige otro tipo." : ""],
        ["sem-numero", numero ? "" : "Escribe un número de semana mayor que 0."],
        ["sem-km", km === undefined || km > 9999 ? "Escribe los km con números, por ejemplo 40 o 42,5." : ""],
      ];
      for (const [id, texto] of errores) errorCampo($(id), $(id + "-error"), texto);
      const mal = errores.find(([, texto]) => texto);
      if (mal) return $(mal[0]).focus();

      const [copiaInicio, ...copiaTipo] = $("campo-copiar").hidden ? [""] : $("sem-copiar").value.split("|");
      const p_atletas = [...elegidos];
      b.disabled = true;
      $("semana-error").hidden = true;
      const { error } = await db.rpc("guardar_semana", {
        p_semana: { nombre_grupo: estado.grupo, fecha_inicio: lunes, fecha_fin: sumarDias(lunes, 6), tipo_planificacion: tipo, numero_semana: numero, volumen_km: km },
        p_atletas,
        p_anterior: editando ? { fecha_inicio: editando.fecha_inicio, tipo_planificacion: editando.tipo_planificacion } : null,
        p_copiar: copiaInicio ? { fecha_inicio: copiaInicio, tipo_planificacion: copiaTipo.join("|") } : null,
      });
      b.disabled = false;
      if (error) {
        $("semana-error").textContent = mensajeError(error);
        $("semana-error").hidden = false;
        return;
      }
      const cambian = atletas().filter((a) => p_atletas.includes(a.dni_atleta) && otras.has(a.dni_atleta)).map((a) => a.nombre_apellidos);
      estado.lunes = lunes;
      estado.tipo = tipo;
      // La ventana se cierra cuando el calendario ya enseña lo nuevo, para que
      // nadie pulse «Borrar» sobre los datos de antes
      b.disabled = true;
      const bien = await recargar();
      b.disabled = false;
      $("dialogo-semana").close();
      mostrarOk((editando ? "Semana actualizada." : copiaInicio ? "Semana creada, con las sesiones copiadas." : "Semana creada.")
        + (cambian.length ? " " + (cambian.length > 1 ? "Cambian" : "Cambia") + " de semana: " + cambian.join(", ") + "." : ""));
      if (bien) $("editar-semana").focus({ preventScroll: true });
    }

    $("form-semana").addEventListener("submit", guardar);
    $("sem-fecha").addEventListener("change", cambiaFecha);
    $("cancelar-semana").addEventListener("click", () => $("dialogo-semana").close());

    return { pintar, elegida, enFechas };
  }

  window.Cronos.semanasPlan = semanasPlan;
  window.Cronos.SEMANA_NORMAL = TIPO_POR_DEFECTO;
})();
