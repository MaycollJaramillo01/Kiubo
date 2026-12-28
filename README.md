# Kiubo

Un agente de IA que atiende a tus clientes desde tu página web, y la plataforma para manejarlo: contactos, conversaciones, ventas y citas.

Qué hace cada módulo y qué sigue: [MODULOS.md](MODULOS.md).

## Empezar en tu computadora

Necesitas Node 24 o más nuevo.

1. Copia `.env.example` como `.env`.
2. Ejecuta `npm install` la primera vez y luego `npm run dev`.
3. Entra en <http://localhost:4321>. La primera vez te pide crear tu contraseña.
4. En **Creación**, parte **Conexión**, elige el modelo de IA y pega su clave. Para probar sin pagar sirve la de NVIDIA (<https://build.nvidia.com>). También vale en `.env`, en `NVIDIA_API_KEY`; si están las dos, manda la de la pantalla.

Si cambias `.env`, detén la plataforma y vuelve a iniciarla.

## Publicarla en Vercel

Vercel borra los archivos después de cada uso, así que allí los datos se guardan en **Turso**, una base SQLite en internet.

1. En Vercel, importa este repositorio. No cambies nada de la configuración que propone.
2. En **Storage**, crea una base de **Turso** y conéctala al proyecto. Vercel añade solo `TURSO_DATABASE_URL` y `TURSO_AUTH_TOKEN`.
3. En **Settings → Environment Variables**, añade:
   - `ZONA_HORARIA`: `America/Bogota`
   - `MONEDA`: `COP`
4. En **Deployments**, vuelve a publicar para que tome las variables.
5. Abre la página enseguida y **crea tu contraseña**: mientras no exista, puede crearla cualquiera que llegue.
6. Elige el modelo de IA y pega su clave en **Creación**, parte **Conexión**.

### Antes del primer cliente real

- [ ] Cambia el modelo a Claude o GPT, con saldo. El de NVIDIA es solo para probar.
- [ ] Pon un tope de gasto al mes en la página de quien te da el modelo.
- [ ] Completa quién responde por los datos en **Creación**, parte **Permiso y límites**, y pide a un abogado que revise el texto.
- [ ] Activa el segundo paso para entrar y los avisos al celular en **Seguridad y datos**.
- [ ] Pasa a Vercel Pro: el plan gratuito no permite uso comercial.

### Poner el chat en tu página

1. En **Chat para tu página**, enciende el chat y guarda.
2. Copia la línea que aparece y pégala en tu página, justo antes de `</body>`. Hazlo desde tu Kiubo publicado: la de tu computadora solo funciona ahí.
3. Si no tienes página, comparte el enlace que termina en `/chat`.

Si cambias el color o el texto, se actualiza solo en unos minutos. Si tu sitio limita qué código puede cargar (CSP), permite la dirección de tu Kiubo en `script-src` y `frame-src`.

### Recordar las citas por correo

1. En **Recordatorios**, conecta el correo de tu negocio. Con Gmail se usa una «contraseña de aplicación»: son 16 letras que da Google y la pantalla explica cómo sacarlas. Mejor una cuenta que sea solo del negocio.
2. Escribe el nombre de tu negocio y dónde es la cita, envíate una prueba, enciende los recordatorios y guarda.

Salen solos una vez al día, entre las 7 y las 8 de la mañana en Colombia. La hora está en `vercel.json`, escrita en hora universal (`12` son las 7 en Colombia); si la cambias, que caiga entre las 5 de la mañana y las 8 de la noche de tu zona. Gmail deja enviar unos 500 correos al día.

En otro servidor, programa que alguien abra `/api/recordatorios` cada mañana. No necesita clave: no muestra nada y solo hace algo la primera vez del día. En tu computadora se envían con el botón **Enviar ahora**.

### Si no puedes entrar

- **Olvidaste la contraseña:** añade la variable `CLAVE_ACCESO` con una nueva y vuelve a publicar. Esa manda sobre la que creaste.
- **Perdiste el celular del segundo paso:** entra con uno de los códigos que guardaste. Si no los tienes, añade la variable `SIN_SEGUNDO_PASO` con el valor `1`, vuelve a publicar, entra y quita el segundo paso. Después borra la variable.

Cada vez que subas cambios a `main`, Vercel publica la versión nueva. La base de tu computadora y la de internet son distintas: lo que escribas en una no aparece en la otra.

También funciona en cualquier servidor con Node 24, disco permanente y HTTPS: `npm ci`, `npm run build` y `npm start`, con `HOST=0.0.0.0` y las variables de `.env.example`.

## Copia de seguridad

En **Seguridad y datos** puedes descargar todo en un archivo, o los contactos, las conversaciones y las citas para Excel. No trae claves ni contraseñas, pero sí datos personales de tus clientes: guárdala en un lugar seguro. **Hoy** te lo recuerda cada semana.

El archivo sirve para no perder la información; todavía no hay un botón para volver a cargarlo. Para recuperar la base entera, en Vercel usa las copias del panel de Turso, y en tu computadora copia la carpeta `datos` con la plataforma detenida. Esas dos sí incluyen tus claves: no las compartas.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Trabajar en tu computadora |
| `npm run build` | Revisar y preparar la versión para publicar |
| `npm start` | Iniciar la versión preparada |
| `npm run pruebas` | Comprobar agente, citas, recordatorios, chat público, permisos, límites, copias y acceso sin gastar en el modelo de IA |
| `npm run tema` | Aplicar cambios de color o letra hechos en `src/tema/origen/cluster.ts` |

## Cambiar de modelo

En **Creación**, parte **Conexión**: Claude Haiku 5.5, GPT-6 Luna o Nemotron de NVIDIA. Cada uno guarda su clave, así que puedes ir y volver. Los nombres exactos están en `src/lib/modelo.ts`; el de NVIDIA también se cambia con `NVIDIA_MODEL`.
