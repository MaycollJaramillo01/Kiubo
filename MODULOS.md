# Kiubo, por módulos

Es una versión básica de Go High Level para una sola persona: gestionas contactos, conversaciones, ventas y citas, y un agente de IA atiende por ti.

Los módulos 1 a 8 ya funcionan. Los del 9 en adelante son el plan para seguir.

## Hechos

| # | Módulo | Qué hace | Pantalla |
|---|---|---|---|
| 1 | Acceso | Una contraseña abre la plataforma. Se crea en pantalla la primera vez. La sesión dura 30 días. Tras 10 fallos hay que esperar 15 minutos. | `/entrar` |
| 2 | Creación del agente | Seis partes, explicadas abajo: quién es, conversación, datos que pide, situaciones, citas y equipo, y conexión. Se puede empezar con un ejemplo de siete tipos de negocio. | `/agente` |
| 3 | Conocimiento | Cinco preguntas sencillas que se responden ahí mismo (precios, horario, ubicación, pagos y cambios) y los temas que quieras añadir. También trae texto de un archivo `.txt` o `.md`. | `/conocimiento` |
| 4 | Chat de prueba | Le escribes como cliente y responde por partes. | `/agente`, a la derecha |
| 5 | Conversaciones | Todo lo que se habló. Puedes tomar una conversación y devolvérsela al agente. | `/conversaciones` |
| 6 | Contactos | Crear, editar, buscar, etiquetas y notas. | `/contactos` |
| 7 | Embudo de ventas | Nuevo, contactado, propuesta y ganado. Se mueve arrastrando o desde el menú. | `/embudo` |
| 8 | Calendario | Citas por semana. Avisa si dos se cruzan. | `/calendario` |

### Las seis partes de la creación

| Parte | Qué decides | Enlace directo |
|---|---|---|
| Quién es | Nombre, qué hace tu negocio, qué quieres que consiga, tono, trato (tú, usted o vos), largo de las respuestas y emojis. | `/agente` |
| Conversación | El saludo, los pasos en orden y respuestas de ejemplo para que copie tu forma de hablar. | `/agente?parte=conversacion` |
| Datos que pide | Teléfono, correo y tus propias preguntas; cuáles son necesarias y en qué momento las hace. | `/agente?parte=datos` |
| Situaciones | «Si el cliente… el agente…», más lo que siempre hace y lo que nunca hace. | `/agente?parte=situaciones` |
| Citas y equipo | Horario de cada día, duración y anticipación de las citas, y cuándo te pasa la conversación. | `/agente?parte=equipo` |
| Conexión | La clave de NVIDIA. Se comprueba antes de guardarla y no se vuelve a mostrar completa. | `/agente?parte=conexion` |

La pantalla **Hoy** (`/`) junta lo pendiente: quién espera respuesta, las próximas citas y el embudo.

### Cómo se conectan

1. Un cliente escribe. El agente lee su **Creación** y **Conocimiento** y responde.
   Si algo no está escrito, dice que no tiene ese dato: no contesta ni que sí ni que no.
   Si NVIDIA está saturada, espera y reintenta hasta 40 segundos antes de avisar.
2. Si la persona dice su nombre, el agente la guarda en **Contactos**. Las respuestas a tus preguntas quedan en las notas. Si cuenta qué busca, abre una oportunidad en **Embudo**, en «Nuevo».
   Solo guarda datos que el cliente haya escrito.
3. Si pide una cita, la reserva en **Calendario**, solo en horas libres, dentro de tu horario y cuando ya tiene los datos necesarios. Queda «Por confirmar» hasta que la revises. Si el día o la hora no se puede, propone otro y espera el sí: no reserva nada que el cliente no haya elegido.
4. Si no sabe responder o le piden una persona, te pasa la conversación y se pone en pausa. La ves en **Hoy** y en **Conversaciones**.

El agente solo hace los pasos 2, 3 y 4 si los tienes encendidos en Creación.

### Dónde está cada cosa

| Módulo | Pantalla | Servidor |
|---|---|---|
| Acceso | `src/pantallas/Entrar.tsx` | `src/lib/sesion.ts`, `src/middleware.ts` |
| Creación del agente | `src/pantallas/Creacion.tsx`, `src/componentes/Filas.tsx` | `src/lib/agente.ts`, `src/lib/horario.ts`, `src/lib/ejemplos.ts` |
| Conocimiento | `src/pantallas/Conocimiento.tsx` | `src/lib/conocimiento.ts` |
| Chat de prueba | `src/componentes/ChatPrueba.tsx` | `src/pages/api/chat.ts`, `src/lib/nvidia.ts` |
| Los demás | `src/pantallas/` | `src/lib/datos.ts` |

Todo lo que guarda una pantalla pasa por `src/actions/index.ts`, que revisa los datos antes de escribirlos. La base de datos se elige en `src/lib/db.ts`: un archivo en tu computadora, Turso en Vercel.

## Por hacer, en este orden

| # | Módulo | Qué añade | Qué necesitas tú |
|---|---|---|---|
| 9 | Chat para tu web | Una burbuja de chat que se pega en cualquier página. Es el canal más fácil para atender clientes reales. | La web donde irá |
| 10 | WhatsApp | El agente responde en tu número. | Cuenta de Meta Business y un número |
| 11 | Avisos | Un mensaje cuando alguien espera tu respuesta o hay una cita nueva. | Elegir correo o WhatsApp |
| 12 | Google Calendar | Las citas se ven en los dos lados. | Cuenta de Google |
| 13 | Conocimiento desde PDF y páginas web | Subir documentos y leer enlaces. | Tus documentos |
| 14 | Automatizaciones | Recordar una cita, retomar a quien no respondió. | Decidir las reglas |
| 15 | Equipo y varios negocios | Usuarios con permisos y una cuenta por negocio, como en Go High Level. | Hacerlo cuando haya un segundo usuario |

**Antes del 9 o el 10:** el acceso gratuito de NVIDIA es de prueba. Para atender clientes reales, revisa sus condiciones o contrata un plan. Se cambia en `src/lib/nvidia.ts`; el resto no se toca.
