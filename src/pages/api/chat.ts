import type { APIRoute } from 'astro';
import { z } from 'astro/zod';
import { atender } from '../../lib/agente.ts';
import { agregarMensaje, crearConversacion, leerConversacion } from '../../lib/datos.ts';
import type { Evento } from '../../lib/tipos.ts';

const entrada = z.object({ conversacion: z.number().int().positive().nullish(), texto: z.string().trim().min(1).max(2000) });

// Recibe el mensaje del cliente y devuelve la respuesta por partes, una línea JSON por evento.
export const POST: APIRoute = async ({ request }) => {
  const r = entrada.safeParse(await request.json().catch(() => null));
  if (!r.success) return Response.json({ message: 'Escribe un mensaje de hasta 2000 caracteres.' }, { status: 400 });

  const id = r.data.conversacion ?? (await crearConversacion());
  if (r.data.conversacion && !(await leerConversacion(id))) return Response.json({ message: 'Esa conversación ya no existe.' }, { status: 404 });
  await agregarMensaje(id, 'cliente', r.data.texto);

  const corte = new AbortController();
  const eventos = atender(id, corte.signal);
  const linea = (e: Evento) => new TextEncoder().encode(`${JSON.stringify(e)}\n`);

  return new Response(
    new ReadableStream({
      start: (c) => c.enqueue(linea({ tipo: 'conversacion', id })),
      async pull(c) {
        const { value, done } = await eventos.next();
        if (corte.signal.aborted) return;
        if (done) c.close();
        else c.enqueue(linea(value));
      },
      cancel() {
        corte.abort();
        void eventos.return(undefined);
      },
    }),
    { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' } },
  );
};
