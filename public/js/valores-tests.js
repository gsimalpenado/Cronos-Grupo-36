// =====================================================================
// VALORES DE LOS TESTS (común a tests.html y atleta.html)
// Cálculos del test VAM (Brue) y del 1RM (Epley) y cómo se escriben.
//
// La base de datos calcula y guarda ella sola la VAM y el 1RM (columnas
// "generated" de tests_vam y tests_1rm). Aquí se repite la MISMA fórmula
// solo para enseñar el resultado mientras el entrenador escribe.
// =====================================================================
(function () {
  const { el } = window.Cronos;
  const { aFecha, valor } = window.Cronos.cal;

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

  // Un test del historial: <li> con el resultado, la fecha y los datos con los que se calculó
  function filaTest(tipo, t) {
    const li = el("li", null, "fila-test");
    const texto = el("div");
    texto.append(el("strong", TIPOS[tipo].resultado(t)), el("span", fechaCorta(t.fecha) + " · " + TIPOS[tipo].datos(t), "muted test-datos"));
    li.append(texto);
    return li;
  }

  window.Cronos.tests = { calcularVam, calcular1rm, leerNumero, conComa, fechaCorta, ordenar, actuales, nombreEjercicio, filaTest, TIPOS };
})();
