// Avisos al celular, si están activados: alguien te espera, hay una cita nueva o el agente no puede contestar. Las fallas quedan además en Hoy.
import { randomBytes } from 'node:crypto';
import { correr, juntos, todas, una } from './db.ts';
import { ahora, sumarDias } from './fechas.ts';
import type { Falla } from './tipos.ts';

const canal = async () => (await una<{ clave: string }>("SELECT clave FROM conexiones WHERE nombre = 'avisos'"))?.clave ?? '';
export const leerCanal = canal;
// El nombre del canal hace de contraseña: quien lo sepa puede leer los avisos. Por eso es largo y al azar, y los avisos no llevan datos de nadie.
export async function activarAvisos(si: boolean) {
  await juntos(["DELETE FROM conexiones WHERE nombre = 'avisos' OR nombre GLOB 'aviso_*'"], ...(si ? [["INSERT INTO conexiones (nombre, clave) VALUES ('avisos', ?)", `kiubo-${randomBytes(9).toString('hex')}`] as [string, string]] : []));
  return canal();
}
// Al tocar el aviso se abre esa pantalla. Vercel dice cuál es la dirección; en tu computadora no hay.
const mandar = async (tema: string, texto: string, ruta = '/') => {
  const sitio = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const r = await fetch(process.env.NTFY_URL || 'https://ntfy.sh', { method: 'POST', body: JSON.stringify({ topic: tema, title: 'Kiubo', message: texto, ...(sitio && { click: `https://${sitio}${ruta}` }) }), signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`ntfy ${r.status}`);
};
export async function probarAviso() {
  const tema = await canal();
  if (tema) await mandar(tema, 'Este es un aviso de prueba. Así te llegarán.');
}
// Los de la misma «clase» no se repiten antes de esos minutos: si algo se cae, no hace falta que suene con cada cliente.
export async function avisarAlCelular(texto: string, { clase = 'falla', minutos = 30, ruta = '/' } = {}) {
  try {
    const tema = await canal();
    const ya = Date.now();
    if (!tema) return;
    await correr("DELETE FROM conexiones WHERE nombre GLOB 'aviso_*' AND CAST(clave AS INTEGER) < ?", ya - 86_400_000);
    if (!(await una('INSERT INTO conexiones (nombre, clave) VALUES (?, ?) ON CONFLICT (nombre) DO UPDATE SET clave = excluded.clave WHERE CAST(conexiones.clave AS INTEGER) < ? RETURNING nombre', `aviso_${clase}`, String(ya), ya - minutos * 60_000))) return;
    await mandar(tema, texto, ruta);
  } catch (error) {
    console.error('Aviso al celular', error);
  }
}

export const avisarQueEspera = (conversacion: number) =>
  avisarAlCelular('Un cliente espera tu respuesta.', { clase: `v${conversacion}`, minutos: 10, ruta: `/conversaciones?id=${conversacion}` });

export async function anotarFalla(conversacion: number, texto: string) {
  await juntos(
    ['DELETE FROM fallas WHERE momento < ?', sumarDias(ahora(), -30)],
    ['INSERT INTO fallas (momento, conversacion, texto) VALUES (?, ?, ?)', ahora(), conversacion, texto],
  ).catch((error) => console.error('Falla', error)); // si lo que falla es la base de datos, al menos sale el aviso
  await avisarAlCelular('El agente no pudo contestar a un cliente. Entra en Kiubo para ver qué pasó.');
}
export const listarFallas = () => todas<Falla>('SELECT * FROM fallas ORDER BY id DESC LIMIT 100');
export const olvidarFallas = () => correr('DELETE FROM fallas');
