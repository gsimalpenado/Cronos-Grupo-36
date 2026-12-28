// =====================================================================
// CIRCUITOS de una sesión, dentro del diálogo de planificar.html
// Un circuito agrupa tareas DE ESA SESIÓN en bloques (migración 014):
// cada bloque puede llevar tareas distintas y una tarea puede estar en varios.
//
// Uso:  const circuitos = Cronos.circuitosPlan({ errorCampo, numero, duracion, nombreDeTarea, anadirTarea });
//   · abrir(sesion | null) → vacía el formulario o pone los circuitos de la sesión
//   · refrescar()          → las tareas han cambiado: vuelve a escribir sus botones
//   · leer()               → { datos (p_circuitos), veces: (li) → en cuántos bloques está, primero (campo con error) }
// Las tareas se guardan como su <li> del formulario, porque una tarea nueva
// aún no tiene id. Al guardar, cada una se convierte en su posición (1, 2, 3…).
// =====================================================================
(function () {
  const { $, el } = window.Cronos;
  const { circuitosDe, formatoDuracion } = window.Cronos.cal;
  const MAX_BLOQUES = 20;

  function circuitosPlan({ errorCampo, numero, duracion, nombreDeTarea, anadirTarea }) {
    let circuitos = [], contador = 0;       // cada uno: { li, id, bloques: [[<li> de tarea, …], …] }
    const tareas = () => [...$("lista-tareas").children];
    const campo = (c, n) => c.li.querySelector('[data-campo="' + n + '"]');
    const nBloques = (c) => { const n = numero(campo(c, "bloques").value); return Number.isInteger(n) && n >= 1 && n <= MAX_BLOQUES ? n : null; };

    // ---------- Añadir y quitar ----------
    // Vacío (3 bloques y 2:00 de descanso, como en el artefacto) o con los datos de «x» si ya existe
    function anadir(x = null) {
      const c = { li: $("plantilla-circuito").content.firstElementChild.cloneNode(true), id: x && x.id_circuito, bloques: x ? x.bloques : [] };
      const id = "c" + (++contador);
      for (const n of ["nombre", "bloques", "descanso"]) {
        const input = campo(c, n), error = c.li.querySelector('[data-error="' + n + '"]');
        input.id = id + "-" + n;
        error.id = input.id + "-error";
        input.setAttribute("aria-describedby", error.id);
        c.li.querySelector('[data-para="' + n + '"]').htmlFor = input.id;
      }
      campo(c, "nombre").value = x ? x.nombre_circuito : "";
      campo(c, "bloques").value = x ? x.bloques.length : 3;
      campo(c, "descanso").value = x ? formatoDuracion(x.descanso_entre_bloques) || "" : "2:00";
      campo(c, "bloques").addEventListener("input", () => pintarBloques(c));
      c.li.querySelector(".quitar-circuito").addEventListener("click", () => {
        circuitos = circuitos.filter((o) => o !== c);
        c.li.remove();
        renumerar();
        $("anadir-circuito").focus();
      });
      c.li.querySelector(".repetir-bloque").addEventListener("click", (ev) => {
        for (let i = 1; i < nBloques(c); i++) c.bloques[i] = [...c.bloques[0]];
        pintarBloques(c);
        ev.currentTarget.focus();
      });
      circuitos.push(c);
      $("lista-circuitos").append(c.li);
      renumerar();
      pintarBloques(c);
      return c;
    }

    function renumerar() {
      circuitos.forEach((c, i) => {
        c.li.querySelector(".circuito-titulo").textContent = "Circuito " + (i + 1);
        c.li.querySelector(".quitar-circuito").setAttribute("aria-label", "Quitar el circuito " + (i + 1));
      });
    }

    // ---------- Bloques: un botón por cada tarea de la sesión ----------
    // Se hacen en el orden en que se pulsan, y el número lo dice. Si se baja el
    // número de bloques, lo elegido en los que sobran se recuerda por si se vuelve a subir.
    function pintarBloques(c) {
      const n = nBloques(c), caja = c.li.querySelector(".bloques-circuito");
      if (!n) return caja.replaceChildren();
      while (c.bloques.length < n) c.bloques.push([]);
      c.li.querySelector(".repetir-bloque").hidden = n === 1 || !c.bloques[0].length;

      caja.replaceChildren(...c.bloques.slice(0, n).map((bloque, i) => {
        const caja = el("fieldset", null, "bloque-circuito"), chips = el("div", null, "chips-parametros");
        caja.append(el("legend", "Bloque " + (i + 1)), chips);
        tareas().forEach((li, j) => {
          const puesto = bloque.indexOf(li) + 1;
          const b = el("button", (puesto ? puesto + ". " : "") + nombreDeTarea(li), "chip-param chip-tarea");
          b.type = "button";
          b.setAttribute("aria-pressed", String(puesto > 0));
          b.addEventListener("click", () => {
            c.bloques[i] = puesto ? bloque.filter((o) => o !== li) : [...bloque, li];
            pintarBloques(c);
            enfocar(c, i, j);
          });
          chips.append(b);
        });
        const acciones = el("div", null, "acciones"), error = el("p", null, "error-campo");
        const boton = (texto, alPulsar) => {
          const b = el("button", texto, "boton secundario pequeno");
          b.type = "button";
          b.setAttribute("aria-label", texto + " (bloque " + (i + 1) + ")");
          b.addEventListener("click", alPulsar);
          acciones.append(b);
        };
        boton("+ Tarea nueva", () => {
          const li = anadirTarea();
          c.bloques[i] = [...c.bloques[i], li];
          pintarBloques(c);
          li.scrollIntoView({ block: "start" });
          li.querySelector("select").focus({ preventScroll: true });
        });
        if (i && !bloque.length && c.bloques[i - 1].length) boton("Igual que el bloque " + i, () => { c.bloques[i] = [...c.bloques[i - 1]]; pintarBloques(c); enfocar(c, i, 0); });
        error.id = campo(c, "nombre").id + "-bloque" + (i + 1);
        caja.setAttribute("aria-describedby", error.id);
        caja.append(error, acciones);
        return caja;
      }));
    }
    const enfocar = (c, i, j) => c.li.querySelectorAll(".bloque-circuito")[i].querySelectorAll(".chip-tarea")[j].focus();

    // Las tareas han cambiado de nombre, de sitio, o alguna se ha quitado
    function refrescar() {
      const hay = tareas();
      for (const c of circuitos) {
        c.bloques = c.bloques.map((b) => b.filter((li) => hay.includes(li)));
        const mal = [...c.li.querySelectorAll(".bloque-circuito .error-campo")].map((p) => p.textContent);
        pintarBloques(c);
        c.li.querySelectorAll(".bloque-circuito .error-campo").forEach((p, i) => { if (!c.bloques[i].length) p.textContent = mal[i] || ""; });
      }
    }

    // ---------- Abrir y leer ----------
    function abrir(sesion) {
      circuitos = [];
      $("lista-circuitos").replaceChildren();
      if (!sesion) return;
      const deId = new Map(tareas().map((li) => [li.dataset.tarea, li]));
      for (const x of circuitosDe(sesion)) anadir({ ...x, bloques: x.bloques.map((b) => b.map((t) => deId.get(t.id_tarea))) });
    }

    function leer() {
      const lista = tareas();
      let primero = null;
      const datos = circuitos.map((c) => {
        const fallo = (n, texto) => {
          errorCampo(campo(c, n), c.li.querySelector('[data-error="' + n + '"]'), texto);
          if (texto && !primero) primero = campo(c, n);
        };
        const nombre = campo(c, "nombre").value.trim(), descanso = duracion(campo(c, "descanso").value), n = nBloques(c);
        fallo("nombre", nombre ? "" : "Escribe el nombre del circuito.");
        fallo("bloques", n ? "" : "Escribe un número entre 1 y " + MAX_BLOQUES + ".");
        fallo("descanso", descanso === undefined ? "Escríbelo como mm:ss (por ejemplo 2:00)." : "");
        const bloques = c.bloques.slice(0, n || 0);
        c.li.querySelectorAll(".bloque-circuito").forEach((caja, i) => {
          caja.querySelector(".error-campo").textContent = bloques[i].length ? "" : "Elige al menos una tarea para este bloque.";
          if (!bloques[i].length && !primero) primero = caja.querySelector("button");
        });
        return { ...(c.id ? { id_circuito: c.id } : {}), nombre_circuito: nombre, descanso_entre_bloques: descanso || null,
                 bloques: bloques.map((b) => b.map((li) => lista.indexOf(li) + 1)) };
      });
      const enBloques = datos.flatMap((d) => d.bloques.flat());
      return { datos, primero, veces: (li) => enBloques.filter((p) => p === lista.indexOf(li) + 1).length };
    }

    $("anadir-circuito").addEventListener("click", () => campo(anadir(), "nombre").focus());
    $("lista-tareas").addEventListener("input", refrescar);
    return { abrir, refrescar, leer };
  }

  window.Cronos.circuitosPlan = circuitosPlan;
})();
