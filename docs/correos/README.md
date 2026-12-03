# Correos de Supabase en español

Supabase envía los correos de las cuentas **en inglés** por defecto. Estas
plantillas los cambian al español, con los colores de Cronos y un botón grande.

## Cómo ponerlas

Supabase → **Authentication → Email Templates** (en algunas versiones está en
*Emails → Templates*). Para cada plantilla:

1. Elegid la pestaña indicada en la tabla.
2. En **Subject** (asunto), pegad el asunto de la tabla.
3. En **Message body** (o *Source*), **borrad todo** y pegad el contenido del
   archivo `.html`.
4. Pulsad **Save**.

| Pestaña en Supabase | Asunto | Archivo |
|---|---|---|
| Confirm sign up | `Confirma tu cuenta de Cronos` | `1-confirmar-cuenta.html` |
| Magic link or OTP | `Tu enlace para entrar en Cronos` | `2-enlace-magico.html` |
| Reset password | `Cambia tu contraseña de Cronos` | `3-cambiar-contrasena.html` |
| Change email address | `Confirma tu nuevo correo en Cronos` | `4-cambiar-correo.html` |
| Invite user | `Te han invitado a Cronos` | `5-invitacion.html` |

## Qué son las cosas entre llaves

Supabase las sustituye al enviar cada correo:

| Variable | Se cambia por |
|---|---|
| `{{ .ConfirmationURL }}` | El enlace del botón (confirmar, entrar, cambiar contraseña…) |
| `{{ .Email }}` | El correo de la persona |
| `{{ .NewEmail }}` | El correo nuevo (solo en «cambiar correo») |
| `{{ .Token }}` | Un código de 6 cifras (en el enlace mágico) |
| `{{ .Data.nombre_apellidos }}` | El nombre que puso en el registro |

**No cambiéis** el texto entre llaves: si se rompe una, el correo llega sin
enlace. Si queréis cambiar el texto, cambiad solo lo de fuera.

Así se ve «Confirmar cuenta» (con datos de ejemplo):

![Ejemplo del correo de confirmación](ejemplo-confirmar-cuenta.png)

## Comprobarlo

Pedid un «¿Olvidaste tu contraseña?» desde la web con vuestra cuenta: el correo
debe llegar en español y el botón llevar a la página de nueva contraseña.

## Límite de envío

El servidor de correo gratuito de Supabase envía **muy pocos correos por hora**.
Para las pruebas basta. Para usar la app de verdad, configurad un servidor propio en
**Authentication → SMTP Settings** (por ejemplo Resend, con plan gratuito).
