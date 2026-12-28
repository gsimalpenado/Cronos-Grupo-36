// =====================================================================
// LA SEMANA DE UN ATLETA (atleta.html y la ficha de mis-atletas.html)
// Título, resumen, botones ‹ › y los 7 días con sus sesiones, de solo
// lectura. En cada tarea con % VAM o % 1RM, el ritmo o los kg del atleta.
//
// Uso:  const semana = Cronos.semanaAtleta({ alFallar, … });
//       semana.ver({ grupo, valores });
//   · grupo: el grupo del atleta (null = todo lo que dejen ver las políticas RLS)
//   · valores: promesa con sus valores de los tests (Cronos.tests.valoresDe), o null
// La página tiene que tener: #semana-anterior, #semana-siguiente, #ir-hoy,
// #titulo-semana, #resumen-semana y #dias.
// =====================================================================
(function () {
  const { db, $, el, hoyTexto } = window.Cronos;
  const { sumarDias, lunesDe, rango, formatoKm, pintarDias, tarjetaSesion, CAMPOS_SESION } = window.Cronos.cal;

  function semanaAtleta({ alFallar, sinPlanificar, tituloObjetivo, faltaVam, falta1rm }) {
    let lunes = lunesDe(hoyTexto()), que = null, turno = 0;
    const ir = (nuevo) => { lunes = nuevo; cargar(); };
    $("semana-anterior").addEventListener("click", () => ir(sumarDias(lunes, -7)));
    $("semana-siguiente").addEventListener("click", () => ir(sumarDias(lunes, 7)));
    $("ir-hoy").addEventListener("click", () => ir(lunesDe(hoyTexto())));

    // El objetivo del atleta en una tarea con % VAM o % 1RM (null si no lleva)
    function cajaObjetivo(tarea, valores) {
      const o = window.Cronos.tests.objetivo(tarea, valores);
      if (!o) return null;
      const caja = el("div", null, "objetivo");
      caja.append(el("span", tituloObjetivo, "objetivo-titulo"));
      for (const texto of o.textos) caja.append(el("strong", texto));
      if (o.faltan.includes("VAM")) caja.append(el("span", faltaVam));
      if (o.faltan.includes("1RM")) caja.append(el("span", falta1rm));
      return caja;
    }

    async function cargar() {
      const mio = ++turno, domingo = sumarDias(lunes, 6);
      let ses = db.from("sesiones").select(CAMPOS_SESION).gte("fecha", lunes).lte("fecha", domingo);
      let sem = db.from("semanas").select("fecha_inicio, fecha_fin, tipo_planificacion, numero_semana, nombre_grupo")
        .lte("fecha_inicio", domingo).gte("fecha_fin", lunes);
      if (que.grupo) { ses = ses.eq("nombre_grupo", que.grupo); sem = sem.eq("nombre_grupo", que.grupo); }
      const [s, w, valores] = await Promise.all([ses.order("fecha").order("hora"), sem, que.valores]);
      if (mio !== turno) return;          // mientras tanto se ha elegido otra semana u otro atleta
      if (s.error || w.error) {
        $("resumen-semana").textContent = "No se ha podido cargar la semana.";
        return alFallar("No se ha podido cargar la semana: " + (s.error || w.error).message);
      }
      const sesiones = s.data.filter((x) => x.fecha >= lunes && x.fecha <= domingo);
      const semanas = w.data.filter((x) => x.fecha_inicio <= domingo && x.fecha_fin >= lunes);

      // Cabecera: «Semana 2 · 7 – 13 dic» y resumen
      $("titulo-semana").textContent = (semanas.length ? "Semana " + semanas[0].numero_semana + " · " : "") + rango(lunes, domingo);
      const km = sesiones.reduce((suma, x) => suma + Number(x.volumen_km || 0), 0);
      $("resumen-semana").textContent = [
        semanas.length ? semanas.map((x) => x.tipo_planificacion).join(" / ") : null,
        sesiones.length ? sesiones.length + (sesiones.length === 1 ? " sesión" : " sesiones") : sinPlanificar,
        km ? formatoKm(km) + " km" : null].filter(Boolean).join(" · ");
      $("ir-hoy").hidden = lunes === lunesDe(hoyTexto());
      pintarDias($("dias"), { lunes, sesiones, tarjeta: (x) => tarjetaSesion(x, { objetivo: valores && ((t) => cajaObjetivo(t, valores)) }) });
    }

    // Enseña la semana actual de un atleta
    function ver(nuevo) {
      que = nuevo;
      lunes = lunesDe(hoyTexto());
      $("titulo-semana").textContent = "Semana";
      $("resumen-semana").textContent = "Cargando…";
      $("dias").replaceChildren();
      return cargar();
    }
    return { ver };
  }

  window.Cronos.semanaAtleta = semanaAtleta;
})();
