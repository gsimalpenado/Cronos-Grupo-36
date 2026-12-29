// =====================================================================
// VALORES DE LOS TESTS (común a tests.html, planificar.html, atleta.html y mis-atletas.html)
// Cálculos del test VAM (Brue) y del 1RM (Epley) y cómo se escriben, y el
// OBJETIVO de cada atleta en una tarea: del % VAM a su ritmo y del % 1RM a sus kg.
// El objetivo no se guarda: se calcula cada vez con el último test.
//
// La base de datos calcula y guarda ella sola la VAM y el 1RM (columnas
// "generated" de tests_vam y tests_1rm). Aquí se repite la MISMA fórmula
// solo para enseñar el resultado mientras el entrenador escribe.
// =====================================================================
(function () {
  const { el, hoyTexto, fechaLarga } = window.Cronos;
  const { aFecha, valor, ejerciciosDe } = window.Cronos.cal;

  // VAM = velocidad del último nivel + (segundos / 60) · 0,5      17 km/h y 45 s → 17.38
  // (se calcula en centésimas para redondear igual que la base de datos)
  function calcularVam(velocidad, segundos) {
    return Math.round(Math.round(velocidad * 100) + segundos * 5 / 6) / 100;
  }

  // 1RM = 0,033 · repeticiones · carga + carga                    100 kg × 5 → 116.5
  function calcular1rm(carga, repeticiones) {
    return Math.round(Math.round(carga * 100) * (1000 + 33 * repeticiones) / 1000) / 100;
  }

  // "17,5" → 17.5 · "" → null · "abc", "-3" o demasiados decimales → undefined (no válido)
  function leerNumero(texto, decimales) {
    const t = String(texto ?? "").trim().replace(",", ".");
    if (t === "") return null;
    const patron = decimales ? new RegExp("^\\d+(\\.\\d{1," + decimales + "})?$") : /^\d+$/;
    return patron.test(t) ? Number(t) : undefined;
  }

  const conComa = (n) => Number(n).toLocaleString("es-ES", { maximumFractionDigits: 2 });
  const fechaCorta = (f) => aFecha(f).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });

  // Del más nuevo al más antiguo (si son del mismo día, primero el último que se guardó)
  function ordenar(tests, clave) {
    return [...tests].sort((a, b) => b.fecha.localeCompare(a.fecha) || b[clave] - a[clave]);
  }

  // Lo que cambia entre los dos tests: tabla, columnas y textos
  const TIPOS = {
    vam: {
      tabla: "tests_vam", clave: "id_test_vam",
      campos: "id_test_vam, dni_atleta, fecha, velocidad_ultimo_nivel, segundos_aguantados, vam",
      resultado: (t) => conComa(t.vam) + " km/h",
      datos: (t) => "último nivel " + conComa(t.velocidad_ultimo_nivel) + " km/h + " + t.segundos_aguantados + " s",
    },
    rm: {
      tabla: "tests_1rm", clave: "id_test_1rm",
      campos: "id_test_1rm, dni_atleta, fecha, id_ejercicio, carga_kg, repeticiones, valor_1rm, ejercicios(nombre_ejercicio)",
      resultado: (t) => conComa(t.valor_1rm) + " kg",
      datos: (t) => nombreEjercicio(t) + ": " + conComa(t.carga_kg) + " kg × " + t.repeticiones + (t.repeticiones === 1 ? " repetición" : " repeticiones"),
    },
  };

  function nombreEjercicio(t) { return valor(t.ejercicios, "nombre_ejercicio") || "Ejercicio de otro entrenador"; }

  // Los valores que valen ahora: el último test VAM, o el último 1RM de CADA ejercicio
  function actuales(tipo, tests) {
    const orden = ordenar(tests, TIPOS[tipo].clave);
    if (tipo === "vam") return orden.slice(0, 1);
    const vistos = new Set();
    return orden.filter((t) => !vistos.has(t.id_ejercicio) && vistos.add(t.id_ejercicio));
  }

  // ---------- Objetivo de un atleta en una tarea ----------

  // Lo que vale ahora un atleta: { vam: 17.38 (o null), rm: Map(id_ejercicio → kg) }
  function valoresDe(testsVam, tests1rm) {
    const [ultimo] = actuales("vam", testsVam);
    return { vam: ultimo ? Number(ultimo.vam) : null, rm: new Map(actuales("rm", tests1rm).map((t) => [t.id_ejercicio, Number(t.valor_1rm)])) };
  }

  // 235 segundos → "3:55" · 3725 → "1:02:05"
  function tiempo(segundos) {
    const s = Math.round(segundos), h = Math.floor(s / 3600), dos = (x) => String(x).padStart(2, "0");
    return (h ? h + ":" + dos(Math.floor(s % 3600 / 60)) : Math.floor(s / 60)) + ":" + dos(s % 60);
  }
  const junto = (texto) => texto.replaceAll(" ", "\u00a0");   // para que «400 m en 1:19» no se parta en dos líneas
  const unDecimal = (n) => n.toLocaleString("es-ES", { maximumFractionDigits: 1 });

  // Tarea + valores → { textos: ["18,2 km/h · 3:17/km · 400 m en 1:19"], faltan: ["VAM", "1RM"] }
  // null si la tarea no lleva % VAM ni % 1RM. Con varios ejercicios, una carga por cada uno con test.
  function objetivo(tarea, valores) {
    const pVam = valor(tarea.tareas_vam, "porcentaje_vam"), pRm = valor(tarea.tareas_1rm, "porcentaje_1rm");
    if (pVam == null && pRm == null) return null;
    const textos = [], faltan = [];
    if (pVam != null) {
      if (valores.vam == null) faltan.push("VAM");
      else {
        const velocidad = valores.vam * pVam / 100, porKm = 3600 / velocidad, km = Number(valor(tarea.tareas_km, "km"));
        textos.push([unDecimal(velocidad) + " km/h", tiempo(porKm) + "/km",
          km ? (km < 1 ? Math.round(km * 1000) + " m" : conComa(km) + " km") + " en " + tiempo(km * porKm) : null]
          .filter(Boolean).map(junto).join(" · "));
      }
    }
    if (pRm != null) {
      const ejercicios = ejerciciosDe(tarea), conTest = ejercicios.filter((e) => valores.rm.has(e.id_ejercicio));
      for (const e of conTest) textos.push((ejercicios.length > 1 ? e.nombre_ejercicio + ": " : "") + unDecimal(valores.rm.get(e.id_ejercicio) * pRm / 100) + "\u00a0kg");
      if (!conTest.length) faltan.push("1RM");
    }
    return { textos, faltan };
  }

  // Un test del historial: <li> con el resultado, la fecha y los datos con los que se calculó
  function filaTest(tipo, t) {
    const li = el("li", null, "fila-test");
    const texto = el("div");
    texto.append(el("strong", TIPOS[tipo].resultado(t)), el("span", fechaCorta(t.fecha) + " · " + TIPOS[tipo].datos(t), "muted test-datos"));
    li.append(texto);
    return li;
  }

  // Tarjeta con los tests de UN atleta: lo que vale ahora y el historial.
  // La usan «Tus tests» (atleta.html) y la ficha del atleta (mis-atletas.html).
  // Devuelve sus tests (null si no se han podido cargar).
  async function tarjetaTests(caja, tipo, dni, sinTests) {
    const { tabla, campos, clave, resultado } = TIPOS[tipo];
    const { data, error } = await window.Cronos.db.from(tabla).select(campos).eq("dni_atleta", dni).order("fecha", { ascending: false });
    if (error) { caja.replaceChildren(el("p", "No se han podido cargar los tests: " + error.message, "aviso error")); return null; }
    caja.replaceChildren();
    if (!data.length) { caja.append(el("p", sinTests, "muted sin-margen")); return data; }
    for (const t of actuales(tipo, data)) {
      const p = el("p", null, "mi-valor");
      if (tipo === "rm") p.append(el("span", nombreEjercicio(t)));
      p.append(el("strong", resultado(t)), el("span", fechaCorta(t.fecha), "muted"));
      caja.append(p);
    }
    const det = el("details", null, "historial");
    const ul = el("ul", null, "lista-tests");
    for (const t of ordenar(data, clave)) ul.append(filaTest(tipo, t));
    det.append(el("summary", "Ver historial (" + data.length + ")"), ul);
    caja.append(det);
    return data;
  }

  // ---------- Tests programados (migración 018) ----------

  const CAMPOS_PROGRAMADO = "id_convocatoria, tipo, fecha, convocatorias_ejercicio(id_ejercicio, ejercicios(nombre_ejercicio))";
  const nombreProgramado = (c) => (c.tipo === "VAM" ? "Test VAM" : "Test 1RM · " + nombreEjercicio({ ejercicios: valor(c.convocatorias_ejercicio, "ejercicios") }));

  // Los tests a los que está convocado UN atleta, con el más próximo primero.
  //   pasados: true → también los que se han quedado sin apuntar (ficha del entrenador)
  async function programadosDe(caja, dni, { pasados = false, vacio }) {
    const { data, error } = await window.Cronos.db.from("atletas_convocatorias").select("convocatorias_test(" + CAMPOS_PROGRAMADO + ")").eq("dni_atleta", dni);
    if (error) return caja.replaceChildren(el("p", "No se han podido cargar los tests programados: " + error.message, "aviso error"));
    const hoy = hoyTexto();
    const suyos = data.map((x) => x.convocatorias_test).filter((c) => c && (pasados || c.fecha >= hoy)).sort((a, b) => a.fecha.localeCompare(b.fecha));
    if (!suyos.length) return caja.replaceChildren(el("p", vacio, "muted sin-margen"));
    const ul = el("ul", null, "lista");
    for (const c of suyos) {
      const li = el("li"), titulo = el("div", null, "fila-titulo");
      titulo.append(el("strong", nombreProgramado(c)));
      if (c.fecha <= hoy) titulo.append(el("span", c.fecha === hoy ? "Hoy" : "Pendiente de apuntar", "chip " + (c.fecha === hoy ? "chip-hoy" : "chip-aviso")));
      li.append(titulo, el("p", fechaLarga(c.fecha), "sin-margen"));
      if (!pasados) li.append(el("p", c.tipo === "VAM"
        ? "Test de Brue: niveles de 1 minuto que suben 0,5 km/h. Cuenta el último nivel completo y los segundos que aguantes del siguiente."
        : "Busca una carga que puedas mover 3 o 4 repeticiones. Tu 1RM se calcula con ella.", "muted sin-margen"));
      ul.append(li);
    }
    caja.replaceChildren(ul);
  }

  // Los dos tests de un atleta → sus valores para calcular objetivos (null si algo ha fallado)
  async function valoresDeTarjetas(tarjetas) {
    const [vam, rm] = await Promise.all(tarjetas);
    return vam && rm ? valoresDe(vam, rm) : null;
  }

  window.Cronos.tests = { calcularVam, calcular1rm, leerNumero, conComa, fechaCorta, ordenar, actuales, nombreEjercicio, filaTest, valoresDe, tiempo, objetivo, tarjetaTests, valoresDeTarjetas, programadosDe, nombreProgramado, CAMPOS_PROGRAMADO, TIPOS };
})();
