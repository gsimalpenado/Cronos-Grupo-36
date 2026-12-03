// =====================================================================
// CONFIGURACIÓN DE LA APP
// Nombre, logo, conexión y textos legales están aquí (y los colores, en
// css/marca.css). Para cambiar el aspecto de la app basta con editar
// estos dos archivos.
//
// Nada de esto es secreto: la URL y la clave "publishable" de Supabase
// están pensadas para ir en la página. Lo que protege los datos son las
// políticas RLS de la base de datos. La secret key NUNCA va aquí.
// =====================================================================
window.CRONOS = {
  // Nombre que se ve en la cabecera y en los textos
  nombreApp: "Cronos",
  nombreCorto: "CRONOS",

  // Contacto de los autores de la app (soporte técnico y privacidad)
  contacto: "gsimalpenado@gmail.com",

  // Logo: ruta a una imagen dentro de public/ (por ejemplo "img/logo-cronos.png").
  // Si es null, se muestra el nombre corto como logo de texto.
  logo: null,

  // Conexión con Supabase (públicas, ver arriba)
  supabaseUrl: "https://upwhlbzemrbvpbhnoqbh.supabase.co",
  supabaseKey: "sb_publishable_zrERbPI2yQRkXU5ao1aVJw_IVUyJ-Gc",

  // Dirección pública de la web. Se usa para los enlaces de los correos
  // cuando la página se abre como archivo desde el ordenador.
  urlWeb: "https://cronos-grupo-36.gsimalpenado.workers.dev",

  // Versión de los textos legales (privacidad.html). Se guarda con cada
  // consentimiento: si cambiáis el texto, subid la versión.
  versionTextos: "2026-12-v2",

  // Por debajo de esta edad hace falta el consentimiento de madre, padre o
  // tutor (LOPDGDD, art. 7). Debe coincidir con la base de datos.
  edadMinimaSinTutor: 14,

  // Longitud mínima de contraseña (Supabase pide al menos 6)
  longitudMinimaContrasena: 8,
};
