// =====================================================================
// INICIO DEL ENTRENADOR (dashboard) · issue #21
// Lo primero que ve el entrenador en entrenador.html. Cuatro bloques:
//   1. pintarSaludo     → «Hola, Marta» + estado del día        (#22)
//   2. calendario       → calendario de la semana con sus sesiones
//   3. pintarResumen    → nº de atletas y sesiones de hoy        (#24)
//   4. Accesos rápidos  → están en el HTML (botones)             (#25)
// Los datos los trae entrenador.html; aquí solo se calculan y se pintan.
// Siempre con textContent (función el), nunca con innerHTML.
// =====================================================================
(function () {
  const { $, el, fechaLarga, hoyTexto } = window.Cronos;

  const DURACION_MIN = 90;   // minutos que se considera "en curso" una sesión

  // "18:30:00" → 1110 (minutos desde las 00:00); null si no tiene hora
  const minutos = (hora) => (hora ? Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5)) : null);
  const horaCorta = (hora) => (hora ? hora.slice(0, 5) : null);

  // Decide el estado del día y la próxima sesión.
  //   sesiones: las de hoy en adelante, ordenadas por fecha y hora
  //   hoy: "AAAA-MM-DD"; ahora: minutos desde las 00:00
  // Devuelve { estado: {texto, tipo}, proxima, enCurso, sesionesHoy }
  function calcularDia(sesiones, hoy, ahora) {
    const deHoy = sesiones.filter((s) => s.fecha === hoy);
    const enCurso = deHoy.find((s) => {
      const m = minutos(s.hora);
      return m != null && m <= ahora && ahora < m + DURACION_MIN;
    }) || null;
    const quedanHoy = deHoy.filter((s) => s.hora == null || minutos(s.hora) > ahora);
    const proxima = enCurso || sesiones.find((s) =>
      s.fecha > hoy || (s.fecha === hoy && (s.hora == null || minutos(s.hora) + DURACION_MIN > ahora))) || null;

    let estado;
    if (enCurso) estado = { texto: "Sesión en curso", tipo: "en-curso" };
    else if (quedanHoy.length) {
      const conHora = quedanHoy.find((s) => s.hora);
      estado = { texto: conHora ? "Próxima hoy a las " + horaCorta(conHora.hora) : "Tienes sesión hoy", tipo: "hoy" };
    } else if (deHoy.length) estado = { texto: "Sin más sesiones hoy", tipo: "hecho" };
    else estado = { texto: "Día libre", tipo: "libre" };

    return { estado, proxima, enCurso, sesionesHoy: deHoy.length };
  }

  // ---------- 1. Saludo y estado ----------
  function pintarSaludo(nombreCompleto, dia, nSolicitudes) {
    const nombre = (nombreCompleto || "").trim().split(/\s+/)[0] || "entrenador";
    $("saludo-nombre").textContent = "Hola, " + nombre;

    const estados = $("saludo-estado");
    estados.replaceChildren();
    const chip = el("span", dia.estado.texto, "chip chip-" + dia.estado.tipo);
    estados.append(chip);
    if (nSolicitudes > 0) {
      const enlace = el("a", nSolicitudes + (nSolicitudes === 1 ? " solicitud pendiente" : " solicitudes pendientes"), "chip chip-aviso");
      enlace.href = "#seccion-solicitudes";
      estados.append(enlace);
    }
  }

  // ---------- 2. Calendario de la semana ----------
  // Todas las sesiones de tus grupos (RLS: un entrenador solo recibe las suyas;
  // un admin, todas). ‹ › cambia de semana; cada sesión se abre con sus tareas.
  let lunesVisto = null;
  async function calendario() {
    const cal = window.Cronos.cal;
    if (lunesVisto === null) {
      lunesVisto = cal.lunesDe(hoyTexto());
      $("semana-anterior").addEventListener("click", () => { lunesVisto = cal.sumarDias(lunesVisto, -7); calendario(); });
      $("semana-siguiente").addEventListener("click", () => { lunesVisto = cal.sumarDias(lunesVisto, 7); calendario(); });
      $("ir-hoy").addEventListener("click", () => { lunesVisto = cal.lunesDe(hoyTexto()); calendario(); });
    }
    const lunes = lunesVisto, domingo = cal.sumarDias(lunes, 6);
    const r = await window.Cronos.db.from("sesiones").select(cal.CAMPOS_SESION)
      .gte("fecha", lunes).lte("fecha", domingo).order("fecha").order("hora");
    if (r.error) { $("resumen-semana").textContent = "No se ha podido cargar la semana."; return; }
    const sesiones = r.data.filter((x) => x.fecha >= lunes && x.fecha <= domingo);

    $("titulo-semana").textContent = "Tu semana · " + cal.rango(lunes, domingo);
    const km = sesiones.reduce((suma, x) => suma + Number(x.volumen_km || 0), 0);
    $("resumen-semana").textContent = sesiones.length
      ? [sesiones.length + (sesiones.length === 1 ? " sesión" : " sesiones"), km ? cal.formatoKm(km) + " km" : null].filter(Boolean).join(" · ")
      : "Sin sesiones esta semana";
    $("ir-hoy").hidden = lunes === cal.lunesDe(hoyTexto());
    cal.pintarDias($("dias"), { lunes, sesiones, tarjeta: (x) => cal.tarjetaSesion(x, { conGrupo: true }) });
  }

  // ---------- 3. Resumen ----------
  function pintarResumen(nAtletas, nSesionesHoy) {
    $("metrica-atletas").textContent = nAtletas;
    $("metrica-atletas-texto").textContent = nAtletas === 1 ? "atleta en tus grupos" : "atletas en tus grupos";
    $("metrica-hoy").textContent = nSesionesHoy;
    $("metrica-hoy-texto").textContent = nSesionesHoy === 1 ? "sesión hoy" : "sesiones hoy";
  }

  // Todo junto. datos = { nombre, sesiones, nAtletas, nGrupos, nSolicitudes }
  function pintar(datos) {
    const hoy = hoyTexto();
    const d = new Date();
    const dia = calcularDia(datos.sesiones, hoy, d.getHours() * 60 + d.getMinutes());
    pintarSaludo(datos.nombre, dia, datos.nSolicitudes);
    $("primer-grupo").hidden = datos.nGrupos > 0;
    pintarResumen(datos.nAtletas, dia.sesionesHoy);
    $("inicio").setAttribute("aria-busy", "false");
    return dia;
  }

  window.Cronos.inicio = { calcularDia, pintar, pintarSaludo, calendario };
})();
