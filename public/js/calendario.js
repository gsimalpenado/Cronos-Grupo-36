// =====================================================================
// CALENDARIO SEMANAL (común a planificar.html y atleta.html)
// Fechas en texto "AAAA-MM-DD" (hora local) y el dibujo de los 7 días.
// Uso: Cronos.cal.pintarDias(caja, { lunes, sesiones, tarjeta, alAnadir })
//   · tarjeta(sesion) → <li> con la sesión (cada página dibuja la suya)
//   · alAnadir(fecha) → opcional: si se da, cada día tiene un botón «+»
// =====================================================================
(function () {
  const { el, hoyTexto, enlaceWeb } = window.Cronos;

  function aFecha(texto) { const [a, m, d] = texto.split("-").map(Number); return new Date(a, m - 1, d); }
  function aTexto(f) { return f.getFullYear() + "-" + String(f.getMonth() + 1).padStart(2, "0") + "-" + String(f.getDate()).padStart(2, "0"); }
  function sumarDias(texto, n) { const f = aFecha(texto); f.setDate(f.getDate() + n); return aTexto(f); }
  function lunesDe(texto) { const f = aFecha(texto); f.setDate(f.getDate() - ((f.getDay() + 6) % 7)); return aTexto(f); }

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

  // 0.4 → "0,4"
  const formatoKm = (n) => Number(n).toLocaleString("es-ES", { maximumFractionDigits: 2 });

  // "00:01:30" → "1:30" · "01:02:00" → "1:02:00"
  function formatoDuracion(texto) {
    if (!texto) return null;
    const [h, m, s] = String(texto).split(":").map(Number);
    const dos = (x) => String(x).padStart(2, "0");
    return h ? h + ":" + dos(m) + ":" + dos(s || 0) : m + ":" + dos(s || 0);
  }

  // Los 7 días (lunes a domingo); hoy resaltado
  function pintarDias(caja, { lunes, sesiones, tarjeta, alAnadir }) {
    const hoy = hoyTexto();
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
      if (alAnadir) {
        const mas = el("button", "+", "boton secundario pequeno boton-mas");
        mas.type = "button";
        mas.setAttribute("aria-label", "Añadir sesión el " + nombreDia(fecha));
        mas.addEventListener("click", () => alAnadir(fecha));
        cab.append(mas);
      }
      dia.append(cab);

      if (delDia.length) {
        const ul = el("ul", null, "sesiones-dia");
        for (const x of delDia) ul.append(tarjeta(x));
        dia.append(ul);
      } else {
        dia.append(el("p", "Descanso", "muted sin-margen dia-vacio"));
      }
      caja.append(dia);
    }
  }

  // Lee un campo de una tabla relacionada (puede venir como objeto, lista o null)
  function valor(rel, campo) {
    const fila = Array.isArray(rel) ? rel[0] : rel;
    return fila ? fila[campo] : null;
  }

  // Desplegable «Cómo se hace» con las indicaciones y el vídeo del ejercicio
  // (null si el ejercicio no tiene ninguna de las dos cosas)
  function comoSeHace(ejercicio) {
    const indicaciones = valor(ejercicio, "indicaciones"), video = enlaceWeb(valor(ejercicio, "video_demostracion"));
    if (!indicaciones && !video) return null;
    const det = el("details", null, "como-se-hace");
    det.append(el("summary", "Cómo se hace"));
    if (indicaciones) det.append(el("p", indicaciones, "sin-margen"));
    if (video) {
      const a = el("a", "Ver vídeo", "enlace-video");
      a.href = video; a.target = "_blank"; a.rel = "noopener noreferrer";
      a.setAttribute("aria-label", "Ver el vídeo de " + valor(ejercicio, "nombre_ejercicio") + " (se abre en otra pestaña)");
      det.append(a);
    }
    return det;
  }

  // Una sesión de solo lectura con todas sus tareas (las de hoy, abiertas).
  // La usan el panel del atleta y el inicio del entrenador.
  //   conGrupo: true → añade el grupo (el entrenador puede tener varios)
  function tarjetaSesion(x, { conGrupo = false } = {}) {
    const li = el("li");
    const det = el("details", null, "sesion");
    det.open = x.fecha === hoyTexto();
    const sum = el("summary");
    if (x.hora) sum.append(el("span", x.hora.slice(0, 5), "sesion-hora"));
    sum.append(el("strong", x.nombre_sesion));
    const n = (x.tareas || []).length;
    sum.append(el("span", [conGrupo ? x.nombre_grupo : null, n + (n === 1 ? " tarea" : " tareas"), x.tipo_sesion,
      x.volumen_km ? formatoKm(x.volumen_km) + " km" : null].filter(Boolean).join(" · "), "muted sesion-datos"));
    det.append(sum);

    const ol = el("ol", null, "tareas tareas-atleta");
    for (const t of x.tareas || []) {
      const tarea = el("li");
      const ej = valor(t.ejercicios, "nombre_ejercicio");
      tarea.append(el("span", [t.repeticiones ? t.repeticiones + " ×" : null, t.nombre_tarea, ej && ej !== t.nombre_tarea ? "(" + ej + ")" : null].filter(Boolean).join(" "), "tarea-nombre"));
      const kmT = valor(t.tareas_km, "km"), vam = valor(t.tareas_vam, "porcentaje_vam"), rm = valor(t.tareas_1rm, "porcentaje_1rm");
      const dur = formatoDuracion(valor(t.tareas_duracion, "duracion")), desc = formatoDuracion(valor(t.tareas_descansos, "duracion_descanso"));
      const datos = [t.parte_sesion, kmT != null ? formatoKm(kmT) + " km" : null, dur, vam != null ? formatoKm(vam) + " % VAM" : null,
                     rm != null ? formatoKm(rm) + " % 1RM" : null, desc ? "descanso " + desc : null].filter(Boolean);
      if (datos.length) tarea.append(el("span", datos.join(" · "), "tarea-datos"));
      const como = comoSeHace(t.ejercicios);
      if (como) tarea.append(como);
      ol.append(tarea);
    }
    det.append(ol);
    li.append(det);
    return li;
  }

  // Lo que hay que pedir a Supabase para dibujar tarjetaSesion
  const CAMPOS_SESION = "id_sesion, nombre_sesion, fecha, hora, tipo_sesion, volumen_km, nombre_grupo, " +
    "tareas(nombre_tarea, parte_sesion, repeticiones, ejercicios(nombre_ejercicio, indicaciones, video_demostracion), " +
    "tareas_km(km), tareas_duracion(duracion), tareas_vam(porcentaje_vam), tareas_1rm(porcentaje_1rm), tareas_descansos(duracion_descanso))";

  window.Cronos.cal = { aFecha, aTexto, sumarDias, lunesDe, rango, nombreDia, formatoKm, formatoDuracion, pintarDias,
                        valor, tarjetaSesion, CAMPOS_SESION };
})();
