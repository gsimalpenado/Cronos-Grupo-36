// =====================================================================
// COMÚN: lo que usan todas las páginas
//   * crea la conexión con Supabase (Cronos.db)
//   * pone el nombre y el logo de la app
//   * averigua quién ha entrado y qué roles tiene (Cronos.cargarCuenta)
//   * decide a qué panel va cada uno (Cronos.panelDe)
// Se carga después de config.js y de supabase-js.
// =====================================================================
(function () {
  const C = window.CRONOS;
  const $ = (id) => document.getElementById(id);

  // ---------- Nombre y logo de la app (de config.js) ----------
  function ponerMarca() {
    document.querySelectorAll("[data-marca]").forEach((el) => {
      el.replaceChildren();
      if (C.logo) {
        const img = document.createElement("img");
        img.src = C.logo;
        img.alt = C.nombreApp;
        el.append(img);
      } else {
        const texto = document.createElement("span");
        texto.className = "marca-texto";
        texto.textContent = C.nombreCorto;
        el.append(texto);
      }
    });
    document.querySelectorAll("[data-nombre-app]").forEach((el) => (el.textContent = C.nombreApp));
    document.querySelectorAll("[data-contacto]").forEach((el) => {
      el.textContent = C.contacto;
      if (el.tagName === "A") el.href = "mailto:" + C.contacto;
    });
  }
  ponerMarca();

  // ---------- Aviso general (arriba de la página) ----------
  function avisoGeneral(texto, tipo = "error") {
    const el = $("aviso-general");
    if (!el) return alert(texto);
    el.className = "aviso " + tipo;
    el.textContent = texto;
    el.hidden = !texto;
    if (texto) el.scrollIntoView({ block: "nearest" });
  }

  // Si la librería de Supabase no se ha podido descargar, lo decimos y paramos
  if (!window.supabase) {
    avisoGeneral("No se ha podido conectar con el servidor. Revisa tu conexión a internet o desactiva el bloqueador de anuncios y recarga la página.");
    throw new Error("supabase-js no se ha cargado");
  }

  // La sesión se recuerda por defecto (persistSession): al volver a abrir
  // la web, sigues dentro hasta que pulses "Salir".
  const db = supabase.createClient(C.supabaseUrl, C.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });

  // Dirección base para los enlaces de los correos: la de la web si está
  // publicada; si la abres como archivo, la de config.js.
  function urlBase() {
    return location.protocol.startsWith("http")
      ? location.origin + location.pathname.replace(/[^/]*$/, "")
      : C.urlWeb.replace(/\/?$/, "/");
  }

  // ---------- ¿Quién ha entrado y qué puede hacer? ----------
  // Devuelve { sesion, perfil, roles: [...], solicitud } o null si no hay sesión.
  // Gracias a las políticas RLS, cada uno solo puede leer SU perfil y SUS roles.
  async function cargarCuenta() {
    const { data } = await db.auth.getSession();
    const sesion = data.session;
    if (!sesion) return null;
    const id = sesion.user.id;

    const [perfil, roles, solicitudes] = await Promise.all([
      db.from("perfiles").select("nombre_apellidos, estado, dni").eq("id", id).maybeSingle(),
      db.from("roles_usuario").select("rol").eq("id_usuario", id),
      db.from("solicitudes_alta").select("rol_solicitado, estado, creada_en")
        .eq("id_usuario", id).order("creada_en", { ascending: false }).limit(1),
    ]);
    return {
      sesion,
      perfil: perfil.data,
      roles: (roles.data || []).map((r) => r.rol),
      solicitud: (solicitudes.data || [])[0] || null,
    };
  }

  // ---------- ¿A qué panel va? ----------
  // Devuelve la página del panel, o un objeto { titulo, texto } si la
  // cuenta todavía no puede entrar en ninguno.
  function panelDe(cuenta, preferido) {
    const { perfil, roles, solicitud } = cuenta;
    if (!perfil) {
      return { titulo: "Tu cuenta no está completa",
               texto: "Esta cuenta no tiene perfil en " + C.nombreApp + ". Escríbenos a " + C.contacto + " y la revisamos." };
    }
    if (perfil.estado === "pendiente_consentimiento") {
      return { titulo: "Falta el permiso de tu madre, padre o tutor",
               texto: "Como tienes menos de " + C.edadMinimaSinTutor + " años, necesitamos que tu madre, padre o tutor dé su consentimiento. Cuando lo haga, podrás entrar." };
    }
    const esEntrenador = roles.includes("entrenador") || roles.includes("admin");
    const esAtleta = roles.includes("atleta");
    if (preferido === "atleta" && esAtleta) return "atleta.html";
    if (preferido === "entrenador" && esEntrenador) return "entrenador.html";
    if (esEntrenador) return "entrenador.html";
    if (esAtleta) return "atleta.html";
    if (solicitud && solicitud.estado === "rechazada") {
      return { titulo: "Solicitud no aprobada",
               texto: "Tu entrenador no ha aprobado tu solicitud. Si crees que es un error, habla con él." };
    }
    return { titulo: "Solicitud pendiente de aprobación",
             texto: "Tu cuenta está creada. Tu entrenador tiene que aprobar tu solicitud y meterte en uno de sus grupos. Cuando lo haga, podrás entrar con tu correo y contraseña." };
  }

  async function salir() {
    await db.auth.signOut();
    location.href = "index.html";
  }

  // Calcula la edad en años cumplidos a partir de "AAAA-MM-DD"
  function edad(fechaTexto) {
    const [a, m, d] = fechaTexto.split("-").map(Number);
    const hoy = new Date();
    let anos = hoy.getFullYear() - a;
    if (hoy.getMonth() + 1 < m || (hoy.getMonth() + 1 === m && hoy.getDate() < d)) anos--;
    return anos;
  }

  window.Cronos = { db, $, config: C, avisoGeneral, urlBase, cargarCuenta, panelDe, salir, edad };
})();
