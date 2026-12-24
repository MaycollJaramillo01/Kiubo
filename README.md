# Kiubo

Un agente de IA que atiende a tus clientes, y la plataforma para manejarlo: contactos, conversaciones, ventas y citas.

Qué hace cada módulo y qué sigue: [MODULOS.md](MODULOS.md).

## Empezar en tu computadora

Necesitas Node 24 o más nuevo.

1. Abre `.env`. Ahí está tu contraseña, en `CLAVE_ACCESO`. Cámbiala si quieres.
2. Ejecuta `npm install` la primera vez y luego `npm run dev`.
3. Entra en <http://localhost:4321>.
4. Crea una clave en <https://build.nvidia.com> y pégala en la plataforma: **Creación**, parte **Conexión**. También vale en `.env`, en `NVIDIA_API_KEY`; si están las dos, manda la de la pantalla.

Si cambias `.env`, detén la plataforma y vuelve a iniciarla.

## Publicarla en internet

Sirve cualquier servidor con Node 24 que tenga **disco permanente** y **HTTPS**. Sin HTTPS no podrás entrar: el navegador no guarda la sesión.

1. Sube el proyecto **sin** `.env`, `datos`, `node_modules` ni `dist`.
2. Escribe en el servidor las mismas variables que hay en `.env.example`, y además:
   - `HOST=0.0.0.0`
   - `BASE_DE_DATOS` con una ruta dentro del disco permanente, por ejemplo `/datos/plataforma.db`
3. Instala y prepara: `npm ci` y después `npm run build`.
4. Inicia: `npm start`. Usa el puerto de la variable `PORT`, o el 4321.

Un alojamiento que borra los archivos en cada publicación, o que solo ofrece funciones sueltas, no sirve: perderías los datos.

## Copia de seguridad

Todo está en `datos/plataforma.db`. Detén la plataforma y copia la carpeta `datos`. La copia puede incluir tu clave de NVIDIA: no la compartas.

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
