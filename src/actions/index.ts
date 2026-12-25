import { ActionError, defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import * as datos from '../lib/datos.ts';
import { borrarArticulo, guardarArticulo } from '../lib/conocimiento.ts';
import { hora, normalizar } from '../lib/fechas.ts';
import { DURACION, entrar, estrenar, GALLETA, salir } from '../lib/sesion.ts';
import { conexion, guardarClave, problemaConLaClave } from '../lib/nvidia.ts';
import { ETAPAS, LARGOS, MINIMO_CLAVE, MOMENTOS, OBJETIVOS, PIDE, TONOS, TRATOS } from '../lib/tipos.ts';

const id = z.number().int().positive();
const texto = (tope: number) => z.string().trim().max(tope, `Máximo ${tope} caracteres`);
const requerido = (tope: number, aviso: string) => texto(tope).min(1, aviso);
const etapa = z.enum(ETAPAS.map((e) => e.id));
const uno = <const V extends string>(lista: readonly { value: V }[]) => z.enum(lista.map((x) => x.value));
const media = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Elige una hora');

function existe<T>(fila: T | undefined): T {
  if (!fila) throw new ActionError({ code: 'NOT_FOUND', message: 'Ese registro ya no existe. Recarga la página.' });
  return fila;
}
// Sin datos, Astro rechaza la petición (403) detrás de un servidor con HTTPS. Por eso estas acciones reciben {}.
const nada = z.object({});
const borrar = (tarea: (id: number) => Promise<unknown>) => defineAction({ input: z.object({ id }), handler: async ({ id }) => void (await tarea(id)) });

const acceso = (tarea: typeof entrar, minimo: number) =>
  defineAction({
    input: z.object({ clave: z.string().min(minimo).max(200) }),
    handler: async ({ clave }, ctx) => {
      const r = await tarea(clave);
      if ('error' in r) throw new ActionError({ code: 'UNAUTHORIZED', message: r.error });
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

  contactos: {
    guardar: defineAction({
      input: z.object({
        id: id.optional(),
        nombre: requerido(120, 'Escribe el nombre'),
        telefono: texto(40),
        correo: z.union([z.literal(''), z.email('Revisa el correo')]),
        etiquetas: z.array(requerido(40, 'Etiqueta vacía')).max(20),
        notas: texto(5000),
      }),
      handler: async (c) => existe(await datos.guardarContacto(c)),
    }),
    borrar: borrar(datos.borrarContacto),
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
      }),
      handler: async (a) => existe(await guardarArticulo(a)),
    }),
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
        cuando_pasa: texto(2000),
        mensaje_pasa: texto(500),
      }),
      handler: (a) => datos.guardarAgente(a),
    }),
  },

  conexion: {
    guardar: defineAction({
      input: z.object({
        clave: z.string().trim().min(1, 'Pega la clave').max(300, 'Eso no parece una clave').regex(/^\S*$/, 'La clave no lleva espacios').superRefine(async (v, ctx) => {
          if (!v || v.length > 300 || /\s/.test(v)) return;
          const problema = await problemaConLaClave(v);
          if (problema) ctx.addIssue({ code: 'custom', message: problema });
        }),
      }),
      handler: async ({ clave }) => {
        await guardarClave(clave);
        return conexion();
      },
    }),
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
      input: z.object({ id, modo: z.enum(['agente', 'persona']) }),
      handler: ({ id, modo }) => datos.cambiarModo(id, modo),
    }),
    borrar: borrar(datos.borrarConversacion),
  },
};
