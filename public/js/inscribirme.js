// =====================================================================
// INSCRIBIRSE UNO MISMO (atleta.html)
// El atleta se apunta a una competición de su entrenador, cambia sus
// pruebas, el bus o el alojamiento, o se borra: solo dentro de plazo.
// Con el plazo cerrado envía una solicitud, y su entrenador decide.
//
// Diagrama: «Participa en», «Está inscrita en» y Solicitud de inscripción. No escribe en las tablas:
// usa inscribirme y anular_mi_inscripcion (migración 016) y
// solicitar_inscripcion y anular_mi_solicitud (017), que comprueban el plazo en la base de datos.
// =====================================================================
(function () {
  const { db, $, el, confirmado } = window.Cronos;
  const { nombre, casillasPruebas } = window.Cronos.comp;
  let actual = null;      // { c, suya, solicitar, atleta, alGuardar }

  function mensaje(error) {
    if (/CRONOS_PLAZO_CERRADO/.test(error.message)) return "El plazo de inscripción ya está cerrado: habla con tu entrenador.";
    if (/CRONOS_YA_SOLICITADA|CRONOS_YA_INSCRITO|CRONOS_SOLICITUD_NO/.test(error.message)) return "Tu solicitud ha cambiado mientras tanto: recarga la página.";
    if (/CRONOS_COMPETICION_PASADA/.test(error.message)) return "Esa competición ya ha terminado.";
    if (/CRONOS_PLAZO_ABIERTO/.test(error.message)) return "Tu entrenador ha vuelto a abrir el plazo: recarga la página e inscríbete directamente.";
    if (/CRONOS_YA_TIENE_RESULTADO/.test(error.message)) return "Ya tienes un resultado apuntado: para cambiarlo, habla con tu entrenador.";
    if (/CRONOS_PRUEBA_DE_OTRA|CRONOS_COMPETICION_NO|CRONOS_FALTA_PRUEBA/.test(error.message)) return "La competición ha cambiado: recarga la página y vuelve a probar.";
    return "No se ha podido guardar: " + error.message;
  }

  // suya: { pruebas: [ids], bus_equipo, alojamiento } si ya está inscrito
  // solicitar: true si el plazo está cerrado
  function abrir(datos) {
    actual = datos;
    const { c, suya, solicitar, atleta } = datos, n = (c.pruebas_competicion || []).length;
    $("titulo-inscribirme").textContent = suya ? "Cambiar mi inscripción" : solicitar ? "Solicitar plaza" : "Inscribirme";
    $("yo-fuera-de-plazo").hidden = $("yo-campo-mensaje").hidden = !solicitar;
    $("yo-mensaje").value = "";
    $("yo-competicion").textContent = nombre(c);
    $("yo-ayuda-pruebas").textContent = !n ? "Tu entrenador aún no ha puesto las pruebas: se elegirán más adelante."
      : suya ? "" : "Salen marcadas las de tu categoría. Elige una o varias.";
    $("yo-casillas").replaceChildren(...casillasPruebas(c, "yo-prueba", suya ? suya.pruebas : null, atleta));
    $("yo-campo-bus").hidden = !c.oferta_bus;
    $("yo-campo-alojamiento").hidden = !c.oferta_alojamiento;
    $("yo-bus").checked = Boolean(suya && suya.bus_equipo === "si");
    $("yo-alojamiento").checked = Boolean(suya && suya.alojamiento === "si");
    const falta = [c.oferta_bus ? null : "bus", c.oferta_alojamiento ? null : "alojamiento"].filter(Boolean);
    $("yo-sin-oferta").hidden = !falta.length;
    $("yo-sin-oferta").textContent = "Esta competición no tiene " + falta.join(" ni ") + ".";
    $("guardar-inscribirme").textContent = suya ? "Guardar" : solicitar ? "Enviar solicitud" : "Inscribirme";
    $("err-yo-pruebas").textContent = "";
    $("inscribirme-error").hidden = true;
    $("dialogo-inscribirme").showModal();
    $("titulo-inscribirme").focus();
  }

  async function guardar(ev) {
    ev.preventDefault();
    const boton = $("guardar-inscribirme"), { c, suya, solicitar, alGuardar } = actual;
    if (boton.disabled) return;
    const pruebas = [...$("yo-casillas").querySelectorAll("input:checked")].map((i) => i.value);
    if (!pruebas.length && (c.pruebas_competicion || []).length) {
      $("err-yo-pruebas").textContent = "Elige al menos una prueba.";
      return $("yo-casillas").querySelector("input").focus();
    }
    const texto = boton.textContent;
    boton.disabled = true; boton.textContent = solicitar ? "Enviando…" : "Guardando…";
    $("inscribirme-error").hidden = true;
    const { error } = await db.rpc(solicitar ? "solicitar_inscripcion" : "inscribirme", { p_id_competicion: c.id_competicion, p_pruebas: pruebas,
      p_bus: c.oferta_bus && $("yo-bus").checked, p_alojamiento: c.oferta_alojamiento && $("yo-alojamiento").checked,
      ...(solicitar ? { p_mensaje: $("yo-mensaje").value.trim() } : {}) });
    boton.disabled = false; boton.textContent = texto;
    if (error) { $("inscribirme-error").textContent = mensaje(error); $("inscribirme-error").hidden = false; return; }
    $("dialogo-inscribirme").close();
    alGuardar(solicitar ? "Solicitud enviada para " + nombre(c) + ". Tu entrenador decidirá si puede inscribirte." : suya ? "Has cambiado tu inscripción en " + nombre(c) + "." : "Te has inscrito en " + nombre(c) + ". Tu entrenador ya lo ve.");
  }

  // Pide una segunda pulsación. "alFallar" enseña el error en la página
  async function anular(boton, { c, alGuardar, alFallar }) {
    if (!confirmado(boton, "tu inscripción en " + nombre(c))) return;
    boton.disabled = true;
    const { error } = await db.rpc("anular_mi_inscripcion", { p_id_competicion: c.id_competicion });
    if (error) { boton.disabled = false; return alFallar(mensaje(error)); }
    alGuardar("Has anulado tu inscripción en " + nombre(c) + ".");
  }

  async function anularSolicitud(boton, { c, solicitud, alGuardar, alFallar }) {
    if (!confirmado(boton, "tu solicitud para " + nombre(c))) return;
    boton.disabled = true;
    const { error } = await db.rpc("anular_mi_solicitud", { p_id_solicitud: solicitud.id_solicitud });
    if (error) { boton.disabled = false; return alFallar(mensaje(error)); }
    alGuardar("Has retirado tu solicitud para " + nombre(c) + ".");
  }

  $("form-inscribirme").addEventListener("submit", guardar);
  $("yo-casillas").addEventListener("change", () => { $("err-yo-pruebas").textContent = ""; });
  $("cancelar-inscribirme").addEventListener("click", () => $("dialogo-inscribirme").close());

  window.Cronos.inscribirme = { abrir, anular, anularSolicitud };
})();
