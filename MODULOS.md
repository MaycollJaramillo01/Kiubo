# Kiubo, por módulos

Es una versión básica de Go High Level para una sola persona: gestionas contactos, conversaciones, ventas y citas, y un agente de IA atiende por ti.

Los módulos 1 a 11 ya funcionan. Los del 12 en adelante son el plan para seguir.

## Hechos

| # | Módulo | Qué hace | Pantalla |
|---|---|---|---|
| 1 | Acceso | Una contraseña abre la plataforma. Se crea en pantalla la primera vez y se puede mostrar mientras se escribe. Puede pedir además un código del celular. La sesión dura 30 días. Tras 10 fallos hay que esperar 15 minutos. | `/entrar` |
| 2 | Creación del agente | Siete partes, explicadas abajo. Se puede empezar con un ejemplo de siete tipos de negocio. | `/agente` |
| 3 | Conocimiento | Preguntas sencillas que se responden ahí mismo (precios, horario, ubicación, pagos, cambios y las fotos que el agente puede enviar) y los temas que quieras añadir. También lee tu PDF, tu Word y tu página web, y lo revisas antes de guardarlo. Traer lo mismo otra vez lo pone al día. No lee fotos ni escaneos. | `/conocimiento` |
| 4 | Chat de prueba | Le escribes como cliente y responde igual que lo hará con él. Antes muestra el aviso de datos, igual que lo verá el cliente. | `/agente`, a la derecha |
| 5 | Conversaciones | Todo lo que se habló. Puedes tomar una conversación, contestar tú y elegir cuándo vuelve el agente. | `/conversaciones` |
| 6 | Contactos | Crear, editar, buscar, etiquetas y notas. Si alguien pide borrar sus datos, se borra todo lo suyo de una vez. | `/contactos` |
| 7 | Embudo de ventas | Nuevo, contactado, propuesta y ganado. Se mueve arrastrando o desde el menú. | `/embudo` |
| 8 | Calendario | Citas por semana. Avisa si dos se cruzan. | `/calendario` |
| 9 | Seguridad y datos | Segundo paso para entrar, cambio de contraseña, dónde está abierta tu cuenta y copias para descargar. | `/seguridad` |
| 10 | Chat para tu página | Un botón de chat que se pega en cualquier página, y un enlace para compartir. Eliges el texto y el color. | `/web` |
| 11 | Avisos al celular | Llegan cuando un cliente espera tu respuesta, cuando reserva, cambia o cancela una cita, y cuando el agente falla o llega a su tope. No llevan datos de nadie. | `/seguridad` |
| 12 | Recordatorios de citas | Un correo al cliente el día antes, el mismo día o los dos. Sale de tu propio correo y, si responde, te llega a ti. Ves a quién le llega, a quién no y por qué. | `/recordatorios` |
| | El chat que ve el cliente | Lo que se abre con el botón o el enlace. No pide contraseña. | `/chat` |
| | Política de datos | La página que puede leer cualquier cliente. Se escribe sola con lo que pones en Creación. | `/privacidad` |

### Las siete partes de la creación

| Parte | Qué decides | Enlace directo |
|---|---|---|
| Quién es | Nombre, qué hace tu negocio, qué quieres que consiga, tono, trato (tú, usted o vos), largo de las respuestas y emojis. | `/agente` |
| Conversación | El saludo, cuánto espera por si el cliente escribe algo más, los pasos en orden y respuestas de ejemplo para que copie tu forma de hablar. | `/agente?parte=conversacion` |
| Datos que pide | Teléfono, correo y tus propias preguntas; cuáles son necesarias y en qué momento las hace. | `/agente?parte=datos` |
| Situaciones | «Si el cliente… el agente…», más lo que siempre hace y lo que nunca hace. | `/agente?parte=situaciones` |
| Citas y equipo | Horario de cada día, cuándo contesta el agente y qué dice si no le toca, duración y anticipación de las citas, si el cliente puede cambiarlas o cancelarlas, cuándo te pasa la conversación y cuándo vuelve él. | `/agente?parte=equipo` |
| Permiso y límites | Si pide permiso antes de guardar datos, quién responde por ellos y cuántas respuestas da al día. | `/agente?parte=permiso` |
| Conexión | El modelo de IA (Claude, GPT o NVIDIA) y su clave. Lo más seguro es poner la clave en la configuración privada del servidor (el archivo `.env`, o las variables de Vercel): ahí manda esa, y la copia que hayas pegado en pantalla se borra. Si la pegas en pantalla, se comprueba antes de guardarla y no se vuelve a mostrar completa. | `/agente?parte=conexion` |

La pantalla **Hoy** (`/`) junta lo pendiente: si el agente falló o llegó a su tope, si no salió un recordatorio, quién espera respuesta, las próximas citas y el embudo.

### Cómo se conectan

1. Un cliente abre el chat de tu página, acepta el aviso de datos y escribe. Queda guardado qué aceptó y cuándo. El agente lee su **Creación** y **Conocimiento** y responde en el idioma del cliente.
   En cada mensaje lee la conversación entera y decide él qué contestar. No sigue un guion ni busca palabras clave: lo que el cliente ya dijo cuenta, y si cambia de idea vale lo último.
   Antes de enviar, otra parte del programa compara los precios, las tallas y los demás números con lo que tú escribiste, y mira que los plazos, los enlaces y los teléfonos existan. Si algo no cuadra, se lo devuelve para que lo corrija. Si insiste en algo que no está escrito, esa frase no sale.
   Si manda varios mensajes seguidos, espera unos segundos y los contesta juntos.
   Si algo no está escrito, dice que no tiene ese dato: no contesta ni que sí ni que no.
   Si el modelo está saturado, espera y reintenta hasta 40 segundos. Si aun así falla, sale en **Hoy** y te llega un aviso al celular.
   Si alguien pasa el tope de respuestas del día, o escribe cuando al agente no le toca contestar, lee un mensaje y la conversación pasa a ti.
   Si pide que no le escriban más, el agente se calla en esa conversación y el contacto queda con la etiqueta «no escribir».
2. Si la persona dice su nombre, el agente la guarda en **Contactos**. Las respuestas a tus preguntas quedan en las notas. Si cuenta qué busca, abre una oportunidad en **Embudo**, en «Nuevo».
   Solo guarda datos que el cliente haya escrito.
3. Si pide una cita, la reserva en **Calendario**, solo en horas libres, dentro de tu horario y cuando ya tiene los datos necesarios. Queda «Por confirmar» hasta que la revises. Si el día o la hora no se puede, propone otro y espera el sí: no reserva nada que el cliente no haya elegido. En los festivos de Colombia no reserva. Después de reservar sigue contestando: solo te pasa la conversación si le piden algo más que él no pueda hacer.
   También puede cambiar o cancelar su cita, solo la que reservó en esa conversación.
   Si encendiste los **Recordatorios**, cada mañana sale un correo a quien tenga una cita confirmada y haya dejado su correo. Nunca sale dos veces, ni a quien pidió que no le escriban.
4. Si no sabe responder o le piden una persona, te pasa la conversación y se pone en pausa. Te deja escrito qué busca el cliente, qué dijo ya y qué falta confirmar. La ves en **Hoy** y en **Conversaciones**, y te llega un aviso al celular. Vuelve cuando tú lo actives o después del tiempo que elijas.

El agente solo hace los pasos 2, 3 y 4 si los tienes encendidos en Creación.

### Dónde está cada cosa

| Módulo | Pantalla | Servidor |
|---|---|---|
| Acceso | `src/pantallas/Entrar.tsx` | `src/lib/sesion.ts`, `src/middleware.ts` |
| Creación del agente | `src/pantallas/Creacion.tsx`, `src/componentes/Filas.tsx` | `src/lib/agente.ts` (decide), `src/lib/hechos.ts` (comprueba), `src/lib/horario.ts`, `src/lib/ejemplos.ts` |
| Conocimiento | `src/pantallas/Conocimiento.tsx`, `src/componentes/TraerPagina.tsx`, `src/lib/leer.ts` | `src/lib/conocimiento.ts`, `src/lib/pagina.ts` |
| Chat de prueba y chat del cliente | `src/componentes/Charla.tsx`, `src/pantallas/Visita.tsx` | `src/pages/api/chat.ts`, `src/lib/modelo.ts`, `src/lib/permiso.ts` |
| Chat para tu página | `src/pantallas/Web.tsx`, `src/web/burbuja.js` | `src/pages/burbuja.js.ts`, `src/pages/chat.astro`, `src/lib/web.ts` |
| Recordatorios de citas | `src/pantallas/Recordatorios.tsx`, `src/lib/aviso-cita.ts` | `src/lib/recordatorios.ts`, `src/lib/correo.ts`, `src/pages/api/recordatorios.ts`, `vercel.json` |
| Seguridad y datos | `src/pantallas/Seguridad.tsx` | `src/lib/sesion.ts`, `src/lib/avisos.ts`, `src/lib/copia.ts` |
| Política de datos | `src/pantallas/Privacidad.tsx` | `src/lib/permiso.ts` |
| Los demás | `src/pantallas/` | `src/lib/datos.ts` |

Todo lo que guarda una pantalla pasa por `src/actions/index.ts`, que revisa los datos antes de escribirlos. La base de datos se elige en `src/lib/db.ts`: un archivo en tu computadora, Turso en Vercel.

## Por hacer, en este orden

| # | Módulo | Qué añade | Qué necesitas tú |
|---|---|---|---|
| 13 | WhatsApp | El agente responde en tu número. | Cuenta de Meta Business y un número |
| 14 | Google Calendar | Las citas se ven en los dos lados. | Cuenta de Google |
| 15 | Automatizaciones | Retomar a quien no respondió. Recordar citas también por WhatsApp. | Decidir las reglas |
| 16 | Equipo y varios negocios | Usuarios con permisos y una cuenta por negocio, como en Go High Level. | Hacerlo cuando haya un segundo usuario |

**Antes de atender clientes reales:** completa la lista «Antes del primer cliente real» del [README](README.md).
