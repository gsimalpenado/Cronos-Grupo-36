// =====================================================================
// AVISOS (entrenador.html y atleta.html)
// Lo que hay pendiente, calculado cada vez que se entra. NO se guarda en la
// base de datos: sale de comparar lo que ya hay (semanas, tests programados,
// solicitudes, plazos…). Por eso un aviso desaparece solo al resolverlo.
//
// Uso: Cronos.avisos.deEntrenador({ dni, nSolicitudes })
//      Cronos.avisos.deAtleta({ dni, entrenador })
// La página tiene que tener: #seccion-avisos, #titulo-avisos y #lista-avisos.
// =====================================================================
(function () {
  const { db, $, el, hoyTexto, fechaLarga } = window.Cronos;
  const { nombreProgramado, CAMPOS_PROGRAMADO } = window.Cronos.tests;

  const CERCA = 7;      // días: con cuánta antelación se avisa al atleta
  const COMPETICION = "id_competicion, nombre_competicion, temporada, fecha_inicio, fecha_fin";
  const nombre = (c) => c.nombre_competicion + " " + c.temporada;
  const terminada = (c) => Boolean(c.fecha_fin || c.fecha_inicio) && (c.fecha_fin || c.fecha_inicio) < hoyTexto();
  const cuando = (fecha) => (fecha === hoyTexto() ? "hoy" : fecha === hoyTexto(1) ? "mañana" : "el " + fechaLarga(fecha));

  // ["Ana", "Leo", "Eva"] → "Ana, Leo y Eva" · con más de 3: "Ana, Leo y 4 más"
  function juntar(nombres) {
    const lista = nombres.length > 3 ? [...nombres.slice(0, 2), nombres.length - 2 + " más"] : nombres;
    return lista.length === 1 ? lista[0] : lista.slice(0, -1).join(", ") + " y " + lista[lista.length - 1];
  }

  // avisos: [{ texto, enlace }] · fallo: si alguna consulta no ha respondido
  function pintar(avisos, fallo) {
    $("titulo-avisos").textContent = avisos.length ? "Avisos (" + avisos.length + ")" : "Avisos";
    const caja = $("lista-avisos");
    caja.replaceChildren(...avisos.map(({ texto, enlace }) => {
      const li = el("li"), a = el("a", texto);
      a.href = enlace;
      li.append(a);
      return li;
    }));
    if (fallo) caja.append(el("li", "No se han podido comprobar todos los avisos. Recarga la página para volver a probar.", "sin-avisos"));
    else if (!avisos.length) caja.append(el("li", "No tienes nada pendiente.", "sin-avisos"));
    $("seccion-avisos").hidden = false;
  }

  // Lanza las consultas a la vez. Si una falla, las demás avisan igual
  async function pedir(consultas) {
    const r = await Promise.all(consultas);
    return { datos: r.map((x) => x.data || []), fallo: r.some((x) => x.error) };
  }

  let turno = 0;

  // ---------- Entrenador ----------
  async function deEntrenador({ dni, nSolicitudes }) {
    const mio = ++turno, hoy = hoyTexto();
    const { datos: [grupos, atletas, semanas, tests, solicitudes], fallo } = await pedir([
      db.from("grupos_entrenamiento").select("nombre_grupo").eq("dni_entrenador", dni).order("nombre_grupo"),
      db.from("atletas").select("dni_atleta, nombre_apellidos, nombre_grupo").order("nombre_apellidos"),
      db.from("semanas").select("nombre_grupo, fecha_inicio, fecha_fin, atletas_semanas(dni_atleta), sesiones(id_sesion)").lte("fecha_inicio", hoy).gte("fecha_fin", hoy),
      db.from("convocatorias_test").select(CAMPOS_PROGRAMADO).eq("dni_entrenador", dni).lte("fecha", hoy).order("fecha"),
      db.from("solicitudes_inscripcion").select("id_solicitud, competiciones(" + COMPETICION + ", dni_entrenador)").eq("estado", "pendiente"),
    ]);
    if (mio !== turno) return;
    const avisos = [];

    if (nSolicitudes) avisos.push({ enlace: "#seccion-solicitudes",
      texto: nSolicitudes === 1 ? "1 atleta te pide entrar en tus grupos." : nSolicitudes + " atletas te piden entrar en tus grupos." });

    // Solicitudes de plaza fuera de plazo, una línea por competición
    const porCompeticion = new Map();
    for (const { competiciones: c } of solicitudes) {
      if (!c || c.dni_entrenador !== dni || terminada(c)) continue;
      porCompeticion.set(c.id_competicion, { c, n: (porCompeticion.get(c.id_competicion) || { n: 0 }).n + 1 });
    }
    for (const { c, n } of porCompeticion.values()) avisos.push({ enlace: "competiciones.html#" + c.id_competicion,
      texto: (n === 1 ? "1 atleta pide" : n + " atletas piden") + " plaza en " + nombre(c) + "." });

    for (const t of tests.filter((x) => x.fecha <= hoy)) avisos.push({ enlace: "tests.html",
      texto: t.fecha === hoy ? nombreProgramado(t) + ": es hoy." : nombreProgramado(t) + " del " + fechaLarga(t.fecha) + ": falta apuntar los resultados." });

    // Cada grupo con atletas: ¿tiene semana, con sesiones, y la sigue todo el mundo?
    // Si no se han podido cargar las semanas, no se puede saber: mejor callar
    if (!fallo) for (const { nombre_grupo: g } of grupos) {
      const suyos = atletas.filter((a) => a.nombre_grupo === g), enlace = "planificar.html?grupo=" + encodeURIComponent(g);
      const ahora = semanas.filter((s) => s.nombre_grupo === g && s.fecha_inicio <= hoy && s.fecha_fin >= hoy);
      if (!suyos.length) continue;
      if (!ahora.length) { avisos.push({ enlace, texto: g + ": esta semana está sin planificar." }); continue; }
      if (ahora.every((s) => !s.sesiones.length)) avisos.push({ enlace, texto: g + ": esta semana todavía no tiene sesiones." });
      const sin = suyos.filter((a) => !ahora.some((s) => s.atletas_semanas.some((x) => x.dni_atleta === a.dni_atleta)));
      if (sin.length) avisos.push({ enlace, texto: g + ": " + juntar(sin.map((a) => a.nombre_apellidos)) + (sin.length === 1 ? " no tiene" : " no tienen") + " semana asignada." });
    }

    // Quien empieza ya tiene su tarjeta «Empieza por aquí»
    if (!grupos.length && !avisos.length && !fallo) { $("seccion-avisos").hidden = true; return; }
    pintar(avisos, fallo);
  }

  // ---------- Atleta ----------
  async function deAtleta({ dni, entrenador }) {
    const mio = ++turno, hoy = hoyTexto(), limite = hoyTexto(CERCA), cerca = (f) => Boolean(f) && f >= hoy && f <= limite;
    const { datos: [solicitudes, tests, participa, competiciones], fallo } = await pedir([
      db.from("solicitudes_inscripcion").select("id_competicion, estado, competiciones(" + COMPETICION + ")").eq("dni_atleta", dni).order("fecha_solicitud", { ascending: false }),
      db.from("atletas_convocatorias").select("convocatorias_test(" + CAMPOS_PROGRAMADO + ")").eq("dni_atleta", dni),
      db.from("atletas_competiciones").select("competiciones(" + COMPETICION + ")").eq("dni_atleta", dni),
      entrenador ? db.from("competiciones").select(COMPETICION + ", fecha_limite_inscripcion").eq("dni_entrenador", entrenador).order("fecha_limite_inscripcion") : { data: [] },
    ]);
    if (mio !== turno) return;
    const avisos = [], suyas = participa.map((x) => x.competiciones).filter(Boolean);

    // La respuesta a su última solicitud de cada competición, hasta que se celebra
    const vistas = new Set();
    for (const { id_competicion: id, estado, competiciones: c } of solicitudes) {
      if (vistas.has(id)) continue;
      vistas.add(id);
      if (!c || estado === "pendiente" || terminada(c)) continue;
      const dentro = suyas.some((x) => x.id_competicion === id);
      if (estado === "aceptada" && dentro) avisos.push({ enlace: "#mis-competiciones", texto: "Tu entrenador te ha inscrito en " + nombre(c) + ", como pediste." });
      if (estado === "rechazada" && !dentro) avisos.push({ enlace: "#mis-competiciones", texto: "Tu entrenador no ha podido aceptar tu solicitud para " + nombre(c) + "." });
    }
    for (const t of tests.map((x) => x.convocatorias_test).filter((x) => x && cerca(x.fecha)).sort((a, b) => a.fecha.localeCompare(b.fecha)))
      avisos.push({ enlace: "#mis-programados", texto: nombreProgramado(t) + ": " + cuando(t.fecha) + "." });
    for (const c of suyas.filter((x) => cerca(x.fecha_inicio)).sort((a, b) => a.fecha_inicio.localeCompare(b.fecha_inicio)))
      avisos.push({ enlace: "#mis-competiciones", texto: "Compites en " + nombre(c) + ": " + cuando(c.fecha_inicio) + "." });
    for (const c of competiciones.filter((x) => cerca(x.fecha_limite_inscripcion) && !terminada(x) && !suyas.some((y) => y.id_competicion === x.id_competicion)))
      avisos.push({ enlace: "#mis-competiciones", texto: "El plazo para inscribirte en " + nombre(c) + " termina " + cuando(c.fecha_limite_inscripcion) + "." });
    pintar(avisos, fallo);
  }

  window.Cronos.avisos = { deEntrenador, deAtleta, juntar };
})();
