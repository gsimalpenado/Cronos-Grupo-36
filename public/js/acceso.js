// =====================================================================
// PANTALLA DE ACCESO (index.html)
//   1. Al abrir: si ya hay sesión, ir al panel que toca.
//   2. Entrar: correo + contraseña, enlace mágico, contraseña olvidada.
//   3. Crear cuenta: atleta o entrenador, con código o con solicitud.
// =====================================================================
(function () {
  const { db, $, config: C, avisoGeneral, urlBase, cargarCuenta, panelDe, salir, edad } = window.Cronos;


  // ---------------------------------------------------------------
  // AYUDAS PARA LOS FORMULARIOS
  // ---------------------------------------------------------------

  // Escribe (o borra) el error debajo de un campo y lo marca en rojo
  function errorCampo(idCampo, texto) {
    const campo = $(idCampo);
    const caja = $("err-" + idCampo);
    if (caja) caja.textContent = texto || "";
    if (campo) campo.setAttribute("aria-invalid", texto ? "true" : "false");
    return !texto;
  }

  // Lleva el cursor al primer campo con error (para teclado y lector de pantalla)
  function enfocarPrimerError(form) {
    const primero = form.querySelector('[aria-invalid="true"]');
    if (primero) primero.focus();
  }

  function emailValido(texto) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(texto);
  }

  // DNI (12345678Z) o NIE (X1234567L): comprueba también la letra de control
  function dniValido(texto) {
    const t = texto.toUpperCase().replace(/[\s-]/g, "");
    if (!/^[0-9XYZ][0-9]{7}[A-Z]$/.test(t)) return false;
    const numero = Number(t.slice(0, 8).replace("X", "0").replace("Y", "1").replace("Z", "2"));
    return "TRWAGMYFPDXBNJZSQVHLCKE"[numero % 23] === t[8];
  }

  // En cuanto corriges un campo, su error desaparece
  document.querySelectorAll("input, textarea").forEach((campo) => {
    const quitar = () => { if (campo.getAttribute("aria-invalid") === "true") errorCampo(campo.id, ""); };
    campo.addEventListener("input", quitar);
    campo.addEventListener("change", quitar);
  });

  // Botones "Mostrar / Ocultar" de las contraseñas
  document.querySelectorAll("[data-mostrar]").forEach((boton) => {
    boton.addEventListener("click", () => {
      const campo = $(boton.dataset.mostrar);
      const mostrar = campo.type === "password";
      campo.type = mostrar ? "text" : "password";
      boton.textContent = mostrar ? "Ocultar" : "Mostrar";
      boton.setAttribute("aria-pressed", String(mostrar));
      boton.setAttribute("aria-label", mostrar ? "Ocultar la contraseña" : "Mostrar la contraseña");
    });
  });

  function ocupado(boton, si, textoOcupado) {
    if (si) { boton.dataset.texto = boton.textContent; boton.textContent = textoOcupado; }
    else if (boton.dataset.texto) boton.textContent = boton.dataset.texto;
    boton.disabled = si;
  }


  // ---------------------------------------------------------------
  // VISTAS: acceso (pestañas) o mensaje
  // ---------------------------------------------------------------
  function mostrarAcceso(pestana) {
    $("vista-mensaje").hidden = true;
    $("vista-acceso").hidden = false;
    elegirPestana(pestana || "entrar");
  }

  function mostrarMensaje(titulo, texto, textoBoton, alPulsar) {
    $("vista-acceso").hidden = true;
    $("vista-mensaje").hidden = false;
    $("mensaje-titulo").textContent = titulo;
    $("mensaje-texto").textContent = texto;
    $("mensaje-boton").textContent = textoBoton;
    $("mensaje-boton").onclick = alPulsar;
    $("mensaje-titulo").focus();
  }

  // Pestañas accesibles: clic, o flechas izquierda/derecha con el teclado
  const pestanas = { entrar: $("tab-entrar"), registro: $("tab-registro") };
  function elegirPestana(nombre) {
    for (const [clave, tab] of Object.entries(pestanas)) {
      const activa = clave === nombre;
      tab.setAttribute("aria-selected", String(activa));
      tab.tabIndex = activa ? 0 : -1;
      $(tab.getAttribute("aria-controls")).hidden = !activa;
    }
  }
  pestanas.entrar.addEventListener("click", () => elegirPestana("entrar"));
  pestanas.registro.addEventListener("click", () => elegirPestana("registro"));
  document.querySelector(".pestanas").addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const siguiente = pestanas.entrar.getAttribute("aria-selected") === "true" ? "registro" : "entrar";
    elegirPestana(siguiente);
    pestanas[siguiente].focus();
  });


  // ---------------------------------------------------------------
  // 1. AL ABRIR LA PÁGINA
  // ---------------------------------------------------------------

  // Va al panel que corresponde, o explica por qué todavía no puede entrar
  async function irAlPanel() {
    const cuenta = await cargarCuenta();
    if (!cuenta) return mostrarAcceso();
    const destino = panelDe(cuenta);
    if (typeof destino === "string") {
      location.href = destino;
    } else {
      mostrarMensaje(destino.titulo, destino.texto, "Salir", salir);
    }
  }

  async function alAbrir() {
    // Errores que Supabase pone en la dirección al volver de un enlace del email
    const hash = new URLSearchParams(location.hash.slice(1));
    const errorEnlace = hash.get("error_description") || new URLSearchParams(location.search).get("error_description");
    if (errorEnlace) {
      avisoGeneral("El enlace del correo no es válido o ha caducado. Vuelve a pedirlo.");
      history.replaceState(null, "", location.pathname);
    }

    // Enlace con código (por ejemplo desde un QR): …/index.html?codigo=ABC123
    const codigoUrl = new URLSearchParams(location.search).get("codigo");

    // Si ya hay sesión (o se acaba de confirmar el email), al panel
    const { data } = await db.auth.getSession();
    if (data.session) return irAlPanel();

    if (codigoUrl) {
      mostrarAcceso("registro");
      await prepararCodigoDeUrl(codigoUrl);
    } else {
      mostrarAcceso("entrar");
    }
  }


  // ---------------------------------------------------------------
  // 2. ENTRAR
  // ---------------------------------------------------------------
  const formEntrar = $("form-entrar");

  function avisoEntrar(texto, tipo) {
    const el = $("aviso-entrar");
    el.className = "aviso " + (tipo || "ok");
    el.textContent = texto;
    el.hidden = !texto;
  }

  function comprobarEmailEntrar() {
    const email = $("entrar-email").value.trim();
    if (!email) return errorCampo("entrar-email", "Escribe tu correo electrónico.") && null;
    if (!emailValido(email)) return errorCampo("entrar-email", "Este correo no parece válido. Revisa que tenga @ y un punto.") && null;
    errorCampo("entrar-email", "");
    return email;
  }

  formEntrar.addEventListener("submit", async (e) => {
    e.preventDefault();
    avisoEntrar("");
    const email = comprobarEmailEntrar();
    const password = $("entrar-password").value;
    errorCampo("entrar-password", password ? "" : "Escribe tu contraseña.");
    if (!email || !password) return enfocarPrimerError(formEntrar);

    const boton = formEntrar.querySelector('button[type="submit"]');
    ocupado(boton, true, "Entrando…");
    try {
      const { error } = await db.auth.signInWithPassword({ email, password });
      if (error) {
        if (/not confirmed/i.test(error.message)) {
          errorCampo("entrar-email", "Todavía no has confirmado tu correo. Busca el email de " + C.nombreCorto + " (mira también en spam) y pulsa el enlace.");
        } else if (/invalid login credentials/i.test(error.message)) {
          errorCampo("entrar-password", "El correo o la contraseña no son correctos.");
        } else if (/rate limit|too many/i.test(error.message)) {
          errorCampo("entrar-password", "Demasiados intentos seguidos. Espera unos minutos y vuelve a probar.");
        } else {
          errorCampo("entrar-password", "No se ha podido entrar: " + error.message);
        }
        return enfocarPrimerError(formEntrar);
      }
      await irAlPanel();
    } catch (fallo) {
      avisoGeneral("No se ha podido conectar con el servidor. Comprueba tu conexión a internet.");
    } finally {
      ocupado(boton, false);
    }
  });

  // ¿Olvidaste tu contraseña? → email con enlace a nueva-contrasena.html
  $("boton-olvido").addEventListener("click", async (e) => {
    avisoEntrar("");
    errorCampo("entrar-password", "");
    const email = comprobarEmailEntrar();
    if (!email) {
      errorCampo("entrar-email", "Escribe tu correo arriba y vuelve a pulsar «¿Olvidaste tu contraseña?».");
      return $("entrar-email").focus();
    }
    ocupado(e.target, true, "Enviando…");
    const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: urlBase() + "nueva-contrasena.html" });
    ocupado(e.target, false);
    if (error && /rate limit/i.test(error.message)) {
      return avisoEntrar("Ya te hemos enviado un correo hace poco. Espera unos minutos antes de pedir otro.", "error");
    }
    // Por seguridad no decimos si el correo existe o no
    avisoEntrar("Si hay una cuenta con " + email + ", te hemos enviado un correo para cambiar la contraseña. Mira también en spam.");
  });

  // Enlace mágico: entrar sin contraseña. shouldCreateUser: false → nunca crea
  // cuentas nuevas por esta vía (las cuentas solo se crean con el registro).
  $("boton-enlace").addEventListener("click", async (e) => {
    avisoEntrar("");
    errorCampo("entrar-password", "");
    const email = comprobarEmailEntrar();
    if (!email) return $("entrar-email").focus();
    ocupado(e.target, true, "Enviando…");
    const { error } = await db.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: urlBase() },
    });
    ocupado(e.target, false);
    if (error && /rate limit/i.test(error.message)) {
      return avisoEntrar("Ya te hemos enviado un enlace hace poco. Espera unos minutos antes de pedir otro.", "error");
    }
    avisoEntrar("Si hay una cuenta con " + email + ", te hemos enviado un enlace para entrar. Ábrelo en este mismo dispositivo.");
  });


  // ---------------------------------------------------------------
  // 3. CREAR CUENTA
  // ---------------------------------------------------------------
  const formRegistro = $("form-registro");
  let rolElegido = null;        // "atleta" o "entrenador"
  let codigoComprobado = null;  // { rol, nombre_grupo } si el código es válido

  // Atleta: código o solicitud a su entrenador. Entrenador: nada de eso,
  // su cuenta queda lista al confirmar el correo.
  function elegirRol(rol) {
    rolElegido = rol;
    const atleta = rol === "atleta";
    $("paso-rol").hidden = true;
    formRegistro.hidden = false;
    $("titulo-registro").textContent = atleta ? "Cuenta de atleta" : "Cuenta de entrenador";
    $("aviso-entrenador").hidden = atleta;
    $("casilla-sin-codigo").hidden = !atleta;
    if (!atleta) $("reg-sin-codigo").checked = false;
    $("bloque-codigo").hidden = !atleta || $("reg-sin-codigo").checked;
    $("bloque-solicitud").hidden = !atleta || !$("reg-sin-codigo").checked;
    $("titulo-registro").focus();
  }

  document.querySelectorAll("[data-rol]").forEach((b) => b.addEventListener("click", () => elegirRol(b.dataset.rol)));
  $("boton-cambiar-rol").addEventListener("click", () => {
    formRegistro.hidden = true;
    $("paso-rol").hidden = false;
    document.querySelector("[data-rol]").focus();
  });

  // Fecha máxima: hoy
  $("reg-nacimiento").max = new Date().toISOString().slice(0, 10);

  // Menor de 14 → aparece el campo del tutor
  function revisarEdad() {
    const fecha = $("reg-nacimiento").value;
    const menor = Boolean(fecha) && edad(fecha) < C.edadMinimaSinTutor;
    $("bloque-tutor").hidden = !menor;
    return menor;
  }
  $("reg-nacimiento").addEventListener("change", revisarEdad);

  // "No tengo código" → se oculta el código y aparece la solicitud
  $("reg-sin-codigo").addEventListener("change", (e) => {
    const sinCodigo = e.target.checked;
    $("bloque-codigo").hidden = sinCodigo;
    $("bloque-solicitud").hidden = !sinCodigo;
    if (sinCodigo) { $("reg-codigo").value = ""; codigoComprobado = null; errorCampo("reg-codigo", ""); $("codigo-valido").hidden = true; }
    else errorCampo("reg-email-entrenador", "");
  });

  // Comprueba el código en la base de datos (función comprobar_codigo)
  async function comprobarCodigo() {
    const codigo = $("reg-codigo").value.trim().toUpperCase();
    codigoComprobado = null;
    $("codigo-valido").hidden = true;
    if (!codigo) return errorCampo("reg-codigo", "");
    const { data, error } = await db.rpc("comprobar_codigo", { p_codigo: codigo });
    if (error) return errorCampo("reg-codigo", "No se ha podido comprobar el código. Inténtalo de nuevo.");
    if (!data) return errorCampo("reg-codigo", "Este código no existe, ha caducado o ya se ha usado del todo.");
    if (rolElegido && data.rol !== rolElegido) {
      return errorCampo("reg-codigo", data.rol === "atleta"
        ? "Este código es para atletas. Vuelve atrás y elige «Soy atleta»."
        : "Este código es para entrenadores. Vuelve atrás y elige «Soy entrenador».");
    }
    codigoComprobado = data;
    errorCampo("reg-codigo", "");
    $("codigo-valido").textContent = data.rol === "atleta"
      ? "Código válido: entrarás en el grupo «" + data.nombre_grupo + "»."
      : "Código válido de entrenador.";
    $("codigo-valido").hidden = false;
    return true;
  }
  $("reg-codigo").addEventListener("change", comprobarCodigo);

  // Código que llega en la dirección (QR): elige el rol solo
  async function prepararCodigoDeUrl(codigo) {
    const { data } = await db.rpc("comprobar_codigo", { p_codigo: codigo });
    elegirRol(data ? data.rol : "atleta");
    $("reg-codigo").value = codigo.toUpperCase();
    await comprobarCodigo();
    history.replaceState(null, "", location.pathname);
  }

  // Comprueba todo el formulario y devuelve los datos, o null si hay errores
  async function validarRegistro() {
    const v = (id) => $(id).value.trim();
    let ok = true;

    const nombre = v("reg-nombre");
    ok = errorCampo("reg-nombre", nombre.length < 3 ? "Escribe tu nombre y apellidos." : "") && ok;

    const dni = v("reg-dni").toUpperCase().replace(/[\s-]/g, "");
    ok = errorCampo("reg-dni", !dni ? "Escribe tu DNI o NIE."
      : !dniValido(dni) ? "El DNI o NIE no es correcto. Revisa los números y la letra." : "") && ok;

    const fecha = v("reg-nacimiento");
    const fechaMal = !fecha ? "Escribe tu fecha de nacimiento."
      : (fecha > $("reg-nacimiento").max || fecha < "1900-01-01") ? "La fecha de nacimiento no es correcta." : "";
    ok = errorCampo("reg-nacimiento", fechaMal) && ok;

    const menor = !fechaMal && revisarEdad();
    const tutor = v("reg-tutor");
    const email = v("reg-email");
    if (menor) {
      ok = errorCampo("reg-tutor", !tutor ? "Escribe el correo de tu madre, padre o tutor."
        : !emailValido(tutor) ? "Este correo no parece válido."
        : tutor.toLowerCase() === email.toLowerCase() ? "Tiene que ser el correo de un adulto, distinto del tuyo." : "") && ok;
    } else {
      errorCampo("reg-tutor", "");
    }

    ok = errorCampo("reg-email", !email ? "Escribe tu correo electrónico."
      : !emailValido(email) ? "Este correo no parece válido. Revisa que tenga @ y un punto." : "") && ok;

    const password = $("reg-password").value;
    ok = errorCampo("reg-password", password.length < C.longitudMinimaContrasena
      ? "La contraseña tiene que tener al menos " + C.longitudMinimaContrasena + " caracteres." : "") && ok;

    // Solo los atletas usan código o solicitud; el entrenador no necesita nada
    const esAtleta = rolElegido === "atleta";
    const sinCodigo = esAtleta && $("reg-sin-codigo").checked;
    const emailEntrenador = v("reg-email-entrenador");
    if (esAtleta && !sinCodigo) {
      if (!v("reg-codigo")) {
        ok = errorCampo("reg-codigo", "Escribe tu código o marca «No tengo código» para pedirle entrar a tu entrenador.") && ok;
      } else {
        ok = (await comprobarCodigo()) === true && ok;
      }
    }
    if (sinCodigo) {
      if (!emailEntrenador) {
        ok = errorCampo("reg-email-entrenador", "Escribe el correo de tu entrenador.") && ok;
      } else if (!emailValido(emailEntrenador)) {
        ok = errorCampo("reg-email-entrenador", "Este correo no parece válido.") && ok;
      } else {
        // ¿Es de verdad un entrenador de Cronos? (la función solo responde sí o no)
        const { data: existe, error } = await db.rpc("existe_entrenador", { p_email: emailEntrenador });
        ok = errorCampo("reg-email-entrenador", error ? "No se ha podido comprobar el correo. Inténtalo de nuevo."
          : !existe ? "No hay ningún entrenador en Cronos con ese correo. Pídele el correo con el que entra en la app." : "") && ok;
      }
    }

    ok = errorCampo("reg-terminos", $("reg-terminos").checked ? ""
      : "Para crear la cuenta tienes que aceptar los términos y la política de privacidad.") && ok;

    if (!ok) return null;
    return {
      email, password,
      datos: {
        origen: "registro_cronos",              // así el trigger de la base de datos sabe que viene de aquí
        rol: rolElegido,
        codigo: esAtleta && !sinCodigo ? v("reg-codigo").toUpperCase() : null,
        email_entrenador: sinCodigo ? emailEntrenador : null,
        dni,
        nombre_apellidos: nombre,
        fecha_nacimiento: fecha,
        email_tutor: menor ? tutor : null,
        mensaje: sinCodigo ? v("reg-mensaje") : null,
        acepta_terminos: true,
        acepta_imagen: $("reg-imagen").checked,
        version_textos: C.versionTextos,
      },
      menor, sinCodigo, esAtleta,
    };
  }

  formRegistro.addEventListener("submit", async (e) => {
    e.preventDefault();
    $("aviso-registro").hidden = true;
    const boton = formRegistro.querySelector('button[type="submit"]');
    ocupado(boton, true, "Comprobando…");
    const r = await validarRegistro();
    if (!r) { ocupado(boton, false); return enfocarPrimerError(formRegistro); }

    boton.textContent = "Creando la cuenta…";
    try {
      const { error } = await db.auth.signUp({
        email: r.email,
        password: r.password,
        options: { data: r.datos, emailRedirectTo: urlBase() },
      });
      if (error) return mostrarErrorRegistro(error);

      let texto = "Te hemos enviado un correo a " + r.email + ". Ábrelo y pulsa el enlace para activar tu cuenta (mira también en spam).";
      if (r.menor) texto += " Después, tu madre, padre o tutor tendrá que dar su permiso antes de que puedas entrar.";
      else if (r.sinCodigo) texto += " Después, tu entrenador tendrá que aprobar tu solicitud antes de que puedas entrar.";
      else if (!r.esAtleta) texto += " Después podrás entrar, crear tus grupos e invitar a tus atletas.";
      mostrarMensaje("Revisa tu correo", texto, "Volver a «Entrar»", () => { location.href = "index.html"; });
    } catch (fallo) {
      avisoRegistro("No se ha podido conectar con el servidor. Comprueba tu conexión a internet.");
    } finally {
      ocupado(boton, false);
    }
  });

  function avisoRegistro(texto) {
    $("aviso-registro").textContent = texto;
    $("aviso-registro").hidden = false;
    $("aviso-registro").focus?.();
  }

  // Traduce los errores de Supabase a mensajes claros en español
  function mostrarErrorRegistro(error) {
    const m = error.message || "";
    if (/signups? not allowed|signup.*disabled/i.test(m)) {
      return avisoRegistro("El registro todavía no está abierto. Vuelve a intentarlo más adelante.");
    }
    if (/already registered|already been registered/i.test(m)) {
      errorCampo("reg-email", "Ya hay una cuenta con este correo. Ve a «Entrar» o usa «¿Olvidaste tu contraseña?».");
      return enfocarPrimerError(formRegistro);
    }
    if (/password/i.test(m)) {
      errorCampo("reg-password", "La contraseña no es válida: elige una más larga o menos común.");
      return enfocarPrimerError(formRegistro);
    }
    if (/rate limit|too many/i.test(m)) {
      return avisoRegistro("Demasiados intentos seguidos. Espera unos minutos y vuelve a probar.");
    }
    if (/database error/i.test(m)) {
      // La base de datos rechazó el alta (DNI ya registrado, código gastado justo ahora…)
      return avisoRegistro("No se ha podido crear la cuenta. Puede que ya exista una cuenta con este DNI, que el código se haya agotado o que el correo del entrenador no sea correcto. Si ya tienes cuenta, ve a «Entrar».");
    }
    avisoRegistro("No se ha podido crear la cuenta: " + m);
  }

  alAbrir();
})();
