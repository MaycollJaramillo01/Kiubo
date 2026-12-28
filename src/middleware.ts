import { defineMiddleware } from 'astro:middleware';
import { GALLETA, sesionValida } from './lib/sesion.ts';

// «/api/chat» decide por su cuenta: el chat de prueba pide sesión y el de tu página no.
// «/api/recordatorios» la abre Vercel cada mañana. No muestra nada y solo hace algo una vez al día.
const PUBLICAS = ['/entrar', '/privacidad', '/chat', '/burbuja.js', '/api/chat', '/api/recordatorios', '/_actions/entrar', '/_actions/estrenar'];

export const onRequest = defineMiddleware(async (ctx, next) => {
  const ruta = ctx.url.pathname.replace(/\/$/, '') || '/';
  if (!PUBLICAS.includes(ruta) && !(await sesionValida(ctx.cookies.get(GALLETA)?.value))) {
    if (ruta.startsWith('/api/') || ruta.startsWith('/_actions/'))
      return Response.json({ type: 'AstroActionError', code: 'UNAUTHORIZED', message: 'Tu sesión terminó. Vuelve a entrar.' }, { status: 401 });
    return ctx.redirect('/entrar');
  }
  const r = await next();
  if (ruta !== '/chat') r.headers.set('X-Frame-Options', 'DENY'); // el chat sí va dentro de otras páginas
  r.headers.set('X-Content-Type-Options', 'nosniff');
  r.headers.set('Referrer-Policy', 'same-origin');
  return r;
});
