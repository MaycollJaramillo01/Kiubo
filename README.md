# Kiubo

Un agente de IA que atiende a tus clientes, y la plataforma para manejarlo: contactos, conversaciones, ventas y citas.

Qué hace cada módulo y qué sigue: [MODULOS.md](MODULOS.md).

## Empezar en tu computadora

Necesitas Node 24 o más nuevo.

1. Copia `.env.example` como `.env`.
2. Ejecuta `npm install` la primera vez y luego `npm run dev`.
3. Entra en <http://localhost:4321>. La primera vez te pide crear tu contraseña.
4. Crea una clave en <https://build.nvidia.com> y pégala en la plataforma: **Creación**, parte **Conexión**. También vale en `.env`, en `NVIDIA_API_KEY`; si están las dos, manda la de la pantalla.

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
6. Pega tu clave de NVIDIA en **Creación**, parte **Conexión**.

Si olvidas la contraseña, añade la variable `CLAVE_ACCESO` con una nueva y vuelve a publicar: esa manda sobre la que creaste.

Cada vez que subas cambios a `main`, Vercel publica la versión nueva. La base de tu computadora y la de internet son distintas: lo que escribas en una no aparece en la otra.

También funciona en cualquier servidor con Node 24, disco permanente y HTTPS: `npm ci`, `npm run build` y `npm start`, con `HOST=0.0.0.0` y las variables de `.env.example`.

## Copia de seguridad

En tu computadora, todo está en `datos/plataforma.db`. Detén la plataforma y copia la carpeta `datos`. En Vercel, las copias se hacen desde el panel de Turso. Cualquiera de las dos puede incluir tu clave de NVIDIA: no las compartas.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Trabajar en tu computadora |
| `npm run build` | Revisar y preparar la versión para publicar |
| `npm start` | Iniciar la versión preparada |
| `npm run pruebas` | Comprobar agente, citas, conocimiento y acceso sin gastar solicitudes de NVIDIA |
| `npm run tema` | Aplicar cambios de color o letra hechos en `src/tema/origen/cluster.ts` |

## Cambiar de modelo

Escribe otro nombre en `NVIDIA_MODEL`. El que viene puesto es rápido y sirve para preguntas básicas.
