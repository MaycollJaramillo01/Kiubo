import type { APIRoute } from 'astro';
import { z } from 'astro/zod';
import { atender } from '../../lib/agente.ts';
import { agregarMensaje, crearConversacion, leerAgente, leerConversacion } from '../../lib/datos.ts';
import { avisoDeDatos } from '../../lib/permiso.ts';
import type { Evento } from '../../lib/tipos.ts';

const entrada = z.object({ conversacion: z.number().int().positive().nullish(), texto: z.string().trim().min(1).max(2000), permiso: z.string().max(4000).optional() });

// Recibe el mensaje del cliente y devuelve la respuesta por partes, una línea JSON por evento.
export const POST: APIRoute = async ({ request }) => {
  const r = entrada.safeParse(await request.json().catch(() => null));
  if (!r.success) return Response.json({ message: 'Escribe un mensaje de hasta 2000 caracteres.' }, { status: 400 });

  let permiso = '';
  if (!r.data.conversacion) {
    // Sin permiso no se guarda nada. Se compara el texto: lo que aceptó tiene que ser lo que se guarda.
    const a = await leerAgente();
    if (a.pide_permiso) permiso = avisoDeDatos(a);
    if (permiso && permiso !== r.data.permiso) return Response.json({ message: 'Antes de escribir hay que aceptar el aviso de datos. Recarga la página para leerlo.' }, { status: 403 });
  }
  const id = r.data.conversacion ?? (await crearConversacion(permiso));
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
