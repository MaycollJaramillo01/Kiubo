// El único archivo que habla con NVIDIA.
import { setTimeout as esperar } from 'node:timers/promises';
import { palabras } from './conocimiento.ts';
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
// Antes del mensaje copia el dato en que se apoya: así se da cuenta de que no lo tiene, en vez de inventarlo.
const RESPONDER = {
  type: 'function',
  function: {
    name: 'responder',
    description: 'Contesta a la persona. Úsala cuando no falte ninguna otra acción por hacer con lo que acaba de decir.',
    parameters: { type: 'object', properties: {
      pregunta: { type: 'string', description: 'Qué quiere saber exactamente del negocio en su último mensaje, en pocas palabras: «plazo de entrega», «si hay azul». Si no preguntó nada del negocio, o preguntó por ti, escribe «nada».' },
      dato: { type: 'string', description: 'La frase de tus instrucciones que contesta justo eso, copiada entera. Vale si habla en general: «enviamos a todo el país» contesta si llega a una ciudad, y «los jueves cerramos» contesta si abren el jueves. No vale si solo es del mismo tema: un precio no contesta por el plazo, el color ni el material. Si ninguna lo contesta, escribe «ninguna».' },
      revision: { type: 'string', enum: ['dato lo contesta', 'dato no lo contesta', 'no preguntó'], description: '¿Se puede leer en dato lo que quiere saber, sin suponer nada? Si pregunta por un color y dato no nombra ese color, es «dato no lo contesta».' },
      mensaje: { type: 'string', description: 'El mensaje, tal como lo va a leer la persona. Cumple CÓMO ESCRIBES y la REGLA PRINCIPAL. Si dato no lo contesta, di con naturalidad que ese dato no lo tienes, y no supongas la respuesta.' },
    }, required: ['pregunta', 'dato', 'revision', 'mensaje'] },
  },
};
// Saca un campo aunque la respuesta llegue cortada y no sea JSON completo.
function parte(json: string, campo: 'pregunta' | 'dato' | 'revision' | 'mensaje') {
  const m = new RegExp(`"${campo}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)`, 's').exec(json);
  try {
    return m ? (JSON.parse(`"${m[1].replace(/\n/g, '\\n')}"`) as string) : '';
  } catch {
    return '';
  }
}
// Cuando le falta el dato, el mensaje debe reconocerlo, preguntar algo o hablar del equipo.
const ADMITE = /\bno (\p{L}{2,3} )?(tengo|sé|est[áa]|aparece|puedo)|equipo|\?\s*$/iu;
const AFIRMA = /^\s*(sí|no|yes)[,.]|\bsí (viene|hay|ten|hac|ofrec|acept)|\bescrit[oa]\b/i;
// Lo que más inventa este modelo: «3 a 5 días hábiles», «15 días para cambios».
const PLAZO = /(\d+) (dia|semana|mes|ano)/g;

// ¿Va a contestar algo que no sale de lo que leyó?
// ponytail: compara palabras sueltas, porque al copiar suele cambiar alguna. Si se le escapan más, pedir a otro modelo que lo revise.
function inventa(json: string, mensajes: MensajeModelo[]) {
  const mensaje = parte(json, 'mensaje');
  const visto: string[] = palabras(mensajes.filter((m) => m.role !== 'assistant').map((m) => m.content).join(' '));
  const todo = visto.join(' ');
  if ([...palabras(mensaje).join(' ').matchAll(PLAZO)].some(([plazo]) => !todo.includes(` ${plazo}`))) return true;
  if (mensajes.at(-1)?.role === 'tool') return false; // viene de consultar algo, como las horas libres
  if (/^nada\b|\b(soy|eres)\b/i.test(parte(json, 'pregunta'))) return false; // no preguntó, o preguntó por el propio agente
  if (/\bno (puedo|podemos) (dar|hacer|ofrecer)/i.test(mensaje)) return false; // negarse a un descuento es cumplir tus reglas, no inventar
  const revision = parte(json, 'revision');
  if (revision === 'dato no lo contesta') return AFIRMA.test(mensaje) || !ADMITE.test(mensaje);
  if (revision !== 'dato lo contesta') return false;
  // Dice que lo tiene: la frase que copió debe existir, y no ser una indicación tuya que manda a buscar el dato.
  const dato = parte(json, 'dato');
  const suyas = palabras(dato).filter((p) => p.length > 3);
  return /que est[áé]n? en conocimiento/i.test(dato) || suyas.filter((p) => visto.includes(p)).length < suyas.length * 0.8;
}

// La clave gratuita deja pasar unas 5 solicitudes seguidas y vuelve a contestar entre 3 y 10 segundos después.
const SATURADO = [429, 502, 503, 504];
const PAUSA = 3000;

// Un mensaje inventado no se entrega: vuelve como acción «responder» y decide quien llama.
// Si NVIDIA está saturada, reintenta hasta «limite», cada vez con más pausa: las solicitudes rechazadas también cuentan.
export async function* pedirModelo(mensajes: MensajeModelo[], herramientas: object[], corte: AbortSignal, limite: number): AsyncGenerator<string, Llamada[]> {
  const clave = await leerClave();
  if (!clave) throw new ErrorDelModelo('Falta la clave de NVIDIA. Pégala en Creación, en la parte Conexión.');

  let r: Response;
  try {
    const pedir = () => llamar({
      messages: mensajes,
      tools: [...herramientas, RESPONDER],
      tool_choice: 'required',
      stream: true,
      temperature: 0.3,
      max_tokens: 700,
      // Sin razonamiento previo: contesta antes.
      ...(modelo().startsWith('nvidia/nemotron') && { chat_template_kwargs: { enable_thinking: false } }),
    }, AbortSignal.any([corte, AbortSignal.timeout(Math.max(1000, limite + 12_000 - Date.now()))]), clave);
    r = await pedir();
    for (let pausa = PAUSA; SATURADO.includes(r.status) && Date.now() + pausa < limite; pausa += PAUSA) {
      await r.body?.cancel();
      await esperar(pausa, undefined, { signal: corte });
      r = await pedir();
    }
  } catch (error) {
    if (corte.aborted) throw error;
    console.error('NVIDIA', error);
    throw new ErrorDelModelo((error as Error).name === 'TimeoutError' ? 'NVIDIA está tardando demasiado. Espera un minuto y vuelve a probar.' : 'No se pudo conectar con NVIDIA. Revisa la conexión y vuelve a probar.');
  }
  if (!r.ok || !r.body) {
    console.error('NVIDIA', r.status, (await r.text()).slice(0, 500));
    throw new ErrorDelModelo(AVISOS[r.status] ?? `NVIDIA respondió con un error (${r.status}). Vuelve a probar en un momento.`);
  }

  const llamadas: Llamada[] = [];
  let resto = '';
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
    }
  }
  // Si antes pidió otra acción, su mensaje no vale: todavía no sabe cómo salió.
  if (llamadas[0]?.function.name === 'responder') {
    const json = llamadas[0].function.arguments;
    if (inventa(json, mensajes)) return llamadas.filter(Boolean);
    const mensaje = parte(json, 'mensaje');
    if (mensaje) yield mensaje;
  }
  return llamadas.filter((l) => l && l.function.name !== 'responder');
}
