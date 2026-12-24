// El único archivo que habla con NVIDIA.
import { correr, una } from './db.ts';
import type { Conexion } from './tipos.ts';

export interface Llamada {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}
export type MensajeModelo =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string; tool_calls?: Llamada[] }
  | { role: 'tool'; tool_call_id: string; content: string };

// Su texto se le puede enseñar al usuario tal cual.
export class ErrorDelModelo extends Error {}

export const modelo = () => process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-lightning-30b-a3b';

// La clave escrita en pantalla manda sobre la del archivo .env.
const deLaPantalla = async () => (await una<{ clave: string }>("SELECT clave FROM conexiones WHERE nombre = 'nvidia'"))?.clave;
const leerClave = async () => (await deLaPantalla()) || process.env.NVIDIA_API_KEY || '';
export const hayClave = async () => !!(await leerClave());
export const guardarClave = (clave: string) => correr("INSERT OR REPLACE INTO conexiones (nombre, clave) VALUES ('nvidia', ?)", clave);
export async function conexion(): Promise<Conexion> {
  const [pantalla, clave] = await Promise.all([deLaPantalla(), leerClave()]);
  return { origen: pantalla ? 'pantalla' : clave ? 'archivo' : null, fin: clave.slice(-4), modelo: modelo() };
}

const AVISOS: Record<number, string> = {
  401: 'NVIDIA rechazó la clave. Cámbiala en Creación, en la parte Conexión.',
  403: 'NVIDIA rechazó la clave. Cámbiala en Creación, en la parte Conexión.',
  404: 'NVIDIA no encontró el modelo. Revisa NVIDIA_MODEL en el archivo .env.',
  429: 'Se alcanzó el límite de solicitudes de NVIDIA. Espera un minuto y vuelve a probar.',
};

const llamar = (cuerpo: object, corte: AbortSignal, clave: string) =>
  fetch(`${process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1'}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: modelo(), ...cuerpo }),
    signal: corte,
  });

// Prueba una clave con la solicitud más pequeña posible. Devuelve el problema, o nada si sirve.
export async function problemaConLaClave(clave: string) {
  try {
    const r = await llamar({ messages: [{ role: 'user', content: 'Hola' }], max_tokens: 1 }, AbortSignal.timeout(20_000), clave);
    if (r.ok || r.status === 429) return; // 429: la clave sirve, pero hay muchas solicitudes ahora
    if (r.status === 401 || r.status === 403) return 'NVIDIA no reconoce esta clave. Cópiala otra vez, completa.';
    return AVISOS[r.status] ?? `NVIDIA respondió con un error (${r.status}). Vuelve a probar en un momento.`;
  } catch {
    return 'No se pudo conectar con NVIDIA. Revisa la conexión y vuelve a probar.';
  }
}

// Va entregando el texto según llega y, al final, devuelve las acciones que pidió el modelo.
// Contestar también es una herramienta y el modelo siempre tiene que elegir una:
// dejado a su aire, a veces decía que guardó algo sin hacerlo.
const RESPONDER = {
  type: 'function',
  function: {
    name: 'responder',
    description: 'Contesta a la persona. Úsala cuando no falte ninguna otra acción por hacer con lo que acaba de decir.',
    parameters: { type: 'object', properties: { mensaje: { type: 'string', description: 'El mensaje, tal como lo va a leer la persona. Cumple CÓMO ESCRIBES y la REGLA PRINCIPAL.' } }, required: ['mensaje'] },
  },
};
// Lo que ya se puede leer de {"mensaje": "Hola, ¿qué…  mientras sigue llegando.
function parcial(json: string) {
  const m = /^\s*\{\s*"[^"]*"\s*:\s*"((?:[^"\\]|\\.)*)/s.exec(json);
  try {
    return m ? (JSON.parse(`"${m[1].replace(/\n/g, '\\n')}"`) as string) : '';
  } catch {
    return ''; // cortado a mitad de un \u00e1: se completa con el siguiente trozo
  }
}

export async function* pedirModelo(mensajes: MensajeModelo[], herramientas: object[], corte: AbortSignal): AsyncGenerator<string, Llamada[]> {
  const clave = await leerClave();
  if (!clave) throw new ErrorDelModelo('Falta la clave de NVIDIA. Pégala en Creación, en la parte Conexión.');

  let r: Response;
  try {
    r = await llamar({
      messages: mensajes,
      tools: [...herramientas, RESPONDER],
      tool_choice: 'required',
      stream: true,
      temperature: 0.3,
      max_tokens: 700,
      // Sin razonamiento previo: contesta antes.
      ...(modelo().startsWith('nvidia/nemotron') && { chat_template_kwargs: { enable_thinking: false } }),
    }, AbortSignal.any([corte, AbortSignal.timeout(45_000)]), clave);
  } catch (error) {
    if (corte.aborted) throw error;
    console.error('NVIDIA', error);
    throw new ErrorDelModelo('No se pudo conectar con NVIDIA. Revisa la conexión y vuelve a probar.');
  }
  if (!r.ok || !r.body) {
    console.error('NVIDIA', r.status, (await r.text()).slice(0, 500));
    throw new ErrorDelModelo(AVISOS[r.status] ?? `NVIDIA respondió con un error (${r.status}). Vuelve a probar en un momento.`);
  }

  const llamadas: Llamada[] = [];
  let resto = '';
  let leido = 0;
  for await (const parte of r.body.pipeThrough(new TextDecoderStream())) {
    const lineas = (resto + parte).split('\n');
    resto = lineas.pop()!;
    for (const linea of lineas) {
      const dato = linea.startsWith('data:') ? linea.slice(5).trim() : '';
      if (!dato || dato === '[DONE]') continue;
      const delta = JSON.parse(dato).choices?.[0]?.delta;
      if (delta?.content) yield delta.content;
      // Cada herramienta llega en pedazos que se unen por su índice.
      for (const t of delta?.tool_calls ?? []) {
        const ll = (llamadas[t.index ?? 0] ??= { id: '', type: 'function', function: { name: '', arguments: '' } });
        if (t.id) ll.id = t.id;
        if (t.function?.name) ll.function.name = t.function.name;
        ll.function.arguments += t.function?.arguments ?? '';
      }
      // Si antes pidió otra acción, su mensaje no vale: todavía no sabe cómo salió.
      const mensaje = llamadas[0]?.function.name === 'responder' ? parcial(llamadas[0].function.arguments) : '';
      if (mensaje.length > leido) {
        yield mensaje.slice(leido);
        leido = mensaje.length;
      }
    }
  }
  return llamadas.filter((l) => l && l.function.name !== 'responder');
}
