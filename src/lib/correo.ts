// Manda correos desde la cuenta que el negocio ya usa: así el cliente reconoce quién le escribe, y si responde, llega a su bandeja.
import { lookup } from 'node:dns/promises';
import { createTransport } from 'nodemailer';
import { correr, una } from './db.ts';
import { esPrivada } from './pagina.ts';
import { GMAIL, type Buzon } from './tipos.ts';

type Cuenta = Buzon & { clave: string; puerto: number };
const cuenta = async (): Promise<Cuenta | undefined> => {
  const f = await una<{ clave: string }>("SELECT clave FROM conexiones WHERE nombre = 'correo'");
  return f && JSON.parse(f.clave);
};
// La contraseña nunca sale del servidor.
export async function leerBuzon(): Promise<Buzon | null> {
  const c = await cuenta();
  return c ? { correo: c.correo, servidor: c.servidor } : null;
}
export const olvidarBuzon = () => correr("DELETE FROM conexiones WHERE nombre = 'correo'");

async function conectar(c: Cuenta) {
  const comun = { auth: { user: c.correo, pass: c.clave }, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000, pool: true as const, maxConnections: 3, maxRequeues: 0 }; // sin reintentos por su cuenta: el cliente lo recibiría dos veces
  if (process.env.SMTP_PRUEBAS) return createTransport({ ...comun, host: '127.0.0.1', port: Number(process.env.SMTP_PRUEBAS), ignoreTLS: true });
  // El nombre del servidor lo escribe una persona: se conecta a la dirección ya revisada, nunca a una red privada, y siempre cifrado.
  const { address } = await lookup(c.servidor, { family: 4 });
  if (esPrivada(address)) throw Object.assign(new Error('privada'), { code: 'EDNS' });
  return createTransport({ ...comun, host: address, port: c.puerto, secure: c.puerto === 465, requireTLS: true, tls: { servername: c.servidor } });
}

type Fallo = { code?: string; responseCode?: number; response?: string };
// «todos»: el problema es de la cuenta, no de ese cliente. No tiene sentido seguir con los demás.
export function queFallo(error: unknown): { texto: string; todos: boolean } {
  const { code = '', responseCode = 0, response = '' } = (error ?? {}) as Fallo;
  if (code === 'EAUTH' || responseCode === 535) return { texto: 'Tu correo no aceptó la contraseña.', todos: true };
  if (/5\.4\.5|limit|quota|too many/i.test(response)) return { texto: 'Tu correo llegó al límite de envíos de hoy.', todos: true };
  if ((code === 'EENVELOPE' && (!responseCode || (responseCode >= 500 && !/5\.7\./.test(response)))) || /5\.1\./.test(response)) return { texto: 'La dirección del cliente no existe o está mal escrita.', todos: false };
  if (/^(EDNS|ENOTFOUND|EAI_AGAIN)$/.test(code)) return { texto: 'No encontramos el servidor de tu correo.', todos: true };
  if (responseCode) return { texto: `Tu correo no dejó enviarlo (código ${responseCode}).`, todos: false };
  return { texto: 'No se pudo conectar con tu correo.', todos: true };
}

const DE_MICROSOFT = /@(outlook|hotmail|live|msn)\.[a-z.]+$/i;
export async function guardarBuzon({ correo, clave, servidor }: Buzon & { clave: string }): Promise<Buzon | { error: string }> {
  if (DE_MICROSOFT.test(correo)) return { error: 'Outlook y Hotmail no permiten enviar así. Usa un Gmail o el correo de tu dominio.' };
  const gmail = servidor === GMAIL;
  if (gmail) clave = clave.replace(/\s/g, ''); // Google la muestra en cuatro grupos
  // Así tampoco queda guardada, por error, la contraseña con la que la persona entra a su cuenta.
  if (gmail && !/^[a-z]{16}$/i.test(clave)) return { error: 'Esa no es una contraseña de aplicación. Son 16 letras que te da Google, no la que usas para entrar.' };
  let ultimo: unknown;
  for (const puerto of [465, 587]) {
    try {
      const c = { correo, clave, servidor, puerto };
      const t = await conectar(c);
      try {
        await t.verify();
      } finally {
        t.close();
      }
      await correr("INSERT OR REPLACE INTO conexiones (nombre, clave) VALUES ('correo', ?)", JSON.stringify(c));
      return { correo, servidor };
    } catch (error) {
      ultimo = error;
      if (queFallo(error).texto !== 'No se pudo conectar con tu correo.') break; // con el otro puerto pasaría lo mismo
    }
  }
  const { texto } = queFallo(ultimo);
  return { error: `${texto} ${/contraseña/.test(texto) ? (gmail ? 'Crea otra en Google y cópiala completa.' : 'Revísala y vuelve a probar.') : gmail ? 'Vuelve a probar en un momento.' : 'Revisa el servidor con quien te vende el correo.'}` };
}

export interface Carta { para: string; nombre: string; asunto: string; texto: string }
// Abre la cuenta una vez y manda las que hagan falta. Hay que esperar a que termine: Vercel detiene todo al responder.
export async function abrirBuzon(remitente: string) {
  const c = await cuenta();
  if (!c) return;
  const t = await conectar(c);
  return {
    correo: c.correo,
    mandar: ({ para, nombre, asunto, texto }: Carta) =>
      t.sendMail({ from: { name: remitente, address: c.correo }, to: { name: nombre, address: para }, subject: asunto, text: texto, headers: { 'Auto-Submitted': 'auto-generated' }, disableFileAccess: true, disableUrlAccess: true }),
    cerrar: () => t.close(),
  };
}
