import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { correr, juntos, una } from './db.ts';

export const GALLETA = 'sesion';
export const DURACION = 60 * 60 * 24 * 30; // 30 días, en segundos
const huella = (t: string) => createHash('sha256').update(t).digest();

export const hayClaveDeAcceso = () => !!process.env.CLAVE_ACCESO;

// ponytail: el límite es global. Pasarlo a uno por IP si hay más de un usuario.
const VENTANA = 15 * 60_000;

export async function entrar(clave: string): Promise<{ ficha: string } | { error: string }> {
  if (!hayClaveDeAcceso()) return { error: 'Falta CLAVE_ACCESO en la configuración del servidor.' };
  const ya = Date.now();
  // El intento se anota antes de mirar la contraseña: probar muchas a la vez no se salta el límite.
  const [, { filas }] = await juntos(
    ['DELETE FROM intentos WHERE momento < ?', ya - VENTANA],
    ['INSERT INTO intentos (momento) SELECT ? WHERE (SELECT COUNT(*) FROM intentos) < 10 RETURNING momento', ya],
  );
  if (!filas.length) return { error: 'Demasiados intentos. Espera 15 minutos y vuelve a probar.' };
  if (!timingSafeEqual(huella(clave), huella(process.env.CLAVE_ACCESO!))) return { error: 'La contraseña no es correcta.' };
  const ficha = randomBytes(32).toString('base64url');
  await juntos(
    ['DELETE FROM intentos'],
    ['DELETE FROM sesiones WHERE expira < ?', ya],
    ['INSERT INTO sesiones (huella, expira) VALUES (?, ?)', huella(ficha).toString('hex'), ya + DURACION * 1000],
  );
  return { ficha };
}
export const sesionValida = async (ficha?: string) =>
  !!ficha && !!(await una('SELECT 1 FROM sesiones WHERE huella = ? AND expira > ?', huella(ficha).toString('hex'), Date.now()));
export const salir = async (ficha?: string) => {
  if (ficha) await correr('DELETE FROM sesiones WHERE huella = ?', huella(ficha).toString('hex'));
};
