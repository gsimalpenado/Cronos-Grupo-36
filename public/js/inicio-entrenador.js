// =====================================================================
// INICIO DEL ENTRENADOR (dashboard) · issue #21
// Lo primero que ve el entrenador en entrenador.html. Cuatro bloques:
//   1. pintarSaludo     → «Hola, Marta» + estado del día        (#22)
//   2. pintarProxima    → tarjeta «Próxima sesión»               (#23)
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

  // "Hoy", "Mañana" o "lunes, 7 de diciembre"
  function nombreDia(fecha, hoy) {
    if (fecha === hoy) return "Hoy";
    if (fecha === hoyTexto(1)) return "Mañana";
    return fechaLarga(fecha);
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

  // ---------- 2. Próxima sesión ----------
  function pintarProxima(dia, hoy, nGrupos) {
    const caja = $("proxima-contenido");
    caja.replaceChildren();
    $("proxima-titulo").textContent = dia.enCurso ? "Ahora mismo" : "Próxima sesión";

    const s = dia.proxima;
    if (!s) {
      if (!nGrupos) {
        caja.append(el("p", "Empieza creando tu primer grupo: después podrás invitar a tus atletas y programar sus sesiones.", "muted"));
        const ir = el("a", "Crear mi primer grupo", "boton");
        ir.href = "#titulo-nuevo-grupo";
        caja.append(ir);
      } else {
        caja.append(el("p", "No tienes sesiones programadas.", "muted"));
      }
      return;
    }

    caja.append(el("p", [nombreDia(s.fecha, hoy), horaCorta(s.hora)].filter(Boolean).join(" · "), "proxima-cuando"));
    caja.append(el("h3", s.nombre_sesion, "proxima-nombre"));
    const tareas = s.tareas || [];
    caja.append(el("p", [s.nombre_grupo, s.tipo_sesion, tareas.length + (tareas.length === 1 ? " tarea" : " tareas")]
      .filter(Boolean).join(" · "), "muted"));

    if (tareas.length) {
      const lista = el("ol", null, "tareas");
      lista.id = "proxima-tareas";
      lista.hidden = true;
      for (const t of tareas) {
        const ejercicio = t.ejercicios ? t.ejercicios.nombre_ejercicio : null;
        lista.append(el("li", [t.repeticiones ? t.repeticiones + " ×" : null, t.nombre_tarea, ejercicio && ejercicio !== t.nombre_tarea ? "(" + ejercicio + ")" : null]
          .filter(Boolean).join(" ")));
      }
      const ver = el("button", "Ver sesión", "boton");
      ver.type = "button";
      ver.setAttribute("aria-expanded", "false");
      ver.setAttribute("aria-controls", "proxima-tareas");
      ver.addEventListener("click", () => {
        const abrir = lista.hidden;
        lista.hidden = !abrir;
        ver.setAttribute("aria-expanded", String(abrir));
        ver.textContent = abrir ? "Ocultar tareas" : "Ver sesión";
      });
      caja.append(ver, lista);
    }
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
    pintarProxima(dia, hoy, datos.nGrupos);
    pintarResumen(datos.nAtletas, dia.sesionesHoy);
    $("inicio").setAttribute("aria-busy", "false");
    return dia;
  }

  window.Cronos.inicio = { calcularDia, pintar, pintarSaludo };
})();
