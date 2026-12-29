// Supabase simulado para las pruebas. Guarda cada llamada en window.__llamadas.
(function () {
  const txt = (d) => d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
  const hoy = txt(new Date());
  const lunes = (() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return txt(d); })();
  const domingo = (() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 6); return txt(d); })();
  const CUENTAS = {
    "atleta@x.es":     { pass: "bienbien1", id: "u-atleta", perfil: { nombre_apellidos: "Lucía Atleta", estado: "activo", dni: "11111111H" }, roles: ["atleta"] },
    "entrena@x.es":    { pass: "bienbien1", id: "u-ent", perfil: { nombre_apellidos: "Marta Entrenadora", estado: "activo", dni: "22222222J" }, roles: ["entrenador"],
                         recibidas: [{ id_solicitud: 7, mensaje: "Entreno contigo los martes", creada_en: "2026-12-01T10:00:00Z", perfil: { nombre_apellidos: "Pablo Solicitante", fecha_nacimiento: "2008-05-05" } }] },
    "doble@x.es":      { pass: "bienbien1", id: "u-doble", perfil: { nombre_apellidos: "Doble Rol", estado: "activo", dni: "33333333P" }, roles: ["atleta", "entrenador"] },
    "pendiente@x.es":  { pass: "bienbien1", id: "u-pend", perfil: { nombre_apellidos: "Pendiente", estado: "activo", dni: "44444444A" }, roles: [], solicitud: { rol_solicitado: "atleta", estado: "pendiente" } },
    "menor@x.es":      { pass: "bienbien1", id: "u-menor", perfil: { nombre_apellidos: "Menor", estado: "pendiente_consentimiento", dni: "55555555K" }, roles: ["atleta"] },
    "sinconfirmar@x.es": { pass: "bienbien1", noConfirmado: true },
    "nuevo@x.es":      { pass: "bienbien1", id: "u-nuevo", perfil: { nombre_apellidos: "Iván Nuevo", estado: "activo", dni: "66666666Q" }, roles: ["entrenador"], vacio: true },
  };
  const CODIGOS = { ATL123: { rol: "atleta", nombre_grupo: "Medio fondo" }, ENT999: { rol: "entrenador", nombre_grupo: null } };
  const DATOS = {
    sesiones: [
      { id_sesion: "s1", nombre_sesion: "Series 6x400", fecha: hoy, hora: "23:58:00", tipo_sesion: "series", volumen_km: 6, nombre_grupo: "Medio fondo", fecha_inicio: lunes, tipo_planificacion: "Semana normal",
        tareas: [{ id_tarea: "t2", orden: 2, nombre_tarea: "400 m", tareas_ejercicios: [{ orden: 1, ejercicios: { id_ejercicio: "e-carrera", nombre_ejercicio: "carrera", indicaciones: "Zancada amplia.", video_demostracion: "youtu.be/xyz" } }], parte_sesion: "parte principal", repeticiones: 6, tareas_km: { km: 0.4 }, tareas_duracion: null, tareas_vam: { porcentaje_vam: 105 }, tareas_1rm: null, tareas_descansos: { duracion_descanso: "00:01:30" } },
                 // Llegan desordenadas a propósito: la página las pone en su orden
                 { id_tarea: "t1", orden: 1, nombre_tarea: "skipping + comba", tareas_ejercicios: [{ orden: 2, ejercicios: { id_ejercicio: "e-comba", nombre_ejercicio: "comba" } }, { orden: 1, ejercicios: { id_ejercicio: "e-skipping", nombre_ejercicio: "skipping", indicaciones: "Rodillas altas." } }], parte_sesion: "calentamiento", repeticiones: null, tareas_km: { km: 2 }, tareas_duracion: null, tareas_vam: { porcentaje_vam: 70 }, tareas_1rm: null, tareas_descansos: null }] },
    ],
    grupos_entrenamiento: [{ nombre_grupo: "Medio fondo", especialidad: "800-1500" }, { nombre_grupo: "Fondo", especialidad: null }],
    semanas: [{ fecha_inicio: lunes, tipo_planificacion: "Semana normal", nombre_grupo: "Medio fondo", volumen_km: 40, numero_semana: 2, fecha_fin: domingo },
              { fecha_inicio: "2026-01-05", tipo_planificacion: "Semana normal", nombre_grupo: "Medio fondo", volumen_km: 30, numero_semana: 1, fecha_fin: "2026-01-11" }],
    ejercicios: [{ id_ejercicio: "e-carrera", nombre_ejercicio: "carrera", categoria: "Carrera", indicaciones: null, video_demostracion: null, tareas_ejercicios: [{ tareas: { id_tarea: "t2", nombre_tarea: "400 m" } }, { tareas: { id_tarea: "t9", nombre_tarea: "carrera" } }], tests_1rm: [] },
                 { id_ejercicio: "e-sentadilla", nombre_ejercicio: "sentadilla", categoria: "Fuerza", indicaciones: "Espalda neutra.", video_demostracion: "https://youtu.be/abc", tareas_ejercicios: [{ tareas: { id_tarea: "t7", nombre_tarea: "sentadilla" } }, { tareas: { id_tarea: "t8", nombre_tarea: "comba + sentadilla…" } }, { tareas: { id_tarea: "t6", nombre_tarea: "Fuerza" } }], tests_1rm: [{ id_test_1rm: 1 }] },
                 { id_ejercicio: "e-skipping", nombre_ejercicio: "skipping", categoria: "Técnica de carrera", indicaciones: "Rodillas a la altura de la cadera.", video_demostracion: "javascript:alert(1)", tareas_ejercicios: [], tests_1rm: [] },
                 { id_ejercicio: "e-comba", nombre_ejercicio: "comba", categoria: "Sin categoría", indicaciones: null, video_demostracion: null, tareas_ejercicios: [], tests_1rm: [] }],
    atletas: [{ dni_atleta: "11111111H", nombre_apellidos: "Lucía Atleta", fecha_nacimiento: "2008-03-01", sexo: "femenino", categoria_deportiva: "sub18", nombre_grupo: "Medio fondo" },
              { dni_atleta: "77777777B", nombre_apellidos: "Hugo Corredor", fecha_nacimiento: null, sexo: "masculino", categoria_deportiva: null, nombre_grupo: "Medio fondo" }],
    tests_vam: [{ id_test_vam: 1, dni_atleta: "11111111H", fecha: "2026-09-10", velocidad_ultimo_nivel: 16.5, segundos_aguantados: 20, vam: 16.67 },
                { id_test_vam: 2, dni_atleta: "11111111H", fecha: "2026-11-10", velocidad_ultimo_nivel: 17, segundos_aguantados: 45, vam: 17.38 }],
    tests_1rm: [{ id_test_1rm: 1, dni_atleta: "11111111H", fecha: "2026-10-01", id_ejercicio: "e-sentadilla", carga_kg: 80, repeticiones: 4, valor_1rm: 90.56, ejercicios: { nombre_ejercicio: "sentadilla" } }],
  };
  Object.assign(DATOS, {
    atletas_competiciones: [
      { dni_atleta: "11111111H", dorsal: 12, bus_equipo: "si", alojamiento: "no", competiciones: { id_competicion: "c1", nombre_competicion: "Cross de Atapuerca", temporada: "2026", fecha_inicio: "2026-01-10", fecha_fin: "2026-01-11", lugar: "Burgos" } },
      { dni_atleta: "11111111H", dorsal: 45, bus_equipo: "si", alojamiento: "no ofertado", competiciones: { id_competicion: "c2", nombre_competicion: "Gallego de pista", temporada: "2099", fecha_inicio: "2099-02-07", fecha_fin: "2099-02-07", lugar: "Ourense" } },
    ],
    inscripciones_pruebas: [
      { dni_atleta: "11111111H", resultado: "14:32", puesto: 3, pruebas_competicion: { id_competicion: "c1", nombre_prueba_competicion: "4000 m sub18" } },
      { dni_atleta: "11111111H", resultado: null, puesto: null, pruebas_competicion: { id_competicion: "c2", nombre_prueba_competicion: "800 m" } },
    ],
  });
  // Competiciones del entrenador, con todo lo que cuelga de ellas (competiciones.html)
  const dia = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return txt(d); };
  const prueba = (id, nombre, disciplina, categoria, hora_prueba, inscripciones = []) => ({ id_prueba_competicion: id, nombre_prueba_competicion: nombre, fase: "unica", hora_prueba,
    pruebas: { id_prueba: "cat-" + id, disciplina, categoria, tipo: "AL" }, inscripciones_pruebas: inscripciones });
  DATOS.competiciones = [
    { id_competicion: "c1", nombre_competicion: "Cross de Atapuerca", temporada: "2026", fecha_inicio: "2026-01-10", fecha_fin: "2026-01-11", lugar: "Burgos", tipo: "XC", fecha_limite_inscripcion: "2026-01-02",
      oferta_bus: true, oferta_alojamiento: false, atletas_competiciones: [{ dni_atleta: "11111111H", dorsal: 12, bus_equipo: "si", alojamiento: "no ofertado" }, { dni_atleta: "77777777B", dorsal: null, bus_equipo: "no", alojamiento: "no ofertado" }],
      pruebas_competicion: [prueba("p1", "4000 m Sub-18 F", "4000 m", "Sub-18 F", "11:30:00", [{ dni_atleta: "11111111H", resultado: "14:32", puesto: 3 }, { dni_atleta: "77777777B", resultado: null, puesto: null }]),
                            prueba("p2", "8000 m Sénior F", "8000 m", "Sénior F", null, [{ dni_atleta: "11111111H", resultado: "31:05", puesto: 9 }])],
      clasificaciones_equipos: [{ id_clasificacion: "q1", nombre_clasificacion: "Gallego <b>por equipos</b>", categoria: "Sub-18 F", puesto: 1, puntuaciones_equipo: [{ dni_atleta: "11111111H", id_prueba_competicion: "p1" }] }] },
    { id_competicion: "c3", nombre_competicion: "Trofeo de Vigo", temporada: "2099", fecha_inicio: dia(5), fecha_fin: dia(5), lugar: "Vigo", tipo: "AL", fecha_limite_inscripcion: dia(-1),
      oferta_bus: true, oferta_alojamiento: false, atletas_competiciones: [],
      pruebas_competicion: [prueba("p4", "1500 m Sub-18 F", "1500 m", "Sub-18 F", "18:10:00"), prueba("p3", "800 m Sénior M", "800 m", "Sénior M", "17:20:00")], clasificaciones_equipos: [] },
  ];
  if (window.__plazoAbierto) DATOS.competiciones[1].fecha_limite_inscripcion = hoy;      // el último día todavía se puede
  // Con window.__conSolicitud, Hugo ha pedido plaza fuera de plazo
  if (window.__conSolicitud) DATOS.competiciones[1].solicitudes_inscripcion = [{ id_solicitud: "sol-1", dni_atleta: "77777777B", fecha_solicitud: new Date().toISOString(), bus_equipo: "si", alojamiento: "no ofertado",
    mensaje: "Se me pasó <b>el plazo</b>", estado: "pendiente", solicitudes_inscripcion_pruebas: [{ id_prueba_competicion: "p3" }] }];
  DATOS.solicitudes_inscripcion = window.__rechazada ? [{ id_solicitud: "sol-0", dni_atleta: "11111111H", id_competicion: "c3", estado: "rechazada" }] : [];
  DATOS.pruebas = DATOS.competiciones.flatMap((c) => c.pruebas_competicion.map((p) => ({ ...p.pruebas, nombre_prueba: [p.pruebas.disciplina, "AL", p.pruebas.categoria].join(" ") })));
  DATOS.puntuaciones_equipo = [{ dni_atleta: "11111111H", clasificaciones_equipos: { id_competicion: "c1", nombre_clasificacion: "Gallego <b>por equipos</b>", puesto: 1 } }];
  const comp = (id) => DATOS.competiciones.find((c) => c.id_competicion === id);
  const quitarDe = (c, campo, sobra) => { const fuera = c[campo].filter(sobra); c[campo] = c[campo].filter((x) => !fuera.includes(x)); return fuera; };
  let serie = 0;
  // Guardar y borrar en las tablas de competiciones. Devuelve undefined si no es cosa suya.
  function escribirCompeticion(tabla, modo, filas, filtros) {
    const TABLAS = ["competiciones", "pruebas", "pruebas_competicion", "atletas_competiciones", "clasificaciones_equipos", "inscripciones_pruebas", "solicitudes_inscripcion"];
    if (modo === "select" || !TABLAS.includes(tabla)) return undefined;
    if (window.__falloCompeticion) return { data: null, error: window.__falloCompeticion };
    const todas = DATOS.competiciones, id = tabla === "competiciones" ? filtros.id_competicion : null;
    if (tabla === "competiciones" && modo === "insert") todas.push({ id_competicion: "c-nueva", atletas_competiciones: [], pruebas_competicion: [], clasificaciones_equipos: [], ...filas });
    if (tabla === "competiciones" && modo === "insert") return { data: [{ id_competicion: "c-nueva" }], error: null };
    if (tabla === "competiciones" && modo === "update") { Object.assign(comp(id), filas); return { data: [{ id_competicion: id }], error: null }; }
    if (tabla === "competiciones") { DATOS.competiciones = todas.filter((c) => c.id_competicion !== id); return { data: [{ id_competicion: id }], error: null }; }
    if (tabla === "pruebas") { const nueva = { id_prueba: "cat-nueva" + ++serie, ...filas }; DATOS.pruebas.push(nueva); return { data: [nueva], error: null }; }
    if (tabla === "pruebas_competicion" && modo !== "delete") {
      const cat = { pruebas: DATOS.pruebas.find((p) => p.id_prueba === filas.id_prueba) };
      if (modo === "insert") comp(filas.id_competicion).pruebas_competicion.push({ id_prueba_competicion: "p-nueva" + ++serie, inscripciones_pruebas: [], ...filas, ...cat });
      else for (const c of todas) for (const p of c.pruebas_competicion) if (p.id_prueba_competicion === filtros.id_prueba_competicion) Object.assign(p, filas, cat);
      return { data: [{}], error: null };
    }
    if (tabla === "solicitudes_inscripcion") {
      const una = todas.flatMap((c) => c.solicitudes_inscripcion || []).filter((s) => s.id_solicitud === filtros.id_solicitud && s.estado === filtros.estado);
      una.forEach((s) => Object.assign(s, filas));
      return { data: una, error: null };
    }
    if (tabla === "inscripciones_pruebas") return { data: null, error: null };   // la página ya pone al día lo que enseña
    if (tabla === "atletas_competiciones") return { data: quitarDe(comp(filtros.id_competicion), tabla, (x) => x.dni_atleta === filtros.dni_atleta), error: null };
    const [clave, valorClave] = Object.entries(filtros)[0];
    return { data: todas.flatMap((c) => quitarDe(c, tabla, (x) => x[clave] === valorClave)), error: null };
  }
  DATOS.atletas_semanas = [["11111111H", lunes], ["77777777B", lunes], ["33333333P", lunes], ["11111111H", "2026-01-05"]]
    .map(([dni_atleta, fecha_inicio]) => ({ dni_atleta, fecha_inicio, tipo_planificacion: "Semana normal", nombre_grupo: "Medio fondo" }));
  // Con window.__conCircuito, la sesión lleva un circuito: bloques 1 y 2 iguales y el 3 distinto (desordenado a propósito)
  if (window.__conCircuito) DATOS.sesiones[0].sesiones_circuitos = [{ circuitos: { id_circuito: "c-1", nombre_circuito: "Fuerza <b>general</b>", numero_bloques: 3, descanso_entre_bloques: "00:02:00",
    circuitos_tareas: [{ id_tarea: "t1", bloque: 1, orden: 2 }, { id_tarea: "t2", bloque: 3, orden: 1 }, { id_tarea: "t2", bloque: 1, orden: 1 }, { id_tarea: "t2", bloque: 2, orden: 1 }, { id_tarea: "t1", bloque: 2, orden: 2 }] } }];
  // Tests programados: uno de VAM dentro de 3 días y uno de 1RM que se ha quedado sin apuntar
  DATOS.convocatorias_test = [
    { id_convocatoria: "k-rm", dni_entrenador: "22222222J", tipo: "1RM", fecha: dia(-1), convocatorias_ejercicio: { id_ejercicio: "e-sentadilla", ejercicios: { nombre_ejercicio: "sentadilla" } }, atletas_convocatorias: [{ dni_atleta: "11111111H" }] },
    { id_convocatoria: "k-vam", dni_entrenador: "22222222J", tipo: "VAM", fecha: dia(3), convocatorias_ejercicio: null, atletas_convocatorias: [{ dni_atleta: "11111111H" }, { dni_atleta: "77777777B" }] },
  ];
  const GRUPO_DE = (dni) => (DATOS.atletas.find((a) => a.dni_atleta === dni) || {}).nombre_grupo;
  window.__llamadas = [];
  const anotar = (q, a) => window.__llamadas.push({ q, a: JSON.parse(JSON.stringify(a ?? null)) });
  const guardada = () => JSON.parse(localStorage.getItem("stub-sesion") || "null");
  let oyentes = [];

  function consulta(tabla) {
    const filtros = {}; let modo = "select", filas = null, unico = false;
    const sesion = guardada(); const c = sesion && Object.values(CUENTAS).find((x) => x.id === sesion.user.id);
    const resolver = () => {
      const escrito = escribirCompeticion(tabla, modo, filas, filtros);
      if (escrito) return escrito;
      if (tabla === "competiciones" && window.__falloCompeticiones) return { data: null, error: window.__falloCompeticiones };
      if (tabla === "competiciones" && !(c && c.vacio)) return { data: JSON.parse(JSON.stringify(DATOS.competiciones)), error: null };
      if (tabla === "ejercicios" && modo !== "select") {
        if (window.__falloEjercicios) return { data: null, error: window.__falloEjercicios };
        const uno = DATOS.ejercicios.filter((e) => e.id_ejercicio === filtros.id_ejercicio);
        if (modo === "insert") {
          const nuevo = { categoria: "Sin categoría", indicaciones: null, video_demostracion: null, ...filas, id_ejercicio: "e-nuevo", tareas_ejercicios: [], tests_1rm: [] };
          DATOS.ejercicios = [...DATOS.ejercicios, nuevo];
          return { data: unico ? nuevo : [nuevo], error: null };
        }
        if (modo === "update") uno.forEach((e) => Object.assign(e, filas));
        if (modo === "delete") DATOS.ejercicios = DATOS.ejercicios.filter((e) => !uno.includes(e));
        return { data: uno, error: null };
      }
      if (tabla === "ejercicios" && !(c && c.vacio)) return { data: DATOS.ejercicios.map((e) => ({ ...e })), error: null };
      if (modo === "insert" && tabla === "semanas" && window.__semanaRepetida) return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } };
      if (tabla === "convocatorias_test" && !(c && c.vacio)) {
        if (modo === "delete") {
          const una = DATOS[tabla].filter((x) => x.id_convocatoria === filtros.id_convocatoria);
          DATOS[tabla] = DATOS[tabla].filter((x) => !una.includes(x));
          return { data: una, error: null };
        }
        return { data: [...DATOS[tabla]].sort((a, b) => a.fecha.localeCompare(b.fecha)), error: null };
      }
      if (tabla === "atletas_convocatorias") return { data: DATOS.convocatorias_test.filter((x) => x.atletas_convocatorias.some((a) => a.dni_atleta === filtros.dni_atleta)).map((x) => ({ convocatorias_test: x })), error: null };
      if (tabla === "tests_vam" || tabla === "tests_1rm") {
        const clave = tabla === "tests_vam" ? "id_test_vam" : "id_test_1rm";
        if (window.__falloTests) return { data: null, error: { code: "42501", message: "new row violates row-level security policy" } };
        const elegidos = DATOS[tabla].filter((t) => Object.entries(filtros).every(([k, v]) => (k === "atletas.nombre_grupo" ? GRUPO_DE(t.dni_atleta) : t[k]) === v));
        if (modo === "delete") DATOS[tabla] = DATOS[tabla].filter((t) => !elegidos.includes(t));
        return { data: elegidos, error: null };
      }
      if (tabla === "atletas_semanas" && modo === "select") {
        return { data: DATOS[tabla].filter((x) => Object.entries(filtros).every(([k, v]) => x[k] === v)), error: window.__falloSiguen || null };
      }
      if (tabla === "semanas" && modo === "delete") {
        const una = DATOS.semanas.filter((x) => Object.entries(filtros).every(([k, v]) => x[k] === v) && !window.__sesionAjena);
        const suya = (x) => una.some((s) => s.fecha_inicio === x.fecha_inicio && s.tipo_planificacion === x.tipo_planificacion && s.nombre_grupo === x.nombre_grupo);
        for (const t of ["semanas", "sesiones", "atletas_semanas"]) DATOS[t] = DATOS[t].filter((x) => !suya(x));
        return { data: una, error: null };
      }
      if (tabla === "sesiones" && modo === "delete") {
        const una = DATOS.sesiones.filter((x) => x.id_sesion === filtros.id_sesion && !window.__sesionAjena);
        DATOS.sesiones = DATOS.sesiones.filter((x) => !una.includes(x));
        return { data: una, error: null };
      }
      if (modo === "insert") return { data: { codigo: "NUEVO12345", caduca_en: new Date(Date.now() + 30*864e5).toISOString() }, error: null };
      if (tabla === "perfiles") return { data: c ? c.perfil : null, error: null };
      if (tabla === "roles_usuario") return { data: (c ? c.roles : []).map((rol) => ({ rol })), error: null };
      if (tabla === "solicitudes_alta") {
        if (filtros.id_usuario) return { data: c && c.solicitud ? [c.solicitud] : [], error: null };   // la mía
        return { data: window.__resueltas ? [] : (c && c.recibidas) || [], error: null };              // las que me llegan
      }
      if (c && c.vacio) return { data: [], error: null };      // entrenador recién registrado
      if (tabla === "atletas" && modo === "update") {          // editar la ficha
        if (window.__falloFicha) return { data: null, error: window.__falloFicha };
        const suyo = DATOS.atletas.filter((x) => x.dni_atleta === filtros.dni_atleta && !window.__atletaAjeno);
        DATOS.atletas = DATOS.atletas.map((x) => (suyo.includes(x) ? { ...x, ...filas } : x));
        return { data: suyo, error: null };
      }
      if (tabla === "semanas" && modo === "select" && !filtros.nombre_grupo) {      // los avisos piden cada semana con sus atletas y sus sesiones
        if (window.__falloAvisos) return { data: null, error: { message: "sin conexión" } };
        const de = (s, t) => DATOS[t].filter((x) => x.fecha_inicio === s.fecha_inicio && x.tipo_planificacion === s.tipo_planificacion && x.nombre_grupo === s.nombre_grupo);
        return { data: DATOS.semanas.map((s) => ({ ...s, atletas_semanas: de(s, "atletas_semanas"), sesiones: de(s, "sesiones") })), error: null };
      }
      if (tabla === "solicitudes_inscripcion" && modo === "select") {
        const todas = filtros.dni_atleta ? DATOS[tabla].filter((x) => x.dni_atleta === filtros.dni_atleta)
          : DATOS.competiciones.flatMap((k) => (k.solicitudes_inscripcion || []).filter((s) => s.estado === filtros.estado).map((s) => ({ ...s, id_competicion: k.id_competicion })));
        return { data: todas.map((s) => ({ ...s, competiciones: { ...comp(s.id_competicion), dni_entrenador: "22222222J" } })), error: window.__falloCompeticiones || null };
      }
      if (["sesiones", "semanas"].includes(tabla) && filtros.nombre_grupo) return { data: DATOS[tabla].filter((x) => x.nombre_grupo === filtros.nombre_grupo), error: null };
      if (["atletas_competiciones", "inscripciones_pruebas", "puntuaciones_equipo", "solicitudes_inscripcion"].includes(tabla)) return { data: DATOS[tabla].filter((x) => x.dni_atleta === filtros.dni_atleta), error: window.__falloCompeticiones || null };
      if (tabla === "atletas" && filtros.dni_atleta) {
        const a = DATOS.atletas.find((x) => x.dni_atleta === filtros.dni_atleta);
        return { data: a ? { ...a, grupos_entrenamiento: { dni_entrenador: "22222222J", entrenadores: { nombre_apellidos: "Marta Entrenadora" } } } : null, error: null };
      }
      return { data: DATOS[tabla] || [], error: null };
    };
    const q = {
      select() { return q; }, eq(k, v) { filtros[k] = v; return q; }, in() { return q; }, order() { return q; }, limit() { return q; },
      gte() { return q; }, lte() { return q; },
      insert(f) { modo = "insert"; filas = f; anotar("insert:" + tabla, f); return q; },
      upsert(f) { modo = "upsert"; filas = f; anotar("upsert:" + tabla, f); return q; },
      update(f) { modo = "update"; filas = f; anotar("update:" + tabla, f); return q; },
      delete() { modo = "delete"; anotar("delete:" + tabla); return q; },
      maybeSingle() { return Promise.resolve(resolver()); }, single() { unico = true; return Promise.resolve(resolver()); },
      then(ok, ko) { return Promise.resolve(resolver()).then(ok, ko); },
    };
    return q;
  }

  window.supabase = { createClient: () => ({
    from: consulta,
    rpc: async (f, args) => {
      anotar("rpc:" + f, args);
      if (f === "existe_entrenador") return { data: (args.p_email || "").toLowerCase() === "entrena@x.es", error: null };
      if (f === "aprobar_solicitud" || f === "rechazar_solicitud") { window.__resueltas = true; return { data: null, error: null }; }
      if (f === "guardar_semana") {      // la base de datos de verdad se prueba en supabase/pruebas/013_pruebas.sql
        if (window.__falloSemana) return { data: null, error: window.__falloSemana };
        const { p_semana: s, p_atletas, p_anterior: a, p_copiar: c } = args;
        const es = (x, k) => x.nombre_grupo === s.nombre_grupo && x.fecha_inicio === k.fecha_inicio && x.tipo_planificacion === k.tipo_planificacion;
        const clave = { fecha_inicio: s.fecha_inicio, tipo_planificacion: s.tipo_planificacion };
        if (a) for (const t of ["semanas", "sesiones", "atletas_semanas"]) DATOS[t] = DATOS[t].map((x) => (es(x, a) ? { ...x, ...(t === "semanas" ? s : clave) } : x));
        else DATOS.semanas = [...DATOS.semanas, { ...s }];
        DATOS.atletas_semanas = [...DATOS.atletas_semanas.filter((x) => !es(x, s) && !(x.fecha_inicio === s.fecha_inicio && p_atletas.includes(x.dni_atleta))),
          ...p_atletas.map((dni_atleta) => ({ dni_atleta, nombre_grupo: s.nombre_grupo, ...clave }))];
        if (c) DATOS.sesiones = [...DATOS.sesiones, ...DATOS.sesiones.filter((x) => es(x, c)).map((x, i) => ({ ...x, ...clave, id_sesion: "copia" + i, fecha: s.fecha_inicio }))];
        return { data: null, error: null };
      }
      if (f === "guardar_inscripcion" || f === "guardar_clasificacion") {   // las de verdad se prueban en supabase/pruebas/015_pruebas.sql
        if (window.__falloCompeticion) return { data: null, error: window.__falloCompeticion };
        if (f === "guardar_clasificacion") {
          const { id_competicion, ...datos } = args.p_clasificacion, lista = comp(id_competicion).clasificaciones_equipos;
          let q = lista.find((x) => x.id_clasificacion === args.p_id_clasificacion);
          if (!q) lista.push(q = { id_clasificacion: "q-nueva" });
          Object.assign(q, datos, { puntuaciones_equipo: args.p_atletas });
          return { data: q.id_clasificacion, error: null };
        }
        const c = comp(args.p_id_competicion), dni_atleta = args.p_dni_atleta;
        c.atletas_competiciones = [...c.atletas_competiciones.filter((x) => x.dni_atleta !== dni_atleta), { dni_atleta, ...args.p_datos }];
        for (const s of c.solicitudes_inscripcion || []) if (s.dni_atleta === dni_atleta && s.estado === "pendiente") s.estado = "aceptada";
        for (const p of c.pruebas_competicion) {
          const va = args.p_pruebas.includes(p.id_prueba_competicion), esta = p.inscripciones_pruebas.some((i) => i.dni_atleta === dni_atleta);
          if (va && !esta) p.inscripciones_pruebas.push({ dni_atleta, resultado: null, puesto: null });
          if (!va) p.inscripciones_pruebas = p.inscripciones_pruebas.filter((i) => i.dni_atleta !== dni_atleta);
        }
        return { data: null, error: null };
      }
      if (f === "solicitar_inscripcion") {      // las de verdad se prueban en supabase/pruebas/017_pruebas.sql
        if (window.__falloInscribirme) return { data: null, error: window.__falloInscribirme };
        DATOS.solicitudes_inscripcion.unshift({ id_solicitud: "sol-mia", dni_atleta: "11111111H", id_competicion: args.p_id_competicion, estado: "pendiente" });
        return { data: "sol-mia", error: null };
      }
      if (f === "anular_mi_solicitud") { DATOS.solicitudes_inscripcion = DATOS.solicitudes_inscripcion.filter((s) => s.id_solicitud !== args.p_id_solicitud); return { data: null, error: null }; }
      if (f === "inscribirme" || f === "anular_mi_inscripcion") {      // la de verdad se prueba en supabase/pruebas/016_pruebas.sql
        if (window.__falloInscribirme) return { data: null, error: window.__falloInscribirme };
        const c = comp(args.p_id_competicion), yo = "11111111H", suya = (x) => (x.competiciones || x.pruebas_competicion).id_competicion !== c.id_competicion;
        const antes = DATOS.atletas_competiciones.find((x) => !suya(x));
        for (const t of ["atletas_competiciones", "inscripciones_pruebas"]) DATOS[t] = DATOS[t].filter(suya);
        if (f === "inscribirme") {
          DATOS.atletas_competiciones.push({ dni_atleta: yo, dorsal: antes ? antes.dorsal : null, bus_equipo: !c.oferta_bus ? "no ofertado" : args.p_bus ? "si" : "no",
            alojamiento: !c.oferta_alojamiento ? "no ofertado" : args.p_alojamiento ? "si" : "no", competiciones: c });
          for (const id of args.p_pruebas) DATOS.inscripciones_pruebas.push({ dni_atleta: yo, id_prueba_competicion: id, resultado: null, puesto: null,
            pruebas_competicion: { id_competicion: c.id_competicion, ...c.pruebas_competicion.find((p) => p.id_prueba_competicion === id) } });
        }
        return { data: null, error: null };
      }
      if (f === "guardar_tests") {      // las de verdad se prueban en supabase/pruebas/018_pruebas.sql
        if (window.__falloTests) return { data: null, error: { code: "42501", message: "new row violates row-level security policy" } };
        const tabla = args.p_tipo === "VAM" ? "tests_vam" : "tests_1rm", clave = tabla === "tests_vam" ? "id_test_vam" : "id_test_1rm";
        for (const t of args.p_tests) DATOS[tabla].push({ ...t, [clave]: 100 + DATOS[tabla].length,      // la base de datos calcula la VAM y el 1RM
          vam: Math.round((t.velocidad_ultimo_nivel + t.segundos_aguantados / 120) * 100) / 100,
          valor_1rm: Math.round((0.033 * t.repeticiones * t.carga_kg + t.carga_kg) * 100) / 100,
          ejercicios: { nombre_ejercicio: (DATOS.ejercicios.find((e) => e.id_ejercicio === t.id_ejercicio) || { nombre_ejercicio: "nuevo" }).nombre_ejercicio } });
        const hechos = args.p_tests.map((t) => t.dni_atleta);
        for (const k of DATOS.convocatorias_test) if (k.id_convocatoria === args.p_id_convocatoria) k.atletas_convocatorias = k.atletas_convocatorias.filter((x) => !hechos.includes(x.dni_atleta));
        DATOS.convocatorias_test = DATOS.convocatorias_test.filter((k) => k.atletas_convocatorias.length);
        return { data: null, error: null };
      }
      if (f === "guardar_convocatoria") {
        if (window.__falloConvocatoria) return { data: null, error: window.__falloConvocatoria };
        let k = DATOS.convocatorias_test.find((x) => x.id_convocatoria === args.p_id_convocatoria);
        if (!k) DATOS.convocatorias_test.push(k = { id_convocatoria: "k-nueva", tipo: args.p_tipo, convocatorias_ejercicio: args.p_id_ejercicio ? { id_ejercicio: args.p_id_ejercicio, ejercicios: DATOS.ejercicios.find((e) => e.id_ejercicio === args.p_id_ejercicio) } : null });
        Object.assign(k, { fecha: args.p_fecha, atletas_convocatorias: args.p_atletas.map((dni_atleta) => ({ dni_atleta })) });
        return { data: k.id_convocatoria, error: null };
      }
      if (f === "crear_sesion") return { data: "s-nueva", error: null };
      if (f === "editar_sesion") {
        if (window.__falloEditar) return { data: null, error: window.__falloEditar };
        DATOS.sesiones = DATOS.sesiones.map((x) => (x.id_sesion === args.p_id_sesion ? { ...x, ...args.p_sesion } : x));
        return { data: null, error: null };
      }
      return { data: CODIGOS[(args.p_codigo || "").toUpperCase()] || null, error: null };
    },
    auth: {
      getSession: async () => ({ data: { session: guardada() } }),
      onAuthStateChange: (f) => { oyentes.push(f); setTimeout(() => f("INITIAL_SESSION", guardada()), 0); return { data: { subscription: { unsubscribe() {} } } }; },
      signInWithPassword: async ({ email, password }) => {
        anotar("signInWithPassword", { email });
        const c = CUENTAS[email];
        if (c && c.noConfirmado) return { data: {}, error: { message: "Email not confirmed" } };
        if (!c || c.pass !== password) return { data: {}, error: { message: "Invalid login credentials" } };
        const s = { user: { id: c.id, email } }; localStorage.setItem("stub-sesion", JSON.stringify(s));
        return { data: { session: s }, error: null };
      },
      signUp: async (a) => { anotar("signUp", a); if (window.__registroCerrado) return { data: {}, error: { message: "Signups not allowed for this instance" } }; return { data: { user: { id: "nuevo" } }, error: null }; },
      signInWithOtp: async (a) => { anotar("signInWithOtp", a); return { error: null }; },
      resetPasswordForEmail: async (email, o) => { anotar("resetPasswordForEmail", { email, o }); return { error: null }; },
      updateUser: async (a) => { anotar("updateUser", { password: a.password ? "***" : null }); return { error: null }; },
      signOut: async () => { localStorage.removeItem("stub-sesion"); },
    },
  }) };
})();
