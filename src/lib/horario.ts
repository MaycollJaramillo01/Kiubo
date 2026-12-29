// Cuándo atiende el equipo y qué horas quedan libres para citas.
import { listarCitas } from './datos.ts';
import { ahora, aTexto, dia, esFestivo, fechaLarga, hora, MESES, nombreDia, sumarDias } from './fechas.ts';
import type { Agente, Cita, Mensaje } from './tipos.ts';

type Reglas = Pick<Agente, 'horario' | 'minutos' | 'anticipacion'>;
const sinTildes = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ');
const franja = (r: Reglas, fecha: string) => r.horario[new Date(`${dia(fecha)}T12:00:00`).getDay()];
const mas = (fecha: string, minutos: number) => aTexto(new Date(new Date(fecha).getTime() + minutos * 60_000));

export function abierto(r: Reglas, fecha = ahora(), minutos = 0) {
  const f = franja(r, fecha);
  return !!f && fecha >= `${dia(fecha)}T${f.desde}:00` && mas(fecha, minutos) <= `${dia(fecha)}T${f.hasta}:00`;
}
// La próxima vez que abre o que cierra. Vacío si esta semana no abre.
export function proximoCambio(r: Reglas, fecha = ahora()) {
  for (let n = 0; n < 8; n++) {
    const d = sumarDias(fecha, n);
    const f = franja(r, d);
    const cambio = f && [f.desde, f.hasta].map((h) => `${d}T${h}:00`).find((t) => t > fecha);
    if (cambio) return cambio;
  }
  return '';
}
export const primeraReserva = (r: Reglas) => mas(ahora(), r.anticipacion * 60);

// «lunes a viernes de 8:00 a. m. a 5:00 p. m.; sábado de 8:00 a. m. a 12:00 p. m.»
export function horarioEnTexto({ horario }: Pick<Agente, 'horario'>) {
  const grupos: { de: string; a: string; horas: string }[] = [];
  let anterior = '';
  for (const n of [1, 2, 3, 4, 5, 6, 0]) {
    const f = horario[n];
    const horas = f ? `de ${hora(`2026-01-01T${f.desde}`)} a ${hora(`2026-01-01T${f.hasta}`)}` : '';
    const nombre = nombreDia(`2026-02-0${n + 1}`); // el 1 de febrero de 2026 fue domingo
    if (horas && horas === anterior) grupos.at(-1)!.a = nombre;
    else if (horas) grupos.push({ de: nombre, a: nombre, horas });
    anterior = horas;
  }
  return grupos.map((g) => `${g.de}${g.a === g.de ? '' : ` a ${g.a}`} ${g.horas}`).join('; ') || 'sin horario definido';
}

export function horasLibres(r: Reglas, fecha: string, citas: Pick<Cita, 'inicio' | 'minutos'>[]) {
  const f = franja(r, fecha);
  const libres: string[] = [];
  if (!f) return libres;
  const ocupada = (t: string) => citas.some((c) => c.inicio < mas(t, r.minutos) && mas(c.inicio, c.minutos) > t);
  for (let t = `${dia(fecha)}T${f.desde}:00`; abierto(r, t, r.minutos); t = mas(t, r.minutos))
    if (t >= primeraReserva(r) && !ocupada(t)) libres.push(t.slice(11, 16));
  return libres;
}
// Cuál le sirve a la persona lo dice el agente, que leyó toda la conversación.
export const PARTES = [
  { nombre: 'mañana', de: '00:00', a: '12:00' },
  { nombre: 'tarde', de: '12:00', a: '19:00' },
  { nombre: 'noche', de: '18:00', a: '24:00' },
];
// Las horas de ese día y, si no queda ninguna, las del siguiente con espacio. En «libres» van siempre todas: si le faltara una, diría que está ocupada.
export async function buscarHoras(r: Reglas, desde: string, cual?: unknown) {
  const parte = PARTES.find((p) => p.nombre === cual);
  const citas = await listarCitas(sumarDias(desde, -1), sumarDias(desde, 30));
  for (let n = 0; n < 30; n++) {
    const fecha = sumarDias(desde, n);
    const libres = horasLibres(r, fecha, citas);
    if (!libres.length || esFestivo(fecha)) continue; // si un festivo se abre, lo arregla el equipo
    const suyas = parte ? libres.filter((h) => h >= parte.de && h < parte.a) : libres;
    const aviso = [
      n && `El ${fechaLarga(desde)} ${esFestivo(desde) ? 'es festivo: ese día no reservas tú' : 'no hay horas libres'}. Este es el siguiente día con espacio.`,
      parte && !suyas.length && `Ese día no queda nada por la ${parte.nombre}: díselo. Estas son las demás horas.`,
    ].filter(Boolean).join(' ');
    // Tres repartidas y ya escritas: si solo ve la lista, el modelo la recita entera.
    const van = suyas.length ? suyas : libres;
    const ofrece = [...new Set([0, van.length >> 1, van.length - 1])].map((i) => hora(`${fecha}T${van[i]}`));
    return { fecha, dia: fechaLarga(fecha), ofrece, libres, ...(aviso && { aviso }) };
  }
  return { libres: [], aviso: 'No hay horas libres en los próximos 30 días.' };
}

// ¿El cliente pidió o aceptó ese día y esa hora? Decide el último mensaje que nombra un día, y el último que nombra una hora.
// ponytail: lee español y las fechas que escribe el agente en otros idiomas. Lo que no reconozca no se reserva: se le pregunta al cliente.
const NUMEROS = ['una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce'];
const NUM = `\\d{1,2}|${NUMEROS.join('|')}`;
const PARTE = '[ap]\\.? ?m\\b\\.?|(?:de|en|por) la (?:manana|madrugada|tarde|noche)';
const SEMANA = '(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo)';
const MES = `(?:${MESES.join('|')}|january|february|march|april|may|june|july|august|september|october|november|december)`;
const UNA_HORA = `(?:las? )?(?:${NUM})(?::\\d\\d)?(?: ?(?:${PARTE}))?`;
const TRAMOS = new RegExp(`\\b(?:de|desde) ${UNA_HORA} (?:a|hasta) ${UNA_HORA}|\\bentre ${UNA_HORA} y ${UNA_HORA}|\\b${SEMANA} (?:a|hasta) (?:el )?${SEMANA}\\b`, 'g'); // un horario de atención no es una hora elegida
const HORAS = new RegExp(`(\\blas? )?\\b(${NUM})(?=\\b|[ap]m\\b)(?::(\\d\\d))?( y media| y cuarto)?(?: ?(${PARTE}))?`, 'g');
const FECHAS = new RegExp(`\\b(?:${SEMANA}|del?|el|dia) (\\d{1,2})\\b|\\b(\\d{1,2})(?:/\\d{1,2}| (?:de )?${MES})\\b|\\b${MES} (\\d{1,2})\\b`, 'g');

export function nombra(m: Pick<Mensaje, 'autor' | 'texto' | 'creado'>) {
  const horas: string[] = [];
  const resto = sinTildes(m.texto).replace(TRAMOS, ' ')
    .replace(/\bmedio ?dia\b/g, '12:00 pm')
    .replace(HORAS, (todo, las, num, min, y, parte) => {
      if (!las && !min && !/^([ap]\.? ?m|de)/.test(parte ?? '')) return todo; // «una por la mañana» es una cita, no la una
      const h = NUMEROS.indexOf(num) + 1 || Number(num);
      const minutos = min ?? (y === ' y media' ? '30' : y ? '15' : '00');
      const tarde = parte && /^p|tarde|noche/.test(parte);
      for (const x of !parte ? [h, h + 12] : [(h % 12) + (tarde ? 12 : 0)]) horas.push(`${String(x).padStart(2, '0')}:${minutos}`);
      return ' ';
    });
  const dias = [...resto.matchAll(FECHAS)].map((f) => (f[1] ?? f[2] ?? f[3]).padStart(2, '0')).filter((d) => d <= '31'); // «el de 35 mil» es un precio
  const sueltos = resto.replace(FECHAS, ' ');
  if (/\bpasado manana\b/.test(sueltos)) dias.push(sumarDias(m.creado, 2));
  if (/(?<!\b(?:la|esta|pasado) )\bmanana\b/.test(sueltos)) dias.push(sumarDias(m.creado, 1));
  if (m.autor === 'cliente' && /\bhoy\b|\besta (manana|tarde|noche)\b/.test(sueltos)) dias.push(dia(m.creado)); // el agente dice «¿en qué te ayudo hoy?»
  for (const s of sueltos.match(new RegExp(`\\b${SEMANA}\\b`, 'g')) ?? [])
    for (let n = 0; n < 8; n++) if (nombreDia(sumarDias(m.creado, n)).normalize('NFD').replace(/\p{M}/gu, '') === s) dias.push(sumarDias(m.creado, n));
  return { dias, horas };
}
// Quien ya tiene una cita, ¿quiere cambiarla o pide otra además? Si no está claro, hay que preguntárselo. Mira lo que escribió desde la última cita que se guardó, movió o canceló.
const CANCELA = /\b(cancel|anul|elimin|desmarc)/;
const CAMBIA = /\b(cambi(a|e|ar|en)(me)?l[ao]\b|cambi(a|e|o|ar) (de |l[ao] |mi |el |es[ao] |su )*(cita|hora|horario|dia|fecha|reserva|turno)\b|cambi(ar|o) (para|al?|por)\b|(muev|mov)(e|er|a)(me)?l[ao]\b|mover (la|mi)\b|reprogram|reagend|aplaz|pospon|(pas|corr|adelant)(a|e|ar|er)(me)?l[ao]\b|(pasar|correr|adelantar) (la|mi) cita|reschedul|(change|move) (my|the) appointment)/;
type Dicho = Pick<Mensaje, 'autor' | 'texto'>;
const delCliente = (m: Dicho[]) => sinTildes(m.filter((x) => x.autor === 'cliente').map((x) => x.texto).join(' '));
const OTRA = /\b(otr[ao]s? (?!hora|dia|momento|fecha)|otr[ao]$|tambien|ademas|segunda|another|also|second)/;
export function cambiaOAnade(mensajes: Dicho[]): 'cambia' | 'añade' | null {
  const dice = delCliente(mensajes.slice(mensajes.findLastIndex((m) => m.autor === 'sistema' && /\bcita\b/.test(m.texto)) + 1));
  return CAMBIA.test(dice) ? 'cambia' : OTRA.test(dice) ? 'añade' : null;
}
// ¿Pidió cancelar, o dijo que sí cuando se le preguntó? «¿Puedo cancelar?» es una pregunta, no una orden.
export function quiereCancelar(mensajes: Dicho[]) {
  const i = mensajes.findLastIndex((m) => m.autor === 'agente' || m.autor === 'persona');
  const dice = delCliente(mensajes.slice(i + 1));
  if (dice.includes('?') || /\bno (l[ao] |me l[ao] |quiero |quise |voy a )*(cancel|anul)/.test(dice)) return false;
  if (CANCELA.test(dice)) return true;
  const pregunta = sinTildes(mensajes[i]?.texto ?? '');
  return CANCELA.test(pregunta) && !CAMBIA.test(pregunta) && !CAMBIA.test(dice) && /^\W*(si|dale|claro|listo|ok|okay|vale|bueno|por favor|correcto|confirmo|hagale|yes|yeah|sim)\b/.test(dice);
}

type Escrito = Pick<Mensaje, 'autor' | 'texto' | 'creado'>;
const leidos = (mensajes: Escrito[]) => mensajes.filter((m) => m.autor !== 'sistema').map(nombra).reverse();
export const ultimosDias = (mensajes: Escrito[]) => leidos(mensajes).find((d) => d.dias.length)?.dias ?? [];
export function sinElegir(mensajes: Escrito[], inicio: string): 'día' | 'hora' | null {
  const dias = ultimosDias(mensajes);
  if (!dias.includes(dia(inicio)) && !dias.includes(inicio.slice(8, 10))) return 'día';
  return leidos(mensajes).find((d) => d.horas.length)?.horas.includes(inicio.slice(11, 16)) ? null : 'hora';
}
