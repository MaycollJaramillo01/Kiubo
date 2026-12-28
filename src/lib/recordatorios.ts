// Recuerda las citas por correo. Una tarea pasa cada mañana (vercel.json) y manda lo de ese día.
import { cartaDeCita } from './aviso-cita.ts';
import { avisarAlCelular } from './avisos.ts';
import { abrirBuzon, queFallo } from './correo.ts';
import { dentroDe, leerAgente } from './datos.ts';
import { correr, todas, una } from './db.ts';
import { ahora, dia, sumarDias } from './fechas.ts';
import { NO_ESCRIBIR, type Agente, type Cita, type CitaPorRecordar } from './tipos.ts';

type Fila = Cita & { correo: string | null; etiquetas: string | null };
type Envio = { cita_id: number; inicio: string; tipo: string; momento: string; estado: 'enviando' | 'enviado' | 'falla'; detalle: string };
const contar = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

const citasEntre = (desde: string, hasta: string) =>
  todas<Fila>('SELECT a.*, c.nombre AS contacto, c.correo, c.etiquetas FROM citas a LEFT JOIN contactos c ON c.id = a.contacto_id WHERE a.inicio > ? AND a.inicio < ? ORDER BY a.inicio', desde, hasta);
// Por qué a esta cita no se le puede recordar nada.
const impide = (c: Fila) =>
  !c.contacto ? 'sin-contacto' : (JSON.parse(c.etiquetas ?? '[]') as string[]).includes(NO_ESCRIBIR) ? 'no-escribir' : !c.correo ? 'sin-correo' : c.estado === 'pendiente' ? 'por-confirmar' : null;

// Cuándo pasó la última vez. Vacío si nunca.
const ultimaRonda = async () => (await una<{ clave: string }>("SELECT clave FROM conexiones WHERE nombre = 'recordatorios'"))?.clave ?? '';
// Solo una vez al día, aunque la tarea se repita o alguien abra esa dirección: el primero que llega se queda el turno.
// Al encenderlos también se toma: lo de esa mañana ya pasó, y empiezan al día siguiente.
export const tomarRonda = async () =>
  !!(await una("INSERT INTO conexiones (nombre, clave) VALUES ('recordatorios', ?) ON CONFLICT (nombre) DO UPDATE SET clave = excluded.clave WHERE substr(conexiones.clave, 1, 10) < ? RETURNING nombre", ahora(), dia(ahora())));

// Lo que toca hoy: las de mañana y las de hoy a las que todavía les falte una hora.
async function queToca(a: Agente) {
  const hoy = dia(ahora());
  const manana = sumarDias(hoy, 1);
  const [citas, salidos] = await Promise.all([citasEntre(dentroDe(1), sumarDias(hoy, 2)), todas<Envio>("SELECT * FROM recordatorios WHERE momento >= ? AND estado <> 'falla'", hoy)]);
  // Si hoy ya se le envió, también a mano, no se le manda otro.
  return citas
    .filter((c) => !salidos.some((e) => e.cita_id === c.id && e.inicio === c.inicio))
    .map((c) => ({ c, tipo: dia(c.inicio) === manana ? 'antes' : 'mismo' }))
    .filter(({ tipo }) => (tipo === 'antes' ? a.rec_antes : a.rec_mismo));
}

async function mandar(a: Agente, lista: { c: Fila; tipo: string }[]) {
  const cola = [...lista];
  const cuenta = { enviados: 0, fallas: 0, quedan: 0 };
  if (!cola.length) return cuenta;
  const buzon = await abrirBuzon(a.rec_negocio).catch((error) => ({ error }));
  if (!buzon) return { ...cuenta, quedan: cola.length };
  let corte = 'error' in buzon ? queFallo(buzon.error).texto : ''; // si el problema es de la cuenta, no se insiste con cada cliente
  const hasta = Date.now() + 35_000; // Vercel corta a los 60 segundos: lo que no alcance queda sin tocar, para enviarlo después
  const obrero = async () => {
    for (let x; Date.now() < hasta && (x = cola.shift()); ) {
      const { c, tipo } = x;
      const suya = [c.id, c.inicio, tipo] as const;
      // Se aparta antes de enviar. Si ya salió, o está saliendo, no se repite. Al enviarlo tú a mano sí se puede.
      if (!(await una(`INSERT INTO recordatorios (cita_id, inicio, tipo, momento, estado) VALUES (?, ?, ?, ?, 'enviando')
        ON CONFLICT (cita_id, inicio, tipo) DO UPDATE SET momento = excluded.momento, estado = 'enviando', detalle = '' WHERE recordatorios.estado = 'falla' OR recordatorios.tipo = 'mano' RETURNING cita_id`, ...suya, ahora()))) continue;
      let detalle = corte;
      if (!corte && !('error' in buzon))
        try {
          await buzon.mandar({ para: c.correo!, nombre: c.contacto!, ...cartaDeCita(a, c, c.contacto!, ahora()) });
        } catch (error) {
          const f = queFallo(error);
          console.error('Recordatorio', (error as { code?: string }).code, (error as { responseCode?: number }).responseCode); // sin la dirección del cliente
          detalle = f.texto;
          if (f.todos) corte = f.texto;
        }
      cuenta[detalle ? 'fallas' : 'enviados']++;
      await correr('UPDATE recordatorios SET estado = ?, detalle = ?, momento = ? WHERE cita_id = ? AND inicio = ? AND tipo = ?', detalle ? 'falla' : 'enviado', detalle, ahora(), ...suya);
    }
  };
  await Promise.all([obrero(), obrero(), obrero()]);
  if (!('error' in buzon)) buzon.cerrar();
  return { ...cuenta, quedan: cola.length };
}

// La que pasa cada mañana. No hace nada de madrugada, si están apagados o si hoy ya pasó.
export async function rondaDelDia() {
  const h = Number(ahora().slice(11, 13));
  const a = await leerAgente();
  if (!a.rec_activo || h < 5 || h > 20 || !(await tomarRonda())) return;
  await correr('DELETE FROM recordatorios WHERE inicio < ?', sumarDias(ahora(), -30));
  const lista = await queToca(a);
  const { fallas, quedan } = await mandar(a, lista.filter(({ c }) => !impide(c)));
  const pendientes = lista.filter(({ c }) => impide(c) === 'por-confirmar').length;
  if (fallas + quedan) await avisarAlCelular(`No ${fallas + quedan === 1 ? 'salió 1 recordatorio' : `salieron ${fallas + quedan} recordatorios`} de cita. Entra en Kiubo para ver qué pasó.`, { clase: 'recordatorios', ruta: '/recordatorios' });
  if (pendientes) await avisarAlCelular(`Hay ${contar(pendientes, 'cita', 'citas')} sin confirmar para hoy o mañana. No les llegará el recordatorio hasta que las confirmes.`, { clase: 'por-confirmar', ruta: '/recordatorios' });
}
// Los que debieron salir hoy y no salieron.
export async function enviarPendientes() {
  const a = await leerAgente();
  await tomarRonda();
  return mandar(a, (await queToca(a)).filter(({ c }) => !impide(c)));
}
// Uno, cuando tú lo pides. Si faltaba confirmar la cita, queda confirmada.
export async function enviarUno(id: number): Promise<{ error: string } | undefined> {
  const [c] = (await citasEntre(ahora(), '9999')).filter((x) => x.id === id);
  const no = c && impide(c);
  if (!c || (no && no !== 'por-confirmar')) return { error: 'A esa cita no se le puede enviar. Recarga la página.' };
  const { enviados } = await mandar(await leerAgente(), [{ c, tipo: 'mano' }]);
  if (!enviados) return { error: `No salió. ${(await una<Envio>("SELECT * FROM recordatorios WHERE cita_id = ? AND tipo = 'mano' ORDER BY momento DESC", id))?.detalle ?? 'Conecta tu correo primero.'}` };
  if (no) await correr("UPDATE citas SET estado = 'confirmada' WHERE id = ?", id);
}

// Las citas de los próximos ocho días y qué pasa con el recordatorio de cada una.
export async function proximas(a: Agente): Promise<CitaPorRecordar[]> {
  const hoy = dia(ahora());
  const [citas, envios, ronda] = await Promise.all([
    citasEntre(ahora(), sumarDias(hoy, 9)),
    todas<Envio>('SELECT * FROM recordatorios WHERE inicio > ? ORDER BY momento', ahora()),
    ultimaRonda(),
  ]);
  return citas.map((c) => {
    const { id, titulo, inicio, contacto, contacto_id } = c;
    const ultimo = envios.findLast((e) => e.cita_id === id && e.inicio === inicio);
    const dias = [a.rec_antes && sumarDias(inicio, -1), a.rec_mismo && dia(inicio)].filter((d): d is string => !!d && (d > hoy || (d === hoy && dia(ronda) < hoy)));
    const no = impide(c);
    // Si se cortó a la mitad no se sabe si llegó: no se repite solo, lo decides tú.
    if (ultimo?.estado === 'enviando' && Date.now() - new Date(ultimo.momento).getTime() > 120_000) Object.assign(ultimo, { estado: 'falla', detalle: 'Se cortó al enviarlo. Puede que sí haya llegado.' });
    return {
      id, titulo, inicio, contacto, contacto_id,
      ...(ultimo?.estado === 'falla' ? { estado: 'falla' as const, detalle: ultimo.detalle }
        : no ? { estado: no }
        : ultimo ? { estado: ultimo.estado, fecha: ultimo.momento }
        : dias.length ? { estado: 'sale' as const, fecha: dias[0] }
        : { estado: 'ya-paso' as const }),
    };
  });
}
// Lo que hay que mostrar en Hoy: los que fallaron y si esta mañana no pasó la tarea.
export async function problemasDeHoy(a: Agente) {
  if (!a.rec_activo) return { fallas: 0, noPaso: false };
  const [lista, ronda] = await Promise.all([proximas(a), ultimaRonda()]);
  return { fallas: lista.filter((c) => c.estado === 'falla').length, noPaso: !!process.env.VERCEL && dia(ronda) < dia(ahora()) && ahora().slice(11, 13) >= '09' };
}
