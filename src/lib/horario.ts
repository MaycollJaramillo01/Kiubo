// Cuándo atiende el equipo y qué horas quedan libres para citas.
import { listarCitas } from './datos.ts';
import { ahora, aTexto, dia, fechaLarga, hora, nombreDia, sumarDias } from './fechas.ts';
import type { Agente, Cita } from './tipos.ts';

type Reglas = Pick<Agente, 'horario' | 'minutos' | 'anticipacion'>;
const franja = (r: Reglas, fecha: string) => r.horario[new Date(`${dia(fecha)}T12:00:00`).getDay()];
const mas = (fecha: string, minutos: number) => aTexto(new Date(new Date(fecha).getTime() + minutos * 60_000));

export function abierto(r: Reglas, fecha = ahora(), minutos = 0) {
  const f = franja(r, fecha);
  return !!f && fecha >= `${dia(fecha)}T${f.desde}:00` && mas(fecha, minutos) <= `${dia(fecha)}T${f.hasta}:00`;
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
// Las horas de ese día y, si no queda ninguna, las del siguiente con espacio.
export async function buscarHoras(r: Reglas, desde: string) {
  const citas = await listarCitas(sumarDias(desde, -1), sumarDias(desde, 30));
  for (let n = 0; n < 30; n++) {
    const fecha = sumarDias(desde, n);
    const libres = horasLibres(r, fecha, citas);
    if (libres.length) return { fecha, dia: fechaLarga(fecha), libres, ...(n && { aviso: `El ${fechaLarga(desde)} no hay horas libres. Este es el siguiente día con espacio.` }) };
  }
  return { libres: [], aviso: 'No hay horas libres en los próximos 30 días.' };
}
