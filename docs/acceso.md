# Pantalla de acceso: cómo funciona

Cómo entran y se registran atletas y entrenadores en Cronos. La base de datos
que hay detrás (roles, códigos, solicitudes, consentimientos) está explicada en
`docs/modelo-datos.md` (migraciones 003 y 004).

## Las páginas

| Página | Para qué |
|---|---|
| `index.html` | **Acceso.** Pestañas «Entrar» y «Crear cuenta». Si ya hay sesión, manda al panel que toca |
| `atleta.html` | Panel provisional del atleta: **Mi entrenamiento de hoy** y los próximos 7 días |
| `entrenador.html` | Panel provisional del entrenador o admin: **Mis grupos / semana**, **aceptar o rechazar solicitudes** de atletas, crear grupos y crear códigos de invitación |
| `nueva-contrasena.html` | A donde lleva el correo de «¿Olvidaste tu contraseña?» |
| `privacidad.html` | Términos y política de privacidad: cada entrenador es responsable de los datos de sus atletas; los autores de la app, de la herramienta (contacto en `config.js`) |
| `404.html` | Dirección que no existe |

## Archivos de apoyo

| Archivo | Qué hace |
|---|---|
| `config.js` | **Configuración de la app:** nombre, logo, correo de contacto, conexión con Supabase, dirección de la web, versión de los textos legales y edad mínima sin tutor |
| `css/marca.css` | **Colores de la app.** Cambiándolos cambia toda la app |
| `css/estilos.css` | Estilos comunes, pensados primero para el móvil |
| `js/comun.js` | Conexión con Supabase, nombre y logo de la app, «¿quién ha entrado y qué roles tiene?» y «¿a qué panel va?» |
| `js/acceso.js` | Todo lo de `index.html`: entrar, enlace mágico, contraseña olvidada y crear cuenta |
| `js/panel.js` | Común a los dos paneles: comprueba la sesión y el rol, y rellena la cabecera |

## Entrar

1. Correo y contraseña. El botón **Mostrar** enseña la contraseña.
2. **¿Olvidaste tu contraseña?** usa el correo escrito arriba y envía un email
   con un enlace a `nueva-contrasena.html`.
3. **Recibir un enlace de acceso por email** (enlace mágico) entra sin
   contraseña. Usa `shouldCreateUser: false`: nunca crea cuentas nuevas.
4. **El rol no se pregunta.** Se lee de `roles_usuario`:
   - entrenador o admin → `entrenador.html`;
   - atleta → `atleta.html`;
   - los dos → panel de entrenador, con el botón «Ver como atleta»;
   - sin rol → mensaje de «solicitud pendiente» (o «rechazada»);
   - menor sin consentimiento → mensaje del permiso del tutor.
5. **La sesión se recuerda:** al volver a abrir la web sigues dentro hasta
   pulsar «Salir».

Por seguridad, «¿Olvidaste tu contraseña?» y el enlace mágico **no dicen si el
correo existe o no**.

## Crear cuenta

1. Dos tarjetas: **Soy atleta** o **Soy entrenador**.
2. Datos mínimos: nombre, DNI o NIE (se comprueba la letra), fecha de nacimiento,
   correo y contraseña (mínimo 8 caracteres).
3. **Entrenador:** no necesita nada más. En cuanto confirma su correo, su cuenta
   está lista y puede crear grupos e invitar a sus atletas.
4. **Atleta con código.** El código se comprueba al escribirlo
   (`comprobar_codigo`) y dice a qué grupo entrarás.
   - También puede venir en la dirección, para usarlo en un **QR**:
     `https://cronos-grupo-36.gsimalpenado.workers.dev/index.html?codigo=XXXX`.
     Abre directamente «Crear cuenta» con el código puesto.
   - Los entrenadores crean estos códigos desde su panel (10 usos, 30 días).
5. **Atleta sin código:** marca «No tengo código» y escribe el **correo de su
   entrenador**. La página comprueba que es un entrenador de Cronos
   (`existe_entrenador`, que solo responde sí o no). La solicitud le llega a
   **ese entrenador**, que la acepta en su panel eligiendo uno de sus grupos, o
   la rechaza. Hasta entonces la cuenta no tiene acceso.
6. **Menor de 14 años:** aparece el campo del correo del tutor, que es
   obligatorio y distinto del suyo. La cuenta queda pendiente de consentimiento.
7. **Privacidad:** dos casillas **sin marcar**. Términos y privacidad
   (obligatoria) y uso de imagen (opcional). Se guarda qué aceptó y cuándo.
8. **Verificación del correo obligatoria:** Supabase envía un email y hasta
   pulsarlo no se puede entrar.

**El rol lo asigna la base de datos**, no la página: el trigger
`registrar_nuevo_usuario()` vuelve a comprobarlo todo. Aunque alguien manipule
la página, no puede darse un rol.

## Diseño

- **Primero móvil:** columna única, botones de al menos 48 px de alto y letra
  de 17 px.
- **Contraste para leer al sol:** todos los textos superan 4,5:1 (WCAG AA). El
  texto principal está a 16,8:1.
- **Accesible:**
  - todos los campos tienen etiqueta;
  - los errores aparecen debajo de cada campo y los anuncia el lector de pantalla;
  - al enviar con errores, el cursor va al primer error;
  - se puede usar entero con el teclado (Tab, Enter y flechas en las pestañas);
  - el campo de correo saca el teclado de email en el móvil.
- **Logo y colores** en `config.js` y `css/marca.css`. Para poner el logo,
  copiadlo a `public/img/` y escribid su ruta en `logo:`.

## Claves y secretos

En la página **no hay ningún secreto.** La Project URL y la *publishable key*
tienen que estar en la página para que funcione, y son públicas por diseño:
lo que protege los datos son las políticas RLS. Por eso no hacen falta variables
de entorno. Además, una web sin compilación no puede leer las de Cloudflare.
La *secret key* no se usa en ningún sitio.

## Pruebas

### Automáticas (sin tocar la base de datos real)

`pruebas/web/probar_acceso.py` abre la web en Chrome con un **Supabase simulado**
(`pruebas/web/supabase_simulado.js`) y recorre 49 casos: entrar bien y mal,
correo sin confirmar, contraseña olvidada, enlace mágico, sesión recordada,
paneles por rol, doble rol, solicitud pendiente, menor, registro con código por
URL, errores de cada campo, entrenador sin código, atleta que pide entrar a su
entrenador, aceptar y rechazar solicitudes, registro cerrado, nueva contraseña
y accesibilidad. Las instrucciones están al principio del archivo.

### A mano, con Supabase de verdad

Cuando se active el registro (Authentication → Sign In / Providers → **Allow
new users to sign up**). Hacen falta tres correos distintos:

1. **Entrenador.** Crear cuenta → Soy entrenador. Confirmar el correo y entrar:
   debe ir a «Mis grupos». Crear un grupo.
2. **Atleta con código.** En el panel del entrenador, «Crear código para invitar
   atletas». Abrir el enlace `…?codigo=…` en otro navegador (o en incógnito),
   registrarse, confirmar el correo y entrar: debe ir a «Mi entrenamiento de hoy».
3. **Atleta sin código.** Crear cuenta → Soy atleta → «No tengo código» → el
   correo del entrenador del paso 1. Confirmar y entrar: debe salir «Solicitud
   pendiente de aprobación».
4. **El entrenador la acepta.** En su panel aparece «Solicitudes para entrar en
   tus grupos»: elegir el grupo y «Aceptar en el grupo». El atleta del paso 3
   vuelve a entrar y ya va a «Mi entrenamiento de hoy».
5. **Correo de entrenador equivocado.** Repetir el paso 3 con un correo que no
   sea de un entrenador: la página avisa y no crea la cuenta.
6. **Recuperar contraseña.** «¿Olvidaste tu contraseña?», abrir el correo,
   poner una nueva y entrar con ella.
7. **Menor de 14.** Registrarse con una fecha de hace 12 años: pide el correo
   del tutor y, al entrar, sale el mensaje del permiso.

Para ver qué se ha guardado: Table Editor → `perfiles`, `roles_usuario`,
`solicitudes_alta`, `consentimientos` y `consentimientos_tutor`.

## Fuera de alcance (preparado o anotado)

### Entrar con Google o Apple

Supabase lo trae, pero hay que configurarlo. **No está activado.**

1. **Google:** en Google Cloud Console, crear un *OAuth Client ID* de tipo
   «Aplicación web» con la URL de retorno
   `https://upwhlbzemrbvpbhnoqbh.supabase.co/auth/v1/callback`. Copiar el
   *Client ID* y el *Client Secret* en Supabase → Authentication → Sign In /
   Providers → **Google**. El secreto se pone **solo en Supabase**, nunca en el
   repositorio.
2. **Apple:** necesita una cuenta de Apple Developer (de pago). Crear un
   *Services ID* y una clave *Sign in with Apple*, y ponerlos en Supabase →
   Providers → **Apple**.
3. **En la página:** un botón que llame a
   `db.auth.signInWithOAuth({ provider: "google", options: { redirectTo: Cronos.urlBase() } })`.
4. **Ojo con los roles:** una cuenta creada con Google no pasa por el
   formulario, así que el trigger la deja **sin perfil ni rol**. Habría que
   pedir DNI, fecha y código en una pantalla posterior (la de bienvenida) antes
   de darle acceso.

### Otros pendientes

- **Correo al tutor de los menores.** La tabla y el *token* ya existen; falta
  enviar el email (con una Edge Function o un servicio de correo) y la página
  donde el tutor confirma.
- **Pantalla de bienvenida** con especialidad, categoría, licencia, marcas y foto.
- **Panel de administración:** nombrar admins y ayudar con cuentas sin perfil.
- **Servidor de correo propio (SMTP).** El gratuito de Supabase envía muy pocos
  correos por hora.
- **Verificación en dos pasos** para entrenadores, **huella / Face ID**
  (*passkeys*) y **varios idiomas**.
- **Personalizar los correos** de Supabase (Authentication → Email Templates):
  ahora salen en inglés.
