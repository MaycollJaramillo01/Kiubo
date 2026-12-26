import { defineMiddleware } from 'astro:middleware';
import { GALLETA, sesionValida } from './lib/sesion.ts';

const PUBLICAS = ['/entrar', '/privacidad', '/_actions/entrar', '/_actions/estrenar'];

export const onRequest = defineMiddleware(async (ctx, next) => {
  const ruta = ctx.url.pathname.replace(/\/$/, '') || '/';
  if (!PUBLICAS.includes(ruta) && !(await sesionValida(ctx.cookies.get(GALLETA)?.value))) {
    if (ruta.startsWith('/api/') || ruta.startsWith('/_actions/'))
      return Response.json({ type: 'AstroActionError', code: 'UNAUTHORIZED', message: 'Tu sesión terminó. Vuelve a entrar.' }, { status: 401 });
    return ctx.redirect('/entrar');
  }
  const r = await next();
  r.headers.set('X-Frame-Options', 'DENY');
  r.headers.set('X-Content-Type-Options', 'nosniff');
  r.headers.set('Referrer-Policy', 'same-origin');
  return r;
});
