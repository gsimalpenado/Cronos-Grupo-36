// =====================================================================
// COMÚN A LOS PANELES (atleta.html y entrenador.html)
//   * Si no hay sesión, vuelve a la pantalla de acceso.
//   * Si la cuenta no tiene el rol de este panel, la manda al suyo.
//   * Rellena la cabecera: nombre, cambiar de panel y "Salir".
// Uso: Cronos.abrirPanel("atleta" | "entrenador").then(cuenta => …)
// =====================================================================
(function () {
  const { $, cargarCuenta, panelDe, salir } = window.Cronos;

  async function abrirPanel(tipo) {
    const cuenta = await cargarCuenta();
    if (!cuenta) { location.replace("index.html"); return new Promise(() => {}); }

    const destino = panelDe(cuenta, tipo);
    const pagina = tipo + ".html";
    if (destino !== pagina) {
      // No le corresponde este panel (o aún no puede entrar): a su sitio
      location.replace(typeof destino === "string" ? destino : "index.html");
      return new Promise(() => {});
    }

    // Cabecera
    $("usuario-nombre").textContent = cuenta.perfil.nombre_apellidos;
    const esEntrenador = cuenta.roles.includes("entrenador") || cuenta.roles.includes("admin");
    const esAtleta = cuenta.roles.includes("atleta");
    const cambiar = $("cambiar-panel");
    if (tipo === "entrenador" && esAtleta) {
      cambiar.href = "atleta.html"; cambiar.textContent = "Ver como atleta"; cambiar.hidden = false;
    } else if (tipo === "atleta" && esEntrenador) {
      cambiar.href = "entrenador.html"; cambiar.textContent = "Ver como entrenador"; cambiar.hidden = false;
    }
    $("boton-salir").addEventListener("click", salir);
    $("contenido").hidden = false;
    return cuenta;
  }

  // Fecha "AAAA-MM-DD" de hoy en hora local (no en UTC)
  function hoyTexto(desplazamientoDias = 0) {
    const d = new Date();
    d.setDate(d.getDate() + desplazamientoDias);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function fechaLarga(texto) {
    const [a, m, d] = texto.split("-").map(Number);
    return new Date(a, m - 1, d).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
  }

  // Crea un elemento con texto (siempre textContent: nunca se ejecuta HTML ajeno)
  function el(etiqueta, texto, clase) {
    const e = document.createElement(etiqueta);
    if (texto != null) e.textContent = texto;
    if (clase) e.className = clase;
    return e;
  }

  // Enlace escrito por una persona → dirección segura para un <a href>.
  //   "youtu.be/abc" → "https://youtu.be/abc" · "" → null
  //   "javascript:…" o algo que no es un enlace → undefined (no válido)
  function enlaceWeb(texto) {
    const t = String(texto ?? "").trim();
    if (!t) return null;
    try {
      const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : "https://" + t);
      return /^https?:$/.test(url.protocol) && /[^.]\.[^.]/.test(url.hostname) ? url.href : undefined;
    } catch { return undefined; }
  }

  // Categorías de los ejercicios: las mismas que acepta la base de datos
  // (migración 010), en el orden en que se enseñan
  const SIN_CATEGORIA = "Sin categoría";
  const CATEGORIAS = ["Carrera", "Técnica de carrera", "Movilidad", "Estiramientos", "Fuerza", "Core", "Pliometría", "Readaptación", SIN_CATEGORIA];

  // Los botones «Borrar» piden una segunda pulsación, porque no se puede
  // deshacer. Devuelve true solo en la segunda (hay 4 segundos para darla).
  function confirmado(boton, que) {
    if (boton.dataset.confirmar === "1") return true;
    const texto = boton.textContent, etiqueta = boton.getAttribute("aria-label");
    boton.dataset.confirmar = "1";
    boton.textContent = "Pulsa otra vez";
    boton.setAttribute("aria-label", "Pulsa otra vez para borrar " + que);
    setTimeout(() => { boton.dataset.confirmar = ""; boton.textContent = texto; boton.setAttribute("aria-label", etiqueta); }, 4000);
    return false;
  }

  Object.assign(window.Cronos, { abrirPanel, hoyTexto, fechaLarga, el, enlaceWeb, CATEGORIAS, SIN_CATEGORIA, confirmado });
})();
