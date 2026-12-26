import type { Agente } from './tipos.ts';

// El aviso que la persona acepta antes de escribir. Dice lo que piden en Colombia la Ley 1581 de 2012 (artículo 12)
// y el Decreto 1377 de 2013 (artículo 15). La política completa está en /privacidad.
// ponytail: un solo texto, en español. Traducirlo si se atiende a clientes de otros países.
type Datos = Pick<Agente, 'responsable' | 'direccion' | 'correo_datos' | 'telefono_datos'>;

export const contactoDeDatos = (a: Datos) => [a.correo_datos && `a ${a.correo_datos}`, a.telefono_datos && `al ${a.telefono_datos}`].filter(Boolean).join(' o ');
export const faltaEnElAviso = (a: Datos) =>
  [!a.responsable && 'tu nombre o el de tu empresa', !a.direccion && 'la dirección', !a.correo_datos && 'el correo', !a.telefono_datos && 'el teléfono'].filter((x) => x !== false);

export function avisoDeDatos(a: Datos & Pick<Agente, 'trato'>) {
  const de = (tu: string, usted: string) => (a.trato === 'usted' ? usted : tu);
  return `${de('Te', 'Le')} atiende un asistente con inteligencia artificial. ${a.responsable || 'Este negocio'} guarda lo que ${de('escribas', 'escriba')} aquí y los datos que ${de('des', 'dé')}, como nombre y teléfono, para ${de('responderte', 'responderle')}, agendar citas y ${de('darte', 'darle')} seguimiento. ${de('Puedes', 'Puede')} ver, corregir o borrar ${de('tus', 'sus')} datos, o retirar este permiso, cuando ${de('quieras', 'quiera')}${contactoDeDatos(a) ? `: ${de('escribe', 'escriba')} ${contactoDeDatos(a)}` : ''}${a.direccion ? ` (${a.direccion})` : ''}. Dar datos sensibles, como los de salud, es opcional.`;
}
