// Todas las fechas se guardan como hora local del negocio: 2026-12-23T14:30:00
// No se usa Intl para la hora: el servidor y el navegador pueden escribirla distinto.
const dos = (n: number) => String(n).padStart(2, '0');

export const aTexto = (f: Date) =>
  `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}T${dos(f.getHours())}:${dos(f.getMinutes())}:${dos(f.getSeconds())}`;
export const ahora = () => aTexto(new Date());
export const dia = (fecha: string) => fecha.slice(0, 10);

export function sumarDias(fecha: string, dias: number) {
  const f = new Date(`${dia(fecha)}T12:00:00`);
  f.setDate(f.getDate() + dias);
  return dia(aTexto(f));
}
export function lunesDe(fecha: string) {
  const f = new Date(`${dia(fecha)}T12:00:00`);
  return sumarDias(fecha, -((f.getDay() + 6) % 7));
}

// Festivos de Colombia: Ley 51 de 1983 y, el del 9 de julio, Ley 2578 de 2026. Varios se corren al lunes siguiente.
const FIJOS = ['01-01', '05-01', '07-20', '08-07', '12-08', '12-25'];
const AL_LUNES = ['01-06', '03-19', '06-29', '07-09', '08-15', '10-12', '11-01', '11-11'];
const DESDE_PASCUA = [-3, -2, 43, 64, 71];
// Domingo de Pascua, con la cuenta de Carter: vale de 1900 a 2099.
function pascua(año: number) {
  let d = ((204 - 11 * (año % 19)) % 30) + 21;
  if (d > 48) d--;
  return sumarDias(`${año}-03-01`, d + 6 - ((año + (año >> 2) + d + 1) % 7));
}
export function festivos(año: number) {
  const alLunes = (f: string) => sumarDias(f, (8 - new Date(`${f}T12:00:00`).getDay()) % 7);
  return [...FIJOS.map((f) => `${año}-${f}`), ...AL_LUNES.map((f) => alLunes(`${año}-${f}`)), ...DESDE_PASCUA.map((n) => sumarDias(pascua(año), n))].sort();
}
// Solo en Colombia: en otro país no se sabe cuáles son.
export const esFestivo = (fecha: string) => Intl.DateTimeFormat().resolvedOptions().timeZone === 'America/Bogota' && festivos(Number(fecha.slice(0, 4))).includes(dia(fecha));

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export const nombreDia = (fecha: string) => DIAS[new Date(`${dia(fecha)}T12:00:00`).getDay()];
export const fechaLarga = (fecha: string) => `${nombreDia(fecha)} ${Number(fecha.slice(8, 10))} de ${MESES[Number(fecha.slice(5, 7)) - 1]}`;
export const fechaCorta = (fecha: string) => `${Number(fecha.slice(8, 10))} ${MESES[Number(fecha.slice(5, 7)) - 1].slice(0, 3)}`;
export function hora(fecha: string) {
  const h = Number(fecha.slice(11, 13));
  return `${h % 12 || 12}:${fecha.slice(14, 16)} ${h < 12 ? 'a. m.' : 'p. m.'}`;
}
// "2:30 p. m." si es de hoy, "Ayer" o "22 dic" si no.
export function cuando(fecha: string, hoy: string) {
  if (dia(fecha) === dia(hoy)) return hora(fecha);
  if (dia(fecha) === sumarDias(hoy, -1)) return 'Ayer';
  if (dia(fecha) === sumarDias(hoy, 1)) return 'Mañana';
  return fechaCorta(fecha);
}
// Devuelve null si la fecha no existe (por ejemplo, 31 de febrero).
export function normalizar(texto: unknown): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(:\d{2})?$/.exec(String(texto ?? '').trim());
  if (!m) return null;
  const limpia = `${m[1]}T${m[2]}:00`;
  const f = new Date(limpia);
  return !Number.isNaN(f.getTime()) && aTexto(f) === limpia ? limpia : null;
}
