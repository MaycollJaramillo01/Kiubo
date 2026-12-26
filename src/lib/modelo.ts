// El único archivo que habla con la IA que redacta las respuestas. Se elige en Creación, parte Conexión.
import { setTimeout as esperar } from 'node:timers/promises';
import Anthropic from '@anthropic-ai/sdk';
import { palabras } from './conocimiento.ts';
import { correr, todas } from './db.ts';
import { MODELOS, type Conexion, type Proveedor } from './tipos.ts';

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

const HAIKU = 'claude-haiku-5-5';
// NVIDIA y OpenAI hablan igual. Claude usa su propia biblioteca, más abajo.
const COMO_OPENAI = {
  nvidia: () => {
    const model = process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-lightning-30b-a3b';
    // Sin razonamiento previo: contesta antes.
    return { url: process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1', tope: 'max_tokens', ajustes: { model, temperature: 0.3, ...(model.startsWith('nvidia/nemotron') && { chat_template_kwargs: { enable_thinking: false } }) } };
  },
  // Con razonamiento, este modelo no acepta herramientas por esta vía.
  openai: () => ({ url: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1', tope: 'max_completion_tokens', ajustes: { model: 'gpt-6-luna', reasoning_effort: 'none' } }),
};
const de = (p: Proveedor) => MODELOS.find((m) => m.value === p)!.de;

// En «conexiones» está la clave de cada servicio y, en «modelo», cuál se usa. La clave escrita en pantalla manda sobre la del archivo .env.
const guardado = async () => Object.fromEntries((await todas<{ nombre: string; clave: string }>('SELECT nombre, clave FROM conexiones')).map((f) => [f.nombre, f.clave])) as Record<string, string | undefined>;
const enUso = (g: Awaited<ReturnType<typeof guardado>>): { proveedor: Proveedor; clave: string } => {
  const proveedor = MODELOS.find((m) => m.value === g.modelo)?.value ?? 'nvidia';
  return { proveedor, clave: g[proveedor] || (proveedor === 'nvidia' && process.env.NVIDIA_API_KEY) || '' };
};
export const hayClave = async () => !!enUso(await guardado()).clave;
export const elegirModelo = (p: Proveedor) => correr("INSERT OR REPLACE INTO conexiones (nombre, clave) VALUES ('modelo', ?)", p);
export async function guardarClave(p: Proveedor, clave: string) {
  await correr('INSERT OR REPLACE INTO conexiones (nombre, clave) VALUES (?, ?)', p, clave);
  await elegirModelo(p);
}
export async function conexion(): Promise<Conexion> {
  const g = await guardado();
  return {
    enUso: enUso(g).proveedor,
    claves: Object.fromEntries(MODELOS.map(({ value: p }) => {
      const clave = enUso({ ...g, modelo: p }).clave;
      return [p, { origen: g[p] ? 'pantalla' : clave ? 'archivo' : null, fin: clave.slice(-4) }];
    })) as Conexion['claves'],
  };
}

const SIN_SALDO = /insufficient_quota|credit balance|billing/i;
function aviso(p: Proveedor, estado: number, cuerpo: string) {
  const n = de(p);
  if (estado === 402 || SIN_SALDO.test(cuerpo)) return `Tu cuenta de ${n} no tiene saldo. Recárgala en su página y el agente vuelve a contestar.`;
  if (estado === 401 || estado === 403) return `${n} rechazó la clave. Cámbiala en Creación, en la parte Conexión.`;
  if (estado === 404) return `${n} no encontró el modelo. Elige otro en Creación, en la parte Conexión.`;
  if (estado === 429) return `Se alcanzó el límite de solicitudes de ${n}. Espera un minuto y vuelve a probar.`;
  return `${n} respondió con un error (${estado}). Vuelve a probar en un momento.`;
}

const llamar = (p: keyof typeof COMO_OPENAI, clave: string, tope: number, cuerpo: object, corte: AbortSignal) => {
  const c = COMO_OPENAI[p]();
  return fetch(`${c.url}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...c.ajustes, [c.tope]: tope, ...cuerpo }),
    signal: corte,
  });
};
const claude = (clave: string) => new Anthropic({ apiKey: clave, authToken: null, maxRetries: 3 });

// Prueba una clave con la solicitud más pequeña posible. Devuelve el problema, o nada si sirve.
export async function problemaConLaClave(p: Proveedor, clave: string) {
  let estado = 200;
  let cuerpo = '';
  const messages = [{ role: 'user' as const, content: 'Hola' }];
  try {
    if (p === 'claude') await claude(clave).messages.create({ model: HAIKU, max_tokens: 16, thinking: { type: 'disabled' }, messages }, { timeout: 20_000, maxRetries: 0 });
    else {
      const r = await llamar(p, clave, 16, { messages }, AbortSignal.timeout(20_000));
      estado = r.status;
      cuerpo = await r.text();
      if (r.ok) return;
    }
  } catch (error) {
    if (!(error instanceof Anthropic.APIError) || !error.status) return `No se pudo conectar con ${de(p)}. Revisa la conexión y vuelve a probar.`;
    estado = error.status;
    cuerpo = error.message;
  }
  if (estado === 200 || (estado === 429 && !SIN_SALDO.test(cuerpo))) return; // 429: la clave sirve, pero hay muchas solicitudes ahora
  return estado === 401 || estado === 403 ? `${de(p)} no reconoce esta clave. Cópiala otra vez, completa.` : aviso(p, estado, cuerpo);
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
      dato: { type: 'string', description: 'La frase de tus instrucciones que contesta justo eso, copiada entera y sin traducirla. Vale si habla en general: «enviamos a todo el país» contesta si llega a una ciudad, y «los jueves cerramos» contesta si abren el jueves. No vale si solo es del mismo tema: un precio no contesta por el plazo, el color ni el material. Si ninguna lo contesta, escribe «ninguna».' },
      revision: { type: 'string', enum: ['dato lo contesta', 'dato no lo contesta', 'no preguntó'], description: '¿Se puede leer en dato lo que quiere saber, sin suponer nada? Si pregunta por un color y dato no nombra ese color, es «dato no lo contesta».' },
      mensaje: { type: 'string', description: 'El mensaje, tal como lo va a leer la persona, en su idioma. Cumple CÓMO ESCRIBES y la REGLA PRINCIPAL. Si dato no lo contesta, di con naturalidad que ese dato no lo tienes, y no supongas la respuesta.' },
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
// Cuando le falta el dato, el mensaje debe reconocerlo, preguntar algo o hablar del equipo. En español, inglés y portugués.
const ADMITE = /\bno (\p{L}{2,3} )?(tengo|sé|est[áa]|aparece|puedo)|\b(I|I'm|I am) (do not|don't|can't|cannot|not sure)|\bnão (tenho|sei|consigo)|equip[oe]|\bteam\b|\?\s*$/iu;
const AFIRMA = /^\s*(sí|no|yes|sim|não)[,.]|\bsí (viene|hay|ten|hac|ofrec|acept)|\bescrit[oa]\b/i;
// Lo que más inventa este modelo: «3 a 5 días hábiles», «15 días para cambios».
const PLAZO = /(\d+) (dia|semana|mes|ano)/g;
const EN_ESPANOL: Record<string, string> = { day: 'dia', days: 'dia', week: 'semana', weeks: 'semana', month: 'mes', months: 'mes', year: 'ano', years: 'ano' };

// ¿Va a contestar algo que no sale de lo que leyó?
// ponytail: compara palabras sueltas, porque al copiar suele cambiar alguna. Si se le escapan más, pedir a otro modelo que lo revise.
function inventa(json: string, mensajes: MensajeModelo[]) {
  const mensaje = parte(json, 'mensaje');
  const visto: string[] = palabras(mensajes.filter((m) => m.role !== 'assistant').map((m) => m.content).join(' '));
  const todo = visto.join(' ');
  if ([...palabras(mensaje).map((p) => EN_ESPANOL[p] ?? p).join(' ').matchAll(PLAZO)].some(([plazo]) => !todo.includes(` ${plazo}`))) return true;
  if (mensajes.at(-1)?.role === 'tool') return false; // viene de consultar algo, como las horas libres
  if (/^(nada|nothing|none)\b|\b(soy|eres)\b/i.test(parte(json, 'pregunta'))) return false; // no preguntó, o preguntó por el propio agente
  if (/\bno (puedo|podemos) (dar|hacer|ofrecer)|\b(can't|cannot|can not) (give|make|offer)/i.test(mensaje)) return false; // negarse a un descuento es cumplir tus reglas, no inventar
  const revision = parte(json, 'revision');
  if (revision === 'dato no lo contesta') return AFIRMA.test(mensaje) || !ADMITE.test(mensaje);
  if (revision !== 'dato lo contesta') return false;
  // Dice que lo tiene: la frase que copió debe existir, y no ser una indicación tuya que manda a buscar el dato.
  const dato = parte(json, 'dato');
  const suyas = palabras(dato).filter((p) => p.length > 3);
  return /que est[áé]n? en conocimiento/i.test(dato) || suyas.filter((p) => visto.includes(p)).length < suyas.length * 0.8;
}

type Herramienta = { function: { name: string; description: string; parameters: Anthropic.Tool.InputSchema } };
// Lo mismo, en el formato de Claude: las instrucciones van aparte y los resultados de las acciones, del lado del cliente.
async function pedirAClaude(clave: string, mensajes: MensajeModelo[], herramientas: Herramienta[], signal: AbortSignal): Promise<Llamada[]> {
  const turnos: { role: 'user' | 'assistant'; content: Anthropic.ContentBlockParam[] }[] = [];
  for (const m of mensajes) {
    if (m.role === 'system') continue;
    const role = m.role === 'assistant' ? 'assistant' : 'user';
    const content: Anthropic.ContentBlockParam[] =
      m.role === 'tool' ? [{ type: 'tool_result', tool_use_id: m.tool_call_id, content: m.content }]
      : m.role === 'assistant' && m.tool_calls ? m.tool_calls.map((l) => ({ type: 'tool_use', id: l.id, name: l.function.name, input: JSON.parse(l.function.arguments || '{}') }))
      : [{ type: 'text', text: m.content }];
    if (turnos.at(-1)?.role === role) turnos.at(-1)!.content.push(...content);
    else turnos.push({ role, content });
  }
  const r = await claude(clave).messages.create({
    model: HAIKU,
    max_tokens: 1500,
    output_config: { effort: 'low' },
    system: mensajes[0].content,
    messages: turnos,
    tools: herramientas.map(({ function: f }) => ({ name: f.name, description: f.description, input_schema: f.parameters })),
    tool_choice: { type: 'any' },
  }, { signal });
  if (r.stop_reason === 'refusal') throw new ErrorDelModelo('Claude no quiso contestar ese mensaje. Contéstalo tú desde Conversaciones.');
  return r.content.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, type: 'function', function: { name: b.name, arguments: JSON.stringify(b.input) } }));
}

// La clave gratuita de NVIDIA deja pasar unas 5 solicitudes seguidas y vuelve a contestar entre 3 y 10 segundos después.
const SATURADO = [429, 502, 503, 504];
const PAUSA = 3000;

// Un mensaje inventado no se entrega: vuelve como acción «responder» y decide quien llama.
// Si el servicio está saturado, reintenta hasta «limite», cada vez con más pausa: las solicitudes rechazadas también cuentan.
export async function* pedirModelo(mensajes: MensajeModelo[], herramientas: object[], corte: AbortSignal, limite: number, contesta = true): AsyncGenerator<string, Llamada[]> {
  const { proveedor, clave } = enUso(await guardado());
  if (!clave) throw new ErrorDelModelo(`Falta la clave de ${de(proveedor)}. Pégala en Creación, en la parte Conexión.`);
  const tools = (contesta ? [...herramientas, RESPONDER] : herramientas) as Herramienta[];
  const senal = () => AbortSignal.any([corte, AbortSignal.timeout(Math.max(1000, limite + 12_000 - Date.now()))]);

  let llamadas: Llamada[] = [];
  let r: Response | undefined;
  let estado = 200;
  let cuerpo = '';
  try {
    if (proveedor === 'claude') llamadas = await pedirAClaude(clave, mensajes, tools, senal());
    else
      for (let pausa = PAUSA; ; pausa += PAUSA) {
        r = await llamar(proveedor, clave, 700, { messages: mensajes, tools, tool_choice: 'required', stream: true }, senal());
        if (r.ok) break;
        estado = r.status;
        cuerpo = await r.text();
        if (!SATURADO.includes(estado) || SIN_SALDO.test(cuerpo) || Date.now() + pausa >= limite) break;
        await esperar(pausa, undefined, { signal: corte });
      }
  } catch (error) {
    if (corte.aborted || error instanceof ErrorDelModelo) throw error;
    if (error instanceof Anthropic.APIError && error.status) {
      estado = error.status;
      cuerpo = error.message;
    } else {
      console.error(de(proveedor), error);
      const tarde = (error as Error).name === 'TimeoutError' || error instanceof Anthropic.APIUserAbortError || error instanceof Anthropic.APIConnectionTimeoutError;
      throw new ErrorDelModelo(tarde ? `${de(proveedor)} está tardando demasiado. Espera un minuto y vuelve a probar.` : `No se pudo conectar con ${de(proveedor)}. Revisa la conexión y vuelve a probar.`);
    }
  }
  if (r ? !r.ok : estado !== 200) {
    console.error(de(proveedor), estado, cuerpo.slice(0, 500));
    throw new ErrorDelModelo(aviso(proveedor, estado, cuerpo));
  }

  let resto = '';
  for await (const parte of r?.body?.pipeThrough(new TextDecoderStream()) ?? []) {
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
