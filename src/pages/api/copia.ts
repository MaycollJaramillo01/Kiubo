import type { APIRoute } from 'astro';
import { copia } from '../../lib/copia.ts';

export const GET: APIRoute = async ({ url }) => {
  const c = await copia(url.searchParams.get('de') ?? '');
  if (!c) return Response.json({ message: 'Esa copia no existe.' }, { status: 404 });
  // Por partes: Vercel no deja enviar más de 4,5 MB de una sola vez.
  return new Response(new Blob([c.texto]).stream(), {
    headers: { 'Content-Type': `${c.tipo}; charset=utf-8`, 'Content-Disposition': `attachment; filename="${c.archivo}"`, 'Cache-Control': 'no-store' },
  });
};
