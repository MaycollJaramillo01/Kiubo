import { ActionError, defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import * as datos from '../lib/datos.ts';
import { borrarArticulo, guardarArticulo } from '../lib/conocimiento.ts';
import { ahora, hora, normalizar, sumarDias } from '../lib/fechas.ts';
import { activarSegundo, cambiarClave, cerrarAcceso, cerrarLosDemas, DURACION, entrar, estrenar, GALLETA, listarAccesos, prepararSegundo, quitarSegundo, salir } from '../lib/sesion.ts';
import { activarAvisos, olvidarFallas, probarAviso } from '../lib/avisos.ts';
import { cartaDeCita } from '../lib/aviso-cita.ts';
import { abrirBuzon, guardarBuzon, leerBuzon, olvidarBuzon, queFallo } from '../lib/correo.ts';
import { enviarPendientes, enviarUno, proximas, tomarRonda } from '../lib/recordatorios.ts';
import { conexion, elegirModelo, guardarClave, problemaConLaClave } from '../lib/modelo.ts';
import { leerPagina } from '../lib/pagina.ts';
import { ATIENDE, ETAPAS, LARGOS, MINIMO_CLAVE, MODELOS, MOMENTOS, OBJETIVOS, PIDE, TONOS, TRATOS } from '../lib/tipos.ts';

const id = z.number().int().positive();
const texto = (tope: number) => z.string().trim().max(tope, `Máximo ${tope} caracteres`);
const requerido = (tope: number, aviso: string) => texto(tope).min(1, aviso);
const etapa = z.enum(ETAPAS.map((e) => e.id));
const uno = <const V extends string>(lista: readonly { value: V }[]) => z.enum(lista.map((x) => x.value));
const media = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Elige una hora');

const correo = z.union([z.literal(''), z.email('Revisa el correo')]);

function existe<T>(fila: T | undefined): T {
  if (!fila) throw new ActionError({ code: 'NOT_FOUND', message: 'Ese registro ya no existe. Recarga la página.' });
  return fila;
}
// Sin datos, Astro rechaza la petición (403) detrás de un servidor con HTTPS. Por eso estas acciones reciben {}.
const nada = z.object({});
const borrar = (tarea: (id: number) => Promise<unknown>) => defineAction({ input: z.object({ id }), handler: async ({ id }) => void (await tarea(id)) });

const recordatorios = z.object({
  rec_activo: z.boolean(),
  rec_antes: z.boolean(),
  rec_mismo: z.boolean(),
  rec_negocio: requerido(80, 'Escribe cómo se llama tu negocio').regex(/^[^\r\n]*$/),
  rec_lugar: texto(200),
  rec_nota: texto(600),
});
const codigo = z.string().trim().max(20).default('');
function sinError<T>(r: T) {
  if (r && typeof r === 'object' && 'error' in r) throw new ActionError({ code: 'BAD_REQUEST', message: String(r.error) });
  return r as Exclude<T, { error: string }>;
}

const acceso = (tarea: typeof entrar, minimo: number) =>
  defineAction({
    input: z.object({ clave: z.string().min(minimo).max(200), codigo }),
    handler: async ({ clave, codigo }, ctx) => {
      const r = await tarea(clave, codigo, ctx.request.headers.get('user-agent') ?? '');
      if ('error' in r) throw new ActionError({ code: 'UNAUTHORIZED', message: r.error });
      if ('pideCodigo' in r) return r;
      ctx.cookies.set(GALLETA, r.ficha, { httpOnly: true, sameSite: 'lax', secure: import.meta.env.PROD, path: '/', maxAge: DURACION });
    },
  });

export const server = {
  entrar: acceso(entrar, 0),
  estrenar: acceso(estrenar, MINIMO_CLAVE),
  salir: defineAction({
    input: nada,
    handler: async (_, ctx) => {
      await salir(ctx.cookies.get(GALLETA)?.value);
      ctx.cookies.delete(GALLETA, { path: '/' });
    },
  }),

  seguridad: {
    clave: defineAction({
      input: z.object({ actual: z.string().max(200), nueva: z.string().min(MINIMO_CLAVE, `Usa ${MINIMO_CLAVE} letras o más. Una frase corta sirve.`).max(200) }),
      handler: async ({ actual, nueva }, ctx) => {
        const ficha = ctx.cookies.get(GALLETA)?.value;
        sinError(await cambiarClave(actual, nueva, ficha));
        return listarAccesos(ficha);
      },
    }),
    preparar: defineAction({ input: nada, handler: () => prepararSegundo() }),
    activar: defineAction({ input: z.object({ codigo }), handler: async ({ codigo }) => sinError(await activarSegundo(codigo)) }),
    quitar: defineAction({ input: z.object({ codigo }), handler: async ({ codigo }) => sinError(await quitarSegundo(codigo)) }),
    cerrar: defineAction({
      input: z.object({ id: id.optional() }), // sin id, todas menos esta
      handler: async ({ id }, ctx) => {
        const ficha = ctx.cookies.get(GALLETA)?.value;
        await (id ? cerrarAcceso(id) : cerrarLosDemas(ficha));
        return listarAccesos(ficha);
      },
    }),
  },

  contactos: {
    guardar: defineAction({
      input: z.object({
        id: id.optional(),
        nombre: requerido(120, 'Escribe el nombre'),
        telefono: texto(40),
        correo,
        etiquetas: z.array(requerido(40, 'Etiqueta vacía')).max(20),
        notas: texto(5000),
      }),
      handler: async (c) => existe(await datos.guardarContacto(c)),
    }),
    borrar: borrar(datos.borrarContacto),
    borrarTodo: borrar(datos.borrarPersona),
  },

  oportunidades: {
    guardar: defineAction({
      input: z.object({
        id: id.optional(),
        titulo: requerido(160, 'Escribe qué quiere el cliente'),
        contacto_id: id.nullable(),
        valor: z.number().int().min(0).max(1_000_000_000),
        etapa,
      }),
      handler: async (o) => existe(await datos.guardarOportunidad(o)),
    }),
    mover: defineAction({ input: z.object({ id, etapa }), handler: (o) => datos.moverOportunidad(o.id, o.etapa) }),
    borrar: borrar(datos.borrarOportunidad),
  },

  citas: {
    guardar: defineAction({
      input: z.object({
        id: id.optional(),
        titulo: requerido(160, 'Escribe el motivo de la cita'),
        contacto_id: id.nullable(),
        inicio: z.string().transform((v, ctx) => {
          const f = normalizar(v);
          if (!f) ctx.addIssue({ code: 'custom', message: 'Elige día y hora' });
          return f ?? '';
        }),
        minutos: z.number().int().min(5).max(720),
        notas: texto(2000),
        estado: z.enum(['pendiente', 'confirmada']),
      }),
      handler: async (c) => {
        const choque = await datos.citaQueChoca(c.inicio, c.minutos, c.id);
        if (choque) throw new ActionError({ code: 'CONFLICT', message: `A las ${hora(choque.inicio)} ya tienes «${choque.titulo}».` });
        return existe(await datos.guardarCita(c));
      },
    }),
    borrar: borrar(datos.borrarCita),
  },

  articulos: {
    guardar: defineAction({
      input: z.object({
        id: id.optional(),
        titulo: requerido(160, 'Escribe un título'),
        contenido: requerido(200_000, 'Escribe el contenido'),
        activo: z.boolean(),
        origen: texto(2000).optional(),
      }),
      handler: async (a) => existe(await guardarArticulo(a)),
    }),
    leerPagina: defineAction({ input: z.object({ url: requerido(2000, 'Escribe la dirección de tu página') }), handler: async ({ url }) => sinError(await leerPagina(url)) }),
    borrar: borrar(borrarArticulo),
  },

  agente: {
    guardar: defineAction({
      input: z.object({
        nombre: requerido(60, 'Escribe el nombre del agente'),
        negocio: texto(1000),
        tono: uno(TONOS),
        comportamiento: texto(6000),
        limites: texto(6000),
        saludo: texto(500),
        activo: z.boolean(),
        guarda_contactos: z.boolean(),
        agenda_citas: z.boolean(),
        pasa_a_persona: z.boolean(),
        objetivo: uno(OBJETIVOS),
        trato: uno(TRATOS),
        largo: uno(LARGOS),
        emojis: z.boolean(),
        pasos: z.array(requerido(500, 'Paso vacío')).max(12),
        ejemplos: z.array(z.object({ cliente: requerido(500, 'Falta lo que escribe el cliente'), agente: requerido(1000, 'Falta la respuesta') })).max(10),
        pide_telefono: uno(PIDE),
        pide_correo: uno(PIDE),
        preguntas: z.array(z.object({ texto: requerido(200, 'Pregunta vacía'), necesaria: z.boolean() })).max(10),
        momento: uno(MOMENTOS),
        situaciones: z.array(z.object({ cuando: requerido(300, 'Falta la situación'), haz: requerido(1000, 'Falta qué hacer') })).max(25),
        minutos: z.number().int().min(5).max(480),
        anticipacion: z.number().int().min(0).max(336),
        horario: z.array(z.object({ desde: media, hasta: media }).refine((f) => f.desde < f.hasta, 'La hora de cierre va después de la de apertura').nullable()).length(7),
        cambia_citas: z.boolean(),
        atiende: uno(ATIENDE),
        mensaje_fuera: requerido(500, 'Escribe qué le dice al cliente'),
        espera: z.number().int().min(1).max(10),
        cuando_pasa: texto(2000),
        mensaje_pasa: texto(500),
        pausa: z.number().int().min(0).max(720),
        pide_permiso: z.boolean(),
        responsable: texto(160),
        direccion: texto(200),
        correo_datos: correo,
        telefono_datos: texto(40),
        tope_persona: z.number().int().min(1).max(1000),
        tope_dia: z.number().int().min(1).max(100_000),
      }),
      // El chat para tu página se cambia en otra pantalla: aquí se deja como esté.
      handler: async (a) => datos.guardarAgente({ ...(await datos.leerAgente()), ...a }),
    }),
    web: defineAction({
      input: z.object({
        web_activo: z.boolean(),
        web_titulo: requerido(30, 'Escribe un título'),
        web_color: z.string().regex(/^#[0-9a-f]{6}$/i, 'Elige un color'),
      }),
      handler: async (w) => datos.guardarAgente({ ...(await datos.leerAgente()), ...w }),
    }),
  },

  conexion: {
    guardar: defineAction({
      input: z.object({
        proveedor: uno(MODELOS),
        clave: z.string().trim().min(1, 'Pega la clave').max(300, 'Eso no parece una clave').regex(/^\S*$/, 'La clave no lleva espacios'),
      }).superRefine(async ({ proveedor, clave }, ctx) => {
        if (!clave || clave.length > 300 || /\s/.test(clave)) return; // ya tiene su aviso
        const problema = await problemaConLaClave(proveedor, clave);
        if (problema) ctx.addIssue({ code: 'custom', path: ['clave'], message: problema });
      }),
      handler: async ({ proveedor, clave }) => {
        await guardarClave(proveedor, clave);
        return conexion();
      },
    }),
    elegir: defineAction({
      input: z.object({ proveedor: uno(MODELOS) }),
      handler: async ({ proveedor }) => {
        if (!(await conexion()).claves[proveedor].origen) throw new ActionError({ code: 'BAD_REQUEST', message: 'Primero pega la clave de ese modelo.' });
        await elegirModelo(proveedor);
        return conexion();
      },
    }),
  },

  avisos: {
    revisado: defineAction({ input: nada, handler: () => olvidarFallas() }),
    activar: defineAction({ input: z.object({ si: z.boolean() }), handler: ({ si }) => activarAvisos(si) }),
    probar: defineAction({
      input: nada,
      handler: () => probarAviso().catch(() => {
        throw new ActionError({ code: 'BAD_REQUEST', message: 'No se pudo enviar el aviso. Vuelve a probar en un momento.' });
      }),
    }),
  },

  recordatorios: {
    conectar: defineAction({
      input: z.object({
        correo: z.email('Revisa el correo'),
        clave: requerido(200, 'Pega la contraseña'),
        servidor: z.string().trim().toLowerCase().max(200).regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, 'Escríbelo así: smtp.tunegocio.com'),
      }),
      handler: async (b) => sinError(await guardarBuzon(b)),
    }),
    desconectar: defineAction({
      input: nada,
      handler: async () => {
        await olvidarBuzon();
        await datos.guardarAgente({ ...(await datos.leerAgente()), rec_activo: false });
      },
    }),
    guardar: defineAction({
      input: recordatorios,
      handler: async (r) => {
        const antes = await datos.leerAgente();
        if (r.rec_activo && !(await leerBuzon())) throw new ActionError({ code: 'BAD_REQUEST', message: 'Primero conecta tu correo.' });
        if (r.rec_activo && !r.rec_antes && !r.rec_mismo) throw new ActionError({ code: 'BAD_REQUEST', message: 'Elige cuándo enviarlos: el día antes, el mismo día o los dos.' });
        await datos.guardarAgente({ ...antes, ...r });
        if (r.rec_activo && !antes.rec_activo) await tomarRonda();
        return proximas({ ...antes, ...r });
      },
    }),
    // Te llega a ti, con lo que haya en pantalla aunque no lo hayas guardado.
    probar: defineAction({
      input: recordatorios,
      handler: async (r) => {
        const buzon = await abrirBuzon(r.rec_negocio).catch((e) => sinError({ error: queFallo(e).texto }));
        if (!buzon) throw new ActionError({ code: 'BAD_REQUEST', message: 'Primero conecta tu correo.' });
        const carta = cartaDeCita({ ...(await datos.leerAgente()), ...r }, { titulo: 'Cita de prueba', inicio: `${sumarDias(ahora(), 1)}T10:00:00` }, 'Ana', ahora());
        await buzon.mandar({ para: buzon.correo, nombre: 'Ana', ...carta }).catch((e) => sinError({ error: queFallo(e).texto })).finally(buzon.cerrar);
      },
    }),
    enviar: defineAction({
      input: z.object({ id }),
      handler: async ({ id }) => {
        sinError(await enviarUno(id));
        return proximas(await datos.leerAgente());
      },
    }),
    pendientes: defineAction({ input: nada, handler: async () => ({ ...(await enviarPendientes()), lista: await proximas(await datos.leerAgente()) }) }),
  },

  conversaciones: {
    listar: defineAction({ input: nada, handler: () => datos.listarConversaciones() }),
    leer: defineAction({
      input: z.object({ id }),
      handler: async ({ id }) => {
        const conversacion = existe(await datos.leerConversacion(id));
        const contacto = conversacion.contacto_id ? await datos.leerContacto(conversacion.contacto_id) : undefined;
        return { conversacion, mensajes: await datos.leerMensajes(id), contacto };
      },
    }),
    responder: defineAction({
      input: z.object({ id, texto: requerido(4000, 'Escribe la respuesta') }),
      handler: async ({ id, texto }) => {
        existe(await datos.leerConversacion(id));
        await datos.responderComoPersona(id, texto);
      },
    }),
    modo: defineAction({
      // «horas»: cuándo vuelve el agente. Cero: cuando tú lo actives. Sin decirlo, lo que se eligió en Creación.
      input: z.object({ id, modo: z.enum(['agente', 'persona']), horas: z.number().int().min(0).max(720).optional() }),
      handler: async ({ id, modo, horas }) => (horas === undefined ? datos.cambiarModo(id, modo) : datos.cambiarModo(id, modo, (await datos.leerConversacion(id))?.motivo, datos.dentroDe(horas))),
    }),
    borrar: borrar(datos.borrarConversacion),
  },
};
