import type { APIRoute } from 'astro';
import { leerAgente } from '../lib/datos.ts';
import { sitioDe, tinta } from '../lib/web.ts';
import chat from '@iconify-icons/ph/chat-circle-text';
import cerrar from '@iconify-icons/ph/x';
import codigo from '../web/burbuja.js?raw';

// El código que se pega en tu página. Lleva tu color y tu título: si los cambias en Kiubo, no hay que volver a pegarlo.
export const GET: APIRoute = async ({ url }) => {
  const { web_activo, web_titulo, web_color } = await leerAgente();
  const datos = { iconos: { chat, cerrar }, origen: sitioDe(url), titulo: web_titulo || 'Escríbenos', color: web_color, tinta: tinta(web_color) };
  return new Response(web_activo ? codigo.replace('(() => {', () => `(() => {\n  const KIUBO = ${JSON.stringify(datos)};`) : '/* El chat está apagado en Kiubo. */', {
    headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' },
  });
};
