// Cuando el agente no puede contestar: queda anotado en Hoy y, si está activado, llega un aviso al celular.
import { randomBytes } from 'node:crypto';
import { correr, juntos, todas, una } from './db.ts';
import { ahora, sumarDias } from './fechas.ts';
import type { Falla } from './tipos.ts';

const CADA = 30 * 60_000;
const canal = async () => (await una<{ clave: string }>("SELECT clave FROM conexiones WHERE nombre = 'avisos'"))?.clave ?? '';
export const leerCanal = canal;
// El nombre del canal hace de contraseña: quien lo sepa puede leer los avisos. Por eso es largo y al azar, y los avisos no llevan datos de nadie.
export async function activarAvisos(si: boolean) {
  await juntos(["DELETE FROM conexiones WHERE nombre IN ('avisos', 'aviso_ultimo')"], ...(si ? [["INSERT INTO conexiones (nombre, clave) VALUES ('avisos', ?)", `kiubo-${randomBytes(9).toString('hex')}`] as [string, string]] : []));
  return canal();
}
const mandar = async (tema: string, texto: string) => {
  const r = await fetch(process.env.NTFY_URL || 'https://ntfy.sh', { method: 'POST', body: JSON.stringify({ topic: tema, title: 'Kiubo', message: texto }), signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`ntfy ${r.status}`);
};
export async function probarAviso() {
  const tema = await canal();
  if (tema) await mandar(tema, 'Este es un aviso de prueba. Así te llegarán.');
}
// Como mucho uno cada media hora: si algo se cae, no hace falta que suene con cada cliente.
export async function avisarAlCelular(texto: string) {
  try {
    const tema = await canal();
    const ya = Date.now();
    if (!tema || !(await una("INSERT INTO conexiones (nombre, clave) VALUES ('aviso_ultimo', ?) ON CONFLICT (nombre) DO UPDATE SET clave = excluded.clave WHERE CAST(conexiones.clave AS INTEGER) < ? RETURNING nombre", String(ya), ya - CADA))) return;
    await mandar(tema, texto);
  } catch (error) {
    console.error('Aviso al celular', error);
  }
}

export async function anotarFalla(conversacion: number, texto: string) {
  await juntos(
    ['DELETE FROM fallas WHERE momento < ?', sumarDias(ahora(), -30)],
    ['INSERT INTO fallas (momento, conversacion, texto) VALUES (?, ?, ?)', ahora(), conversacion, texto],
  ).catch((error) => console.error('Falla', error)); // si lo que falla es la base de datos, al menos sale el aviso
  await avisarAlCelular('El agente no pudo contestar a un cliente. Entra en Kiubo para ver qué pasó.');
}
export const listarFallas = () => todas<Falla>('SELECT * FROM fallas ORDER BY id DESC LIMIT 100');
export const olvidarFallas = () => correr('DELETE FROM fallas');
