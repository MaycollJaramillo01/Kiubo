import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { correr, juntos, una } from './db.ts';

export const GALLETA = 'sesion';
export const DURACION = 60 * 60 * 24 * 30; // 30 días, en segundos
const huella = (t: string) => createHash('sha256').update(t).digest();

// La contraseña se crea en pantalla la primera vez y se guarda cifrada, sin forma de leerla.
// Si CLAVE_ACCESO está en la configuración, manda esa: sirve también para volver a entrar si se olvida.
const cifrar = (clave: string, sal: string) => scryptSync(clave.normalize('NFC'), sal, 32).toString('hex');
const guardada = async () => (await una<{ clave: string }>("SELECT clave FROM conexiones WHERE nombre = 'acceso'"))?.clave;
export const hayClaveDeAcceso = async () => !!(process.env.CLAVE_ACCESO || (await guardada()));

// Solo vale una vez: si dos personas llegan a la vez, gana la primera.
export async function estrenar(clave: string): Promise<{ ficha: string } | { error: string }> {
  const sal = randomBytes(16).toString('hex');
  const creada = !process.env.CLAVE_ACCESO && (await una("INSERT OR IGNORE INTO conexiones (nombre, clave) VALUES ('acceso', ?) RETURNING nombre", `${sal}:${cifrar(clave, sal)}`));
  return creada ? { ficha: await abrirSesion() } : { error: 'Ya hay una contraseña. Recarga la página y entra con ella.' };
}

// ponytail: el límite es global. Pasarlo a uno por IP si hay más de un usuario.
const VENTANA = 15 * 60_000;

export async function entrar(clave: string): Promise<{ ficha: string } | { error: string }> {
  const deConfiguracion = process.env.CLAVE_ACCESO;
  const [sal, hash] = (deConfiguracion ? '' : ((await guardada()) ?? '')).split(':');
  if (!deConfiguracion && !hash) return { error: 'Todavía no hay contraseña. Recarga la página para crearla.' };
  const ya = Date.now();
  // El intento se anota antes de mirar la contraseña: probar muchas a la vez no se salta el límite.
  const [, { filas }] = await juntos(
    ['DELETE FROM intentos WHERE momento < ?', ya - VENTANA],
    ['INSERT INTO intentos (momento) SELECT ? WHERE (SELECT COUNT(*) FROM intentos) < 10 RETURNING momento', ya],
  );
  if (!filas.length) return { error: 'Demasiados intentos. Espera 15 minutos y vuelve a probar.' };
  const bien = deConfiguracion ? timingSafeEqual(huella(clave), huella(deConfiguracion)) : timingSafeEqual(huella(cifrar(clave, sal)), huella(hash));
  if (!bien) return { error: 'La contraseña no es correcta.' };
  await correr('DELETE FROM intentos');
  return { ficha: await abrirSesion() };
}
async function abrirSesion() {
  const ya = Date.now();
  const ficha = randomBytes(32).toString('base64url');
  await juntos(
    ['DELETE FROM sesiones WHERE expira < ?', ya],
    ['INSERT INTO sesiones (huella, expira) VALUES (?, ?)', huella(ficha).toString('hex'), ya + DURACION * 1000],
  );
  return ficha;
}
export const sesionValida = async (ficha?: string) =>
  !!ficha && !!(await una('SELECT 1 FROM sesiones WHERE huella = ? AND expira > ?', huella(ficha).toString('hex'), Date.now()));
export const salir = async (ficha?: string) => {
  if (ficha) await correr('DELETE FROM sesiones WHERE huella = ?', huella(ficha).toString('hex'));
};
