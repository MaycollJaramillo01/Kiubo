// El único archivo que habla con la IA que redacta las respuestas. Se elige en Creación, parte Conexión.
import { setTimeout as esperar } from 'node:timers/promises';
import Anthropic from '@anthropic-ai/sdk';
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
    const model = process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-super-vl-120b-a12b';
    // Sin razonamiento previo: contesta antes.
    return { url: process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1', tope: 'max_tokens', ajustes: { model, temperature: 0.3, ...(model.startsWith('nvidia/nemotron') && { chat_template_kwargs: { enable_thinking: false } }) } };
  },
  // Con razonamiento, este modelo no acepta herramientas por esta vía.
  openai: () => ({ url: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1', tope: 'max_completion_tokens', ajustes: { model: 'gpt-6-luna', reasoning_effort: 'none' } }),
};
const de = (p: Proveedor) => MODELOS.find((m) => m.value === p)!.de;

// La clave del servidor (.env, o las variables de Vercel) manda sobre la que se pega en pantalla. La de pantalla queda en la base sin cifrar: si es la misma, esa copia sobra y se borra.
const EN_SERVIDOR = { nvidia: 'NVIDIA_API_KEY', claude: 'ANTHROPIC_API_KEY', openai: 'OPENAI_API_KEY' } as const;
const delServidor = (p: Proveedor) => process.env[EN_SERVIDOR[p]]?.trim() ?? '';
for (const { value: p } of MODELOS) if (delServidor(p)) await correr('DELETE FROM conexiones WHERE nombre = ? AND clave = ?', p, delServidor(p));
// En «conexiones» está la clave de cada servicio y, en «modelo», cuál se usa.
const guardado = async () => Object.fromEntries((await todas<{ nombre: string; clave: string }>('SELECT nombre, clave FROM conexiones')).map((f) => [f.nombre, f.clave])) as Record<string, string | undefined>;
const enUso = (g: Awaited<ReturnType<typeof guardado>>): { proveedor: Proveedor; clave: string } => {
  const proveedor = MODELOS.find((m) => m.value === g.modelo)?.value ?? (delServidor('claude') ? 'claude' : 'nvidia');
  return { proveedor, clave: delServidor(proveedor) || g[proveedor] || '' };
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
      return [p, { origen: delServidor(p) ? 'archivo' : clave ? 'pantalla' : null, fin: clave.slice(-4) }];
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
const claude = (clave: string) => new Anthropic({ apiKey: clave, authToken: null, maxRetries: 6 }); // si hay muchos clientes a la vez, espera lo que Claude le pida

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
    max_tokens: 8000, // lo que piensa antes de contestar también cuenta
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

// Lo que contestó el modelo, entero: antes de enviarlo hay que comprobarlo.
// Si el servicio está saturado, vuelve a pedirlo hasta «limite».
// Casi siempre contesta en menos de 6 segundos. Pasado «colgado» lo pide otra vez sin soltar la primera, porque desde aquí no se sabe si se colgó o va lento: vale la que llegue antes.
export async function pedirModelo(mensajes: MensajeModelo[], herramientas: object[], corte: AbortSignal, limite: number, colgado = 8000): Promise<{ texto: string; llamadas: Llamada[] }> {
  const { proveedor, clave } = enUso(await guardado());
  if (!clave) throw new ErrorDelModelo(`Falta la clave de ${de(proveedor)}. Pégala en Creación, en la parte Conexión.`);
  const tools = herramientas as Herramienta[];
  const senal = AbortSignal.any([corte, AbortSignal.timeout(Math.max(1000, limite + 12_000 - Date.now()))]);

  let texto = '';
  let llamadas: Llamada[] = [];
  let estado = 200;
  let cuerpo = '';
  try {
    if (proveedor === 'claude') llamadas = await pedirAClaude(clave, mensajes, tools, senal);
    else {
      for (let pausa = PAUSA; ; pausa += PAUSA) {
        const llego = new AbortController();
        const alto = AbortSignal.any([senal, llego.signal]);
        const pedir = async (espera: number) => {
          await esperar(espera, undefined, { signal: alto });
          const r = await llamar(proveedor, clave, 2000, { messages: mensajes, tools, tool_choice: 'required' }, alto);
          if (espera && !r.ok) await new Promise(() => {}); // la segunda rebotó: sigue contando la primera
          return { r, t: await r.text() };
        };
        const { r, t } = await Promise.race([0, colgado, colgado * 3].map(pedir)).finally(() => llego.abort());
        estado = r.status;
        cuerpo = t;
        if (!SATURADO.includes(estado) || SIN_SALDO.test(cuerpo) || Date.now() + pausa >= limite) break;
        await esperar(pausa, undefined, { signal: corte }); // cada vez más: las solicitudes rechazadas también cuentan
      }
      const m = estado === 200 ? JSON.parse(cuerpo).choices?.[0]?.message : undefined;
      texto = m?.content ?? '';
      llamadas = m?.tool_calls ?? [];
    }
  } catch (error) {
    if (corte.aborted || error instanceof ErrorDelModelo) throw error;
    if (error instanceof Anthropic.APIError && error.status) {
      estado = error.status;
      cuerpo = error.message;
    } else {
      console.error(de(proveedor), error);
      const tarde = senal.aborted || error instanceof Anthropic.APIUserAbortError || error instanceof Anthropic.APIConnectionTimeoutError;
      throw new ErrorDelModelo(tarde ? `${de(proveedor)} está tardando demasiado. Espera un minuto y vuelve a probar.` : `No se pudo conectar con ${de(proveedor)}. Revisa la conexión y vuelve a probar.`);
    }
  }
  if (estado !== 200) {
    console.error(de(proveedor), estado, cuerpo.slice(0, 500));
    throw new ErrorDelModelo(aviso(proveedor, estado, cuerpo));
  }

  // Si se cortó a la mitad no es JSON, y el servicio rechazaría la conversación entera al devolvérselo.
  for (const { function: f } of llamadas)
    try {
      JSON.parse(f.arguments);
    } catch {
      f.arguments = '{}';
    }
  return { texto, llamadas };
}
