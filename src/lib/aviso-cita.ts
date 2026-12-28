// Lo que dice el recordatorio. Lo usan el servidor, para enviarlo, y la pantalla, para mostrarlo antes.
import { dia, fechaLarga, hora } from './fechas.ts';
import type { Agente, Cita } from './tipos.ts';

export type Recordatorio = Pick<Agente, 'trato' | 'telefono_datos' | 'rec_negocio' | 'rec_lugar' | 'rec_nota'>;
const aLas = (fecha: string) => `a la${/T(01|13)/.test(fecha) ? '' : 's'} ${hora(fecha)}`;

// ponytail: siempre en español. Traducirlo si se atiende a muchos clientes de otros países.
export function cartaDeCita(a: Recordatorio, cita: Pick<Cita, 'titulo' | 'inicio'>, nombre: string, hoy: string) {
  const [te, tu, puedes, responde, escribe] = { tu: ['Te', 'tu', 'puedes', 'Responde', 'escribe'], usted: ['Le', 'su', 'puede', 'Responda', 'escriba'], vos: ['Te', 'tu', 'podés', 'Respondé', 'escribí'] }[a.trato];
  const faltan = Math.round((new Date(`${dia(cita.inicio)}T12:00:00`).getTime() - new Date(`${dia(hoy)}T12:00:00`).getTime()) / 86_400_000);
  const cerca = ['hoy', 'mañana'][faltan];
  return {
    asunto: `Recordatorio: ${tu} cita ${cerca ? `de ${cerca}` : `del ${fechaLarga(cita.inicio)}`} ${aLas(cita.inicio)}`,
    texto: [
      `Hola, ${nombre.trim().split(/\s+/)[0]}:`,
      `${te} recordamos ${tu} cita en ${a.rec_negocio}.`,
      [`Cuándo: ${cerca ? `${cerca}, ` : ''}${fechaLarga(cita.inicio)}, ${aLas(cita.inicio)}`, `Motivo: ${cita.titulo}`, a.rec_lugar && `Dónde: ${a.rec_lugar}`].filter(Boolean).join('\n'),
      a.rec_nota,
      `¿No ${puedes} a esa hora? ${responde} a este correo${a.telefono_datos ? ` o ${escribe} al ${a.telefono_datos}` : ''} y buscamos otra.`,
      a.rec_negocio,
    ].filter(Boolean).join('\n\n'),
  };
}
