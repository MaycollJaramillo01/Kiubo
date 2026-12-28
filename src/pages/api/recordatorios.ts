import type { APIRoute } from 'astro';
import { rondaDelDia } from '../../lib/recordatorios.ts';

// La abre la tarea diaria de Vercel (vercel.json). Cualquiera puede llamarla: no recibe ni devuelve datos, y solo la primera del día hace algo.
export const GET: APIRoute = async () => {
  await rondaDelDia();
  return Response.json({ listo: true }, { headers: { 'Cache-Control': 'no-store' } });
};
