// La puerta del chat. La usan el chat para tu página, que ve cualquiera, y el chat de prueba, que pide tu sesión.
import { randomBytes } from 'node:crypto';
import type { APIRoute } from 'astro';
import { z } from 'astro/zod';
import { atender } from '../../lib/agente.ts';
import { agregarMensaje, crearConversacion, leerAgente, leerMensajes, leerPorFicha } from '../../lib/datos.ts';
import { ahora } from '../../lib/fechas.ts';
import { avisoDeDatos } from '../../lib/permiso.ts';
import { GALLETA, sesionValida, vaMuyRapido } from '../../lib/sesion.ts';
import type { Evento } from '../../lib/tipos.ts';

const entrada = z.object({ ficha: z.string().max(100).nullish(), prueba: z.boolean().default(false), texto: z.string().trim().min(1).max(2000), permiso: z.string().max(4000).optional() });
const no = (status: number, message: string) => Response.json({ message }, { status });
const YA_NO = 'Esa conversación ya no existe.';

// Lo que un visitante no debe ver: qué hace el agente por dentro ni por qué falló.
const paraTodos = (e: Evento): Evento | null =>
  e.tipo === 'accion' ? null : e.tipo === 'error' ? { tipo: 'error', texto: 'No pude contestar. Espera un momento y vuelve a escribir.' } : e;

export const GET: APIRoute = async ({ request, cookies }) => {
  const v = await leerPorFicha(request.headers.get('x-ficha') ?? '');
  if (!v) return no(404, YA_NO);
  const todo = v.canal === 'prueba' && (await sesionValida(cookies.get(GALLETA)?.value));
  const mensajes = await leerMensajes(v.id);
  return Response.json({ enPausa: v.modo === 'persona' && (!v.vuelve || v.vuelve > ahora()), mensajes: todo ? mensajes : mensajes.filter((m) => m.autor !== 'sistema') }, { headers: { 'Cache-Control': 'no-store' } });
};

// Recibe el mensaje del cliente y devuelve la respuesta por partes, una línea JSON por evento.
export const POST: APIRoute = async ({ request, cookies, clientAddress }) => {
  if (Number(request.headers.get('content-length')) > 40_000) return no(413, 'Ese mensaje es demasiado largo.');
  const r = entrada.safeParse(await request.json().catch(() => null));
  if (!r.success) return no(400, 'Escribe un mensaje de hasta 2000 caracteres.');
  const { ficha, prueba, texto } = r.data;
  if (prueba && !(await sesionValida(cookies.get(GALLETA)?.value))) return no(401, 'Tu sesión terminó. Vuelve a entrar.');
  const a = await leerAgente();
  if (!prueba && !a.web_activo) return no(403, 'Este chat está cerrado por ahora.');
  if (!prueba && (await vaMuyRapido(clientAddress, !ficha))) return no(429, 'Hay demasiados mensajes seguidos. Espera unos minutos y vuelve a escribir.');

  const v = ficha ? await leerPorFicha(ficha) : undefined;
  if (ficha && !v) return no(404, YA_NO);
  // Sin permiso no se guarda nada. Se compara el texto: lo que aceptó tiene que ser lo que se guarda.
  const permiso = !v && a.pide_permiso ? avisoDeDatos(a) : '';
  if (permiso && permiso !== r.data.permiso) return no(403, 'Antes de escribir hay que aceptar el aviso de datos. Recarga la página para leerlo.');
  const suya = ficha || randomBytes(24).toString('base64url');
  const id = v?.id ?? (await crearConversacion(permiso, prueba ? 'prueba' : 'web', suya));
  const mensaje = await agregarMensaje(id, 'cliente', texto);

  const corte = new AbortController();
  let seFue = false;
  return new Response(
    new ReadableStream({
      async start(c) {
        const mandar = (e: Evento | null) => void (e && !seFue && c.enqueue(new TextEncoder().encode(`${JSON.stringify(e)}\n`)));
        mandar({ tipo: 'conversacion', ficha: suya });
        for await (const e of atender(id, corte.signal, mensaje)) mandar(prueba ? e : paraTodos(e));
        if (!seFue) c.close();
      },
      // Si un cliente cierra la página, el agente termina: la respuesta lo espera cuando vuelva.
      cancel() {
        seFue = true;
        if (prueba) corte.abort();
      },
    }),
    { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' } },
  );
};
