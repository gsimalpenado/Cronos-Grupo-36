// =====================================================================
// CALENDARIO SEMANAL (común a planificar.html y atleta.html)
// Fechas en texto "AAAA-MM-DD" (hora local) y el dibujo de los 7 días.
// Uso: Cronos.cal.pintarDias(caja, { lunes, sesiones, tarjeta, alAnadir })
//   · tarjeta(sesion) → <li> con la sesión (cada página dibuja la suya)
//   · alAnadir(fecha) → opcional: si se da, cada día tiene un botón «+»
// =====================================================================
(function () {
  const { el, hoyTexto } = window.Cronos;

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

  window.Cronos.cal = { aFecha, aTexto, sumarDias, lunesDe, rango, nombreDia, formatoKm, formatoDuracion, pintarDias };
})();
