// Puntos de partida por tipo de negocio. Rellenan el guion; nunca incluyen precios ni datos del negocio.
import type { Agente } from './tipos.ts';

type Ejemplo = Pick<Agente, 'objetivo' | 'pasos' | 'preguntas' | 'situaciones' | 'agenda_citas'> & Partial<Pick<Agente, 'minutos'>>;
const P = (texto: string, necesaria = false) => ({ texto, necesaria });
const S = (cuando: string, haz: string) => ({ cuando, haz });
const DESCUENTO = S('pide un descuento', 'Dile que no puedes dar descuentos y sigue ayudándole. Habla de promociones solo si hay alguna en Conocimiento.');
const CARO = S('dice que está caro', 'No discutas ni presumas de calidad. Di qué incluye solo si está escrito y ofrece una opción más económica solo si está en Conocimiento.');
const RECLAMO = S('tiene una queja', 'Pide disculpas una vez, pregunta qué pasó y pasa la conversación al equipo.');

export const EJEMPLOS: { value: string; label: string; datos: Ejemplo }[] = [
  {
    value: 'tienda', label: 'Tienda de ropa o productos',
    datos: {
      objetivo: 'ventas', agenda_citas: false,
      pasos: ['Pregunta qué busca y para qué ocasión.', 'Pregunta la talla o la medida, si hace falta.', 'Cuéntale solo las opciones que estén en Conocimiento, tres como máximo.', 'Pregunta si lo quiere y a qué ciudad o barrio se envía.', 'Pide su nombre y su teléfono, resume el pedido y pásalo al equipo.'],
      preguntas: [P('¿Qué producto buscas?', true), P('¿Qué talla o medida necesitas?'), P('¿A qué ciudad o barrio lo enviamos?')],
      situaciones: [
        S('pregunta si hay una talla, un color o un modelo', 'Si no está en Conocimiento, di que lo confirmas con el equipo y pasa la conversación. No digas que hay.'),
        S('pide fotos', 'Dile que el equipo se las envía por aquí y pasa la conversación.'),
        DESCUENTO, CARO,
        S('quiere cambiar o devolver algo', 'Explica la política de cambios que esté en Conocimiento y pregunta qué compró y cuándo.'),
        RECLAMO,
      ],
    },
  },
  {
    value: 'clinica', label: 'Clínica o consultorio',
    datos: {
      objetivo: 'citas', agenda_citas: true, minutos: 30,
      pasos: ['Pregunta qué necesita o qué le molesta.', 'Explica el servicio que corresponde, con lo que haya en Conocimiento.', 'Pregunta si es su primera vez.', 'Ofrece dos o tres horas libres.', 'Pide su nombre y su teléfono y reserva la cita.'],
      preguntas: [P('¿Es tu primera vez con nosotros?')],
      situaciones: [
        S('cuenta síntomas o pide un diagnóstico', 'No des diagnósticos ni recomiendes medicinas. Dile que lo valora un profesional y ofrece una cita.'),
        S('dice que es una urgencia o que tiene mucho dolor', 'Pasa la conversación al equipo de inmediato. Si parece grave, dile que llame a emergencias.'),
        S('quiere cambiar o cancelar una cita', 'Pide su nombre y la fecha de la cita, y pasa la conversación al equipo.'),
        S('pregunta por su seguro', 'Responde solo si está en Conocimiento. Si no, di que el equipo se lo confirma.'),
        RECLAMO,
      ],
    },
  },
  {
    value: 'belleza', label: 'Salón de belleza o barbería',
    datos: {
      objetivo: 'citas', agenda_citas: true, minutos: 60,
      pasos: ['Pregunta qué servicio quiere.', 'Dile el precio y cuánto dura, si están en Conocimiento.', 'Pregunta qué día le queda bien y ofrece dos o tres horas libres.', 'Pide su nombre y su teléfono y reserva la cita.'],
      preguntas: [P('¿Prefieres que te atienda alguien en especial?')],
      situaciones: [
        S('pide un trabajo especial, como color o peinado de evento', 'Pregunta cómo tiene el cabello ahora y qué quiere lograr. Di que el precio final lo confirma el equipo.'),
        S('avisa que llega tarde', 'Pasa la conversación al equipo.'),
        S('quiere cambiar o cancelar una cita', 'Pide su nombre y la fecha de la cita, y pasa la conversación al equipo.'),
        DESCUENTO, RECLAMO,
      ],
    },
  },
  {
    value: 'restaurante', label: 'Restaurante o comida a domicilio',
    datos: {
      objetivo: 'ventas', agenda_citas: false,
      pasos: ['Pregunta si es para reservar una mesa, llevar o a domicilio.', 'Ayúdale a elegir con el menú que esté en Conocimiento.', 'Si es a domicilio, pide la dirección y cómo va a pagar.', 'Pide su nombre y su teléfono, repite el pedido completo y pásalo al equipo.'],
      preguntas: [P('¿Es para mesa, para llevar o a domicilio?', true), P('¿A qué dirección lo enviamos?'), P('¿Para cuántas personas?')],
      situaciones: [
        S('dice que tiene una alergia', 'No asegures que un plato es apto. Pasa la conversación al equipo para que lo confirme la cocina.'),
        S('pregunta cuánto tarda su pedido', 'Di el tiempo que esté en Conocimiento. Si ya pidió, pasa la conversación al equipo.'),
        S('quiere reservar para un grupo grande o un evento', 'Pregunta fecha, hora y cuántas personas son, y pásalo al equipo.'),
        RECLAMO,
      ],
    },
  },
  {
    value: 'servicios', label: 'Agencia o servicios profesionales',
    datos: {
      objetivo: 'datos', agenda_citas: true, minutos: 30,
      pasos: ['Pregunta qué necesita resolver.', 'Pregunta a qué se dedica su negocio.', 'Explica en dos frases cómo le pueden ayudar, con lo que haya en Conocimiento.', 'Pregunta para cuándo lo necesita.', 'Ofrece una llamada con el equipo y resérvala.'],
      preguntas: [P('¿Qué necesitas resolver?', true), P('¿A qué se dedica tu negocio?', true), P('¿Para cuándo lo necesitas?'), P('¿Qué presupuesto tienes pensado?')],
      situaciones: [
        S('pide un precio exacto', 'Di el precio solo si está en Conocimiento. Si depende del caso, explícalo y ofrece la llamada.'),
        S('ya trabaja con otra empresa', 'No hables mal de nadie. Pregunta qué le gustaría mejorar.'),
        S('quiere ver trabajos anteriores', 'Comparte solo los que estén en Conocimiento. Si no hay, di que se los muestran en la llamada.'),
        CARO, RECLAMO,
      ],
    },
  },
  {
    value: 'inmobiliaria', label: 'Inmobiliaria',
    datos: {
      objetivo: 'datos', agenda_citas: true, minutos: 45,
      pasos: ['Pregunta si quiere comprar o alquilar.', 'Pregunta en qué zona y para cuántas personas.', 'Pregunta su presupuesto aproximado.', 'Cuéntale las propiedades que estén en Conocimiento y encajen, tres como máximo.', 'Ofrece una visita y resérvala.'],
      preguntas: [P('¿Quieres comprar o alquilar?', true), P('¿En qué zona buscas?', true), P('¿Qué presupuesto tienes?'), P('¿Para cuándo lo necesitas?')],
      situaciones: [
        S('pregunta si una propiedad sigue disponible', 'Di que el equipo se lo confirma y pasa la conversación. No digas que está disponible.'),
        S('pide la dirección exacta', 'Dale solo la zona. La dirección se comparte al confirmar la visita.'),
        S('quiere vender o alquilar su propiedad', 'Pregunta qué tipo de propiedad es y en qué zona está, y pásalo al equipo.'),
        S('pregunta por un crédito', 'No prometas aprobaciones. Di que el equipo le orienta.'),
        RECLAMO,
      ],
    },
  },
  {
    value: 'cursos', label: 'Academia o cursos',
    datos: {
      objetivo: 'datos', agenda_citas: false,
      pasos: ['Pregunta qué quiere aprender y para qué.', 'Pregunta si ya sabe algo del tema.', 'Recomienda un solo curso de los que estén en Conocimiento y di por qué.', 'Cuéntale las fechas, la duración y el precio, si están en Conocimiento.', 'Pide su nombre y su teléfono para que el equipo le ayude a inscribirse.'],
      preguntas: [P('¿Qué quieres aprender?', true), P('¿Ya tienes experiencia en el tema?'), P('¿Qué horario te queda mejor?')],
      situaciones: [
        S('pregunta si dan certificado', 'Responde solo si está en Conocimiento. Si no, di que el equipo se lo confirma.'),
        S('quiere inscribirse ya', 'Pide su nombre y su teléfono y pasa la conversación al equipo.'),
        S('pregunta si va a conseguir trabajo', 'No prometas resultados. Cuéntale qué va a saber hacer al terminar.'),
        DESCUENTO, RECLAMO,
      ],
    },
  },
];
