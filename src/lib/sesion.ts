import { createHash, createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import { renderSVG } from 'uqr';
import { correr, juntos, todas, una } from './db.ts';
import { ahora } from './fechas.ts';
import type { Acceso } from './tipos.ts';

export const GALLETA = 'sesion';
export const DURACION = 60 * 60 * 24 * 30; // 30 días, en segundos
const resumen = (t: string) => createHash('sha256').update(t).digest();
export const huella = (t: string) => resumen(t).toString('hex');
const iguales = (a: string, b: string) => timingSafeEqual(resumen(a), resumen(b));

// La contraseña se crea en pantalla la primera vez y se guarda cifrada, sin forma de leerla.
// Si CLAVE_ACCESO está en la configuración, manda esa: sirve también para volver a entrar si se olvida.
const cifrar = (clave: string, sal: string) => scryptSync(clave.normalize('NFC'), sal, 32).toString('hex');
const conSal = (clave: string, sal = randomBytes(16).toString('hex')) => `${sal}:${cifrar(clave, sal)}`;
const leer = async (nombre: string) => (await una<{ clave: string }>('SELECT clave FROM conexiones WHERE nombre = ?', nombre))?.clave;
export const hayClaveDeAcceso = async () => !!(process.env.CLAVE_ACCESO || (await leer('acceso')));

type Entrada = { ficha: string } | { error: string } | { pideCodigo: true };

// Solo vale una vez: si dos personas llegan a la vez, gana la primera.
export async function estrenar(clave: string, _codigo = '', navegador = ''): Promise<Entrada> {
  const creada = !process.env.CLAVE_ACCESO && (await una("INSERT OR IGNORE INTO conexiones (nombre, clave) VALUES ('acceso', ?) RETURNING nombre", conSal(clave)));
  return creada ? { ficha: await abrirSesion(navegador) } : { error: 'Ya hay una contraseña. Recarga la página y entra con ella.' };
}

// ponytail: el límite es global. Pasarlo a uno por IP si hay más de un usuario.
const VENTANA = 15 * 60_000;
const DEMASIADOS = 'Demasiados intentos. Espera 15 minutos y vuelve a probar.';
// El intento se anota antes de mirar la contraseña o el código: probar muchos a la vez no se salta el límite.
async function puedeIntentar() {
  const ya = Date.now();
  const [, { filas }] = await juntos(
    ['DELETE FROM intentos WHERE momento < ?', ya - VENTANA],
    ['INSERT INTO intentos (momento) SELECT ? WHERE (SELECT COUNT(*) FROM intentos) < 10 RETURNING momento', ya],
  );
  return filas.length > 0;
}

// Freno del chat público. Es amplio porque en los celulares muchas personas salen a internet por la misma dirección.
// ponytail: probando todas las direcciones se puede dar la vuelta a una huella. Dura minutos; añadirle una sal si se guardara más.
// De cada visita solo queda la huella de su dirección. Pasados diez minutos, la siguiente visita la borra.
const RATO = 10 * 60_000;
export async function vaMuyRapido(direccion: string, nueva: boolean) {
  const ya = Date.now();
  const suya = huella(direccion);
  const [, , { filas }] = await juntos(
    ['DELETE FROM visitas WHERE momento < ?', ya - RATO],
    ['INSERT INTO visitas (huella, nueva, momento) VALUES (?, ?, ?)', suya, Number(nueva), ya],
    ['SELECT COUNT(*) AS mensajes, SUM(nueva) AS nuevas FROM visitas WHERE huella = ?', suya],
  );
  const { mensajes, nuevas } = filas[0] as { mensajes: number; nuevas: number };
  return mensajes > 80 || nuevas > 20;
}

async function esLaClave(clave: string) {
  if (process.env.CLAVE_ACCESO) return iguales(clave, process.env.CLAVE_ACCESO);
  const [sal, hash] = ((await leer('acceso')) ?? '').split(':');
  return !!hash && iguales(cifrar(clave, sal), hash);
}
// Al cambiarla se cierran las demás sesiones: si alguien había entrado, se queda fuera.
export async function cambiarClave(actual: string, nueva: string, ficha?: string): Promise<{ error: string } | undefined> {
  if (process.env.CLAVE_ACCESO) return { error: 'Tu contraseña está escrita en la configuración del servidor. Cámbiala allí.' };
  if (!(await puedeIntentar())) return { error: DEMASIADOS };
  if (!(await esLaClave(actual))) return { error: 'La contraseña actual no es correcta.' };
  await juntos(["UPDATE conexiones SET clave = ? WHERE nombre = 'acceso'", conSal(nueva)], ['DELETE FROM intentos']);
  await cerrarLosDemas(ficha);
}

export async function entrar(clave: string, codigo = '', navegador = ''): Promise<Entrada> {
  if (!(await hayClaveDeAcceso())) return { error: 'Todavía no hay contraseña. Recarga la página para crearla.' };
  if (!(await puedeIntentar())) return { error: DEMASIADOS };
  if (!(await esLaClave(clave))) return { error: 'La contraseña no es correcta.' };
  if (await pideSegundo()) {
    if (!codigo) return { pideCodigo: true };
    if (!(await codigoVale(codigo))) return { error: 'Ese código no es correcto o ya se usó. Espera al siguiente.' };
  }
  await correr('DELETE FROM intentos');
  return { ficha: await abrirSesion(navegador) };
}

// ---------- Segundo paso: los códigos de seis cifras de Google Authenticator y similares (RFC 6238)
const LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const enLetras = (b: Buffer) => [...b].map((x) => x.toString(2).padStart(8, '0')).join('').match(/.{5}/g)!.map((x) => LETRAS[parseInt(x, 2)]).join('');
export function codigoDe(secreto: string, turno: number) {
  const n = Buffer.alloc(8);
  n.writeBigUInt64BE(BigInt(turno));
  const h = createHmac('sha1', Buffer.from(secreto, 'hex')).update(n).digest();
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
export const turnoDe = (ms: number) => Math.floor(ms / 30_000);
// Vale también el anterior y el siguiente, por si el reloj del celular va un poco mal.
const acierta = (secreto: string, codigo: string) => [0, -1, 1].map((d) => turnoDe(Date.now()) + d).find((t) => iguales(codigoDe(secreto, t), codigo));
const quitarEspacios = (t: string) => t.replace(/[\s-]/g, '').toUpperCase();

export const haySegundo = async () => !!(await leer('segundo'));
// SIN_SEGUNDO_PASO=1 en la configuración del servidor lo salta: es la salida si se pierden el celular y los códigos.
const pideSegundo = async () => !process.env.SIN_SEGUNDO_PASO && (await haySegundo());

async function codigoVale(escrito: string) {
  const codigo = quitarEspacios(escrito);
  const secreto = (await leer('segundo')) ?? '';
  const turno = acierta(secreto, codigo);
  // Cada código sirve una sola vez, aunque lleguen dos a la vez.
  if (turno !== undefined)
    return !!(await una("INSERT INTO conexiones (nombre, clave) VALUES ('segundo_ultimo', ?) ON CONFLICT (nombre) DO UPDATE SET clave = excluded.clave WHERE CAST(conexiones.clave AS INTEGER) < ? RETURNING nombre", String(turno), turno));
  const guardados = await leer('recuperacion');
  const quedan = (JSON.parse(guardados ?? '[]') as string[]).filter((h) => h !== huella(codigo));
  if (!guardados || JSON.stringify(quedan) === guardados) return false;
  return !!(await una("UPDATE conexiones SET clave = ? WHERE nombre = 'recuperacion' AND clave = ? RETURNING nombre", JSON.stringify(quedan), guardados));
}
// No se enciende hasta comprobar que la aplicación da el código correcto.
export async function prepararSegundo() {
  if (await haySegundo()) return;
  const secreto = randomBytes(20);
  await correr("INSERT OR REPLACE INTO conexiones (nombre, clave) VALUES ('segundo_pendiente', ?)", secreto.toString('hex'));
  const letras = enLetras(secreto);
  return { letras: letras.match(/.{4}/g)!.join(' '), qr: `data:image/svg+xml,${encodeURIComponent(renderSVG(`otpauth://totp/Kiubo?secret=${letras}&issuer=Kiubo`, { border: 2 }))}` };
}
export async function activarSegundo(escrito: string): Promise<{ codigos: string[] } | { error: string }> {
  const secreto = await leer('segundo_pendiente');
  if (!secreto) return { error: 'Empieza otra vez: ese código QR ya no sirve.' };
  if (!(await puedeIntentar())) return { error: DEMASIADOS };
  const turno = acierta(secreto, quitarEspacios(escrito));
  if (turno === undefined) return { error: 'Ese código no es. Escribe el que ves ahora en la aplicación.' };
  const codigos = Array.from({ length: 8 }, () => Array.from({ length: 10 }, () => LETRAS[randomInt(32)]).join(''));
  await juntos(
    ["INSERT OR REPLACE INTO conexiones (nombre, clave) VALUES ('segundo', ?)", secreto],
    ["INSERT OR REPLACE INTO conexiones (nombre, clave) VALUES ('segundo_ultimo', ?)", String(turno)],
    ["INSERT OR REPLACE INTO conexiones (nombre, clave) VALUES ('recuperacion', ?)", JSON.stringify(codigos.map((c) => huella(c)))],
    ["DELETE FROM conexiones WHERE nombre = 'segundo_pendiente'"],
    ['DELETE FROM intentos'],
  );
  return { codigos: codigos.map((c) => `${c.slice(0, 5)}-${c.slice(5)}`) };
}
export async function quitarSegundo(escrito: string): Promise<{ error: string } | undefined> {
  if (!(await puedeIntentar())) return { error: DEMASIADOS };
  if (!(await codigoVale(escrito))) return { error: 'Ese código no es correcto o ya se usó. Espera al siguiente.' };
  await juntos(["DELETE FROM conexiones WHERE nombre IN ('segundo', 'segundo_ultimo', 'recuperacion')"], ['DELETE FROM intentos']);
}

// ---------- Sesiones
const equipoDe = (n: string) => {
  const cual = (lista: [RegExp, string][], otro: string) => lista.find(([r]) => r.test(n))?.[1] ?? otro;
  return `${cual([[/Edg/, 'Edge'], [/OPR/, 'Opera'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']], 'Navegador')} en ${cual([[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/Mac/, 'Mac'], [/Linux/, 'Linux']], 'otro equipo')}`;
};
async function abrirSesion(navegador: string) {
  const ya = Date.now();
  const ficha = randomBytes(32).toString('base64url');
  await juntos(
    ['DELETE FROM accesos WHERE expira < ?', ya],
    ['INSERT INTO accesos (huella, expira, abierta, equipo) VALUES (?, ?, ?, ?)', huella(ficha), ya + DURACION * 1000, ahora(), equipoDe(navegador)],
  );
  return ficha;
}
export const sesionValida = async (ficha?: string) =>
  !!ficha && !!(await una('SELECT 1 FROM accesos WHERE huella = ? AND expira > ?', huella(ficha), Date.now()));
export const salir = async (ficha?: string) => {
  if (ficha) await correr('DELETE FROM accesos WHERE huella = ?', huella(ficha));
};
export const listarAccesos = async (ficha = '') =>
  (await todas<Omit<Acceso, 'esta'> & { esta: number }>('SELECT id, abierta, equipo, huella = ? AS esta FROM accesos WHERE expira > ? ORDER BY esta DESC, id DESC', huella(ficha), Date.now())).map((a): Acceso => ({ ...a, esta: !!a.esta }));
export const cerrarAcceso = (id: number) => correr('DELETE FROM accesos WHERE id = ?', id);
export const cerrarLosDemas = (ficha = '') => correr('DELETE FROM accesos WHERE huella <> ?', huella(ficha));
