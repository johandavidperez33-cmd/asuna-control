# 🌹 Asuna Control

App web para **administrar el bot de WhatsApp Asuna** desde el celular o el PC. Es un proyecto aparte del bot:
aquí vive solo la **pantalla** (frontend); los datos los pide por internet a la **API del bot**.

## Qué hace
- 📊 Estado: sub-bots conectados, dinero total, tiempo encendido, comandos de hoy/semana.
- 💬 Chats en vivo (ver y responder) con historial guardado.
- 💰 Dar/quitar dinero · 🔍 consultar saldo · ✉️ mandar mensaje.
- 🚫 Bloquear/desbloquear números · 🏷️ ver grupos del bot.
- 📢 Anuncio a todos los grupos · 📅 programar anuncios.
- 🔑 Cambiar la contraseña · 🔁 reiniciar el bot.
- 🔔 Notificaciones y 📥 instalar como app (PWA).

## Cómo funciona
- Se publica en **GitHub Pages** (se actualiza solo al subir cambios).
- Habla con la API del bot (`/api/...`) en el servidor del bot. La dirección está en `app.js` (`API`).
- Entra con **contraseña** (la del bot: `#panelweb clave <clave>`). La API protege todas las acciones.

## Archivos
- `index.html` — la pantalla.
- `style.css` — los estilos (tema futurista).
- `app.js` — la lógica (habla con la API del bot).
- `manifest.json`, `sw.js`, `icono.png` — para instalarla como app.

_No guarda claves ni secretos: la contraseña se escribe al entrar y la valida el bot._

## 📱 Mi Sub-Bot (app de los dueños de sub-bots)
- `misubapp/` — APK aparte (WebView) que abre `asunabot.com/misub`: cada dueño entra con su número + su clave
  y controla SU sub-bot (grupos, antiprivado, bienvenida/despedida, horario). La página y la API viven en el bot.
- `.github/workflows/misub-apk.yml` — arma `MiSubBot.apk` y lo publica en Releases (`misub-apk`).
