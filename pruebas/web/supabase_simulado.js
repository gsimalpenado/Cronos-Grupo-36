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
  DATOS.atletas_semanas = [["11111111H", lunes], ["77777777B", lunes], ["33333333P", lunes], ["11111111H", "2026-01-05"]]
    .map(([dni_atleta, fecha_inicio]) => ({ dni_atleta, fecha_inicio, tipo_planificacion: "Semana normal", nombre_grupo: "Medio fondo" }));
  // Con window.__conCircuito, la sesión lleva un circuito: bloques 1 y 2 iguales y el 3 distinto (desordenado a propósito)
  if (window.__conCircuito) DATOS.sesiones[0].sesiones_circuitos = [{ circuitos: { id_circuito: "c-1", nombre_circuito: "Fuerza <b>general</b>", numero_bloques: 3, descanso_entre_bloques: "00:02:00",
    circuitos_tareas: [{ id_tarea: "t1", bloque: 1, orden: 2 }, { id_tarea: "t2", bloque: 3, orden: 1 }, { id_tarea: "t2", bloque: 1, orden: 1 }, { id_tarea: "t2", bloque: 2, orden: 1 }, { id_tarea: "t1", bloque: 2, orden: 2 }] } }];
  const GRUPO_DE = (dni) => (DATOS.atletas.find((a) => a.dni_atleta === dni) || {}).nombre_grupo;
  window.__llamadas = [];
  const anotar = (q, a) => window.__llamadas.push({ q, a: JSON.parse(JSON.stringify(a ?? null)) });
  const guardada = () => JSON.parse(localStorage.getItem("stub-sesion") || "null");
  let oyentes = [];

  function consulta(tabla) {
    const filtros = {}; let modo = "select", filas = null, unico = false;
    const sesion = guardada(); const c = sesion && Object.values(CUENTAS).find((x) => x.id === sesion.user.id);
    const resolver = () => {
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
      if (tabla === "tests_vam" || tabla === "tests_1rm") {
        const clave = tabla === "tests_vam" ? "id_test_vam" : "id_test_1rm";
        if (window.__falloTests) return { data: null, error: { code: "42501", message: "new row violates row-level security policy" } };
        if (modo === "insert") {      // la base de datos calcula la VAM y el 1RM
          for (const f of filas) DATOS[tabla].push({ ...f, [clave]: 100 + DATOS[tabla].length,
            vam: Math.round((f.velocidad_ultimo_nivel + f.segundos_aguantados / 120) * 100) / 100,
            valor_1rm: Math.round((0.033 * f.repeticiones * f.carga_kg + f.carga_kg) * 100) / 100,
            ejercicios: { nombre_ejercicio: (DATOS.ejercicios.find((e) => e.id_ejercicio === f.id_ejercicio) || { nombre_ejercicio: "nuevo" }).nombre_ejercicio } });
          return { data: null, error: null };
        }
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
      if (["sesiones", "semanas"].includes(tabla) && filtros.nombre_grupo) return { data: DATOS[tabla].filter((x) => x.nombre_grupo === filtros.nombre_grupo), error: null };
      if (["atletas_competiciones", "inscripciones_pruebas"].includes(tabla)) return { data: DATOS[tabla].filter((x) => x.dni_atleta === filtros.dni_atleta), error: window.__falloCompeticiones || null };
      if (tabla === "atletas" && filtros.dni_atleta) {
        const a = DATOS.atletas.find((x) => x.dni_atleta === filtros.dni_atleta);
        return { data: a ? { ...a, grupos_entrenamiento: { entrenadores: { nombre_apellidos: "Marta Entrenadora" } } } : null, error: null };
      }
      return { data: DATOS[tabla] || [], error: null };
    };
    const q = {
      select() { return q; }, eq(k, v) { filtros[k] = v; return q; }, in() { return q; }, order() { return q; }, limit() { return q; },
      gte() { return q; }, lte() { return q; },
      insert(f) { modo = "insert"; filas = f; anotar("insert:" + tabla, f); return q; },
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
