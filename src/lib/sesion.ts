import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { correr, una } from './db.ts';

export const GALLETA = 'sesion';
export const DURACION = 60 * 60 * 24 * 30; // 30 días, en segundos
const huella = (t: string) => createHash('sha256').update(t).digest();

export const hayClaveDeAcceso = () => !!process.env.CLAVE_ACCESO;

// ponytail: el límite es global y vive en memoria. Pasarlo a uno por IP si hay más de un usuario.
const VENTANA = 15 * 60_000;
let fallos: number[] = [];

export function entrar(clave: string): { ficha: string } | { error: string } {
  if (!hayClaveDeAcceso()) return { error: 'Falta CLAVE_ACCESO en el archivo .env.' };
  fallos = fallos.filter((t) => Date.now() - t < VENTANA);
  if (fallos.length >= 10) return { error: 'Demasiados intentos. Espera 15 minutos y vuelve a probar.' };
  if (!timingSafeEqual(huella(clave), huella(process.env.CLAVE_ACCESO!))) {
    fallos.push(Date.now());
    return { error: 'La contraseña no es correcta.' };
  }
  fallos = [];
  const ficha = randomBytes(32).toString('base64url');
  correr('DELETE FROM sesiones WHERE expira < ?', Date.now());
  correr('INSERT INTO sesiones (huella, expira) VALUES (?, ?)', huella(ficha).toString('hex'), Date.now() + DURACION * 1000);
  return { ficha };
}
export const sesionValida = (ficha?: string) =>
  !!ficha && !!una('SELECT 1 FROM sesiones WHERE huella = ? AND expira > ?', huella(ficha).toString('hex'), Date.now());
export const salir = (ficha?: string) => ficha && correr('DELETE FROM sesiones WHERE huella = ?', huella(ficha).toString('hex'));
