// Datos que comparten el servidor y las pantallas.
export const ETAPAS = [
  { id: 'nuevo', nombre: 'Nuevo' },
  { id: 'contactado', nombre: 'Contactado' },
  { id: 'propuesta', nombre: 'Propuesta' },
  { id: 'ganado', nombre: 'Ganado' },
] as const;
export type Etapa = (typeof ETAPAS)[number]['id'];

export const TONOS = [
  { value: 'cercano', label: 'Cercano', detalle: 'Con calidez y frases sencillas.' },
  { value: 'profesional', label: 'Profesional', detalle: 'Con respeto y precisión.' },
  { value: 'directo', label: 'Directo', detalle: 'Va al grano: responde primero y explica después.' },
] as const;
export type Tono = (typeof TONOS)[number]['value'];

// «detalle» se lee en pantalla; «orden» es lo que lee el agente.
export const OBJETIVOS = [
  { value: 'dudas', label: 'Resolver dudas', detalle: 'Que la persona se vaya con su pregunta respondida.', orden: 'Resolver la duda de la persona con claridad.' },
  { value: 'datos', label: 'Conseguir clientes', detalle: 'Averigua qué busca y guarda sus datos para que tu equipo le escriba.', orden: 'Entender qué busca la persona y conseguir sus datos para que el equipo le dé seguimiento.' },
  { value: 'citas', label: 'Reservar citas', detalle: 'Lleva la conversación hasta dejar una cita en el calendario.', orden: 'Llevar la conversación hasta reservar una cita.' },
  { value: 'ventas', label: 'Vender', detalle: 'Ayuda a elegir y le pasa el pedido a tu equipo.', orden: 'Ayudar a la persona a elegir y dejar su pedido listo para el equipo. No cobras ni confirmas pagos.' },
] as const;
export const MINIMO_CLAVE = 12;
export const TRATOS = [
  { value: 'tu', label: 'Tú', orden: 'Tutea siempre: «¿qué buscas?», «te ayudo», «tu pedido». Nunca digas «usted», «le» ni «su», aunque la persona te hable de usted.' },
  { value: 'usted', label: 'Usted', orden: 'Habla siempre de usted: «¿qué busca?», «le ayudo», «su pedido». Nunca tutees, aunque la persona te tutee.' },
  { value: 'vos', label: 'Vos', orden: 'Habla siempre de vos: «¿qué buscás?», «te ayudo», «podés». Nunca digas «usted» ni «tú», aunque la persona lo haga.' },
] as const;
export const LARGOS = [
  { value: 'corto', label: 'Cortas', detalle: 'Una o dos frases.' },
  { value: 'medio', label: 'Normales', detalle: 'De 2 a 4 líneas.' },
  { value: 'largo', label: 'Detalladas', detalle: 'Hasta dos párrafos cuando haga falta.' },
] as const;
export const PIDE = [
  { value: 'no', label: 'No lo pide' },
  { value: 'opcional', label: 'Si quiere darlo' },
  { value: 'necesario', label: 'Es necesario' },
] as const;
export const MOMENTOS = [
  { value: 'inicio', label: 'Al empezar', orden: 'Pídelos al principio, antes de entrar en detalles.' },
  { value: 'interes', label: 'Cuando muestre interés', orden: 'Pídelos cuando la persona muestre interés, no antes.' },
  { value: 'final', label: 'Antes de reservar o de pasarla a tu equipo', orden: 'Pídelos justo antes de reservar una cita o de pasar la conversación al equipo.' },
] as const;
export const ATIENDE = [
  { value: 'siempre', label: 'Siempre', detalle: 'De día, de noche y los días que cierras.' },
  { value: 'abierto', label: 'Solo cuando tu equipo atiende', detalle: 'Fuera de ese horario contesta con un mensaje fijo y te la deja a ti.' },
  { value: 'cerrado', label: 'Solo cuando tu equipo no atiende', detalle: 'En tu horario contestas tú.' },
] as const;
// Cuánto espera el agente por si la persona escribe algo más, en segundos.
export const ESPERAS = [[2, 'Enseguida'], [4, '4 segundos'], [8, '8 segundos']] as const;
// Cuánto dura la pausa cuando contestas tú, en horas. Cero: hasta que tú lo actives.
export const PAUSAS = [[0, 'Cuando yo lo active'], [1, 'En 1 hora'], [4, 'En 4 horas'], [24, 'En 1 día'], [72, 'En 3 días']] as const;
export const NO_ESCRIBIR = 'no escribir'; // etiqueta de quien pidió que no le escriban más
type Uno<T extends readonly { value: string }[]> = T[number]['value'];

// Hasta este tamaño el agente lee todo lo que sabe en cada respuesta (unas 12 páginas). Si crece más, busca lo que se parece a la pregunta.
export const LIMITE_CONOCIMIENTO = 30_000;

export type Modo = 'agente' | 'persona';
export type Autor = 'cliente' | 'agente' | 'persona' | 'sistema';

export interface Contacto {
  id: number;
  nombre: string;
  telefono: string;
  correo: string;
  etiquetas: string[];
  notas: string;
  creado: string;
}
export interface Mensaje {
  foto?: string | null;
  id: number;
  autor: Autor;
  texto: string;
  creado: string;
}
export interface Conversacion {
  id: number;
  contacto_id: number | null;
  contacto: string | null;
  modo: Modo;
  motivo: string;
  vuelve: string; // cuándo vuelve a contestar el agente. Vacío: cuando tú lo actives
  canal: 'prueba' | 'web';
  actualizada: string;
  ultimo: string;
  ultimo_autor: Autor;
}
export interface Oportunidad {
  id: number;
  titulo: string;
  contacto_id: number | null;
  contacto: string | null;
  valor: number;
  etapa: Etapa;
}
export interface Cita {
  id: number;
  titulo: string;
  contacto_id: number | null;
  contacto: string | null;
  inicio: string;
  minutos: number;
  notas: string;
  estado: 'pendiente' | 'confirmada';
}
// Una cita próxima y qué pasa con su recordatorio.
export interface CitaPorRecordar extends Pick<Cita, 'id' | 'titulo' | 'inicio' | 'contacto' | 'contacto_id'> {
  estado: 'sale' | 'enviado' | 'enviando' | 'falla' | 'ya-paso' | 'por-confirmar' | 'sin-correo' | 'sin-contacto' | 'no-escribir';
  fecha?: string; // cuándo sale, o cuándo salió
  detalle?: string; // por qué falló
}
// La cuenta de correo desde la que se escribe a los clientes.
export interface Buzon {
  correo: string;
  servidor: string;
}
export const GMAIL = 'smtp.gmail.com';
export interface Articulo {
  id: number;
  titulo: string;
  contenido: string;
  activo: boolean;
  origen: string; // el archivo o la página de donde vino; vacío si se escribió a mano
  actualizado: string;
}
// Las fotos que puede mandar el agente: una por línea, «nombre | enlace». La pantalla y el servidor las leen igual.
export const FOTOS = 'Fotos de productos';
export function leerFoto(fila: string) {
  const [nombre, enlace, ...resto] = fila.split('|').map((s) => s.trim());
  if (!nombre || resto.length || !URL.canParse(enlace)) return;
  const url = new URL(enlace);
  if (url.protocol === 'https:' && !url.username && !url.password) return { nombre, url: url.href };
}
export interface Agente {
  nombre: string;
  negocio: string;
  tono: Tono;
  comportamiento: string;
  limites: string;
  saludo: string;
  activo: boolean;
  guarda_contactos: boolean;
  agenda_citas: boolean;
  pasa_a_persona: boolean;
  objetivo: Uno<typeof OBJETIVOS>;
  trato: Uno<typeof TRATOS>;
  largo: Uno<typeof LARGOS>;
  emojis: boolean;
  pasos: string[];
  ejemplos: { cliente: string; agente: string }[];
  pide_telefono: Uno<typeof PIDE>;
  pide_correo: Uno<typeof PIDE>;
  preguntas: { texto: string; necesaria: boolean }[];
  momento: Uno<typeof MOMENTOS>;
  situaciones: { cuando: string; haz: string }[];
  minutos: number;
  anticipacion: number; // horas
  horario: (Franja | null)[]; // siete días, del domingo (0) al sábado (6)
  cambia_citas: boolean;
  atiende: Uno<typeof ATIENDE>;
  mensaje_fuera: string;
  espera: number;
  cuando_pasa: string;
  mensaje_pasa: string;
  pausa: number;
  pide_permiso: boolean;
  responsable: string; // quién responde por los datos de los clientes
  direccion: string;
  correo_datos: string;
  telefono_datos: string;
  politica_desde: string; // lo pone el servidor cuando cambia algo de lo anterior
  tope_persona: number; // respuestas al día
  tope_dia: number;
  web_activo: boolean; // el chat para tu página
  web_titulo: string;
  web_color: string;
  rec_activo: boolean; // recordatorios de citas por correo
  rec_antes: boolean; // el día antes
  rec_mismo: boolean; // el mismo día
  rec_negocio: string; // cómo firma
  rec_lugar: string;
  rec_nota: string;
}
export interface Falla {
  id: number;
  momento: string;
  conversacion: number;
  texto: string;
}
export interface Acceso {
  id: number;
  abierta: string;
  equipo: string;
  esta: boolean; // es la sesión de quien mira la lista
}
export interface Franja {
  desde: string; // 08:00
  hasta: string;
}
const laborable: Franja = { desde: '08:00', hasta: '17:00' };
// Lo que vale cada ajuste hasta que alguien lo cambia.
export const AJUSTES = {
  objetivo: 'dudas', trato: 'tu', largo: 'medio', emojis: false,
  pasos: [], ejemplos: [], preguntas: [], situaciones: [],
  pide_telefono: 'necesario', pide_correo: 'no', momento: 'interes',
  minutos: 30, anticipacion: 2,
  horario: [null, laborable, laborable, laborable, laborable, laborable, null],
  cuando_pasa: 'Pide hablar con una persona.\nEstá molesto o tiene un reclamo.\nNecesita un dato que no está en Conocimiento para decidirse.',
  mensaje_pasa: 'Te paso con alguien del equipo. Te escribe por aquí en cuanto pueda.',
  cambia_citas: true, atiende: 'siempre', mensaje_fuera: 'Recibimos tu mensaje. Alguien del equipo te contesta por aquí.', espera: 4, pausa: 0,
  pide_permiso: true, responsable: '', direccion: '', correo_datos: '', telefono_datos: '', politica_desde: '',
  tope_persona: 30, tope_dia: 500,
  web_activo: false, web_titulo: 'Escríbenos', web_color: '#1b6c80',
  rec_activo: false, rec_antes: true, rec_mismo: false, rec_negocio: '', rec_lugar: '', rec_nota: '',
} satisfies Partial<Agente>;
// Lo que redacta las respuestas. Para añadir otro: una línea aquí y su forma de pedir en modelo.ts.
export const MODELOS = [
  { value: 'claude', label: 'Claude Haiku 5.5', de: 'Claude', detalle: 'Para clientes reales. Cuesta cerca de 2 dólares por cada mil respuestas.', web: 'https://platform.claude.com', sitio: 'platform.claude.com', pista: 'sk-ant-…', pago: true },
  { value: 'openai', label: 'GPT-6 Luna', de: 'OpenAI', detalle: 'Para clientes reales. Cuesta cerca de 1 dólar por cada mil respuestas.', web: 'https://platform.openai.com/api-keys', sitio: 'platform.openai.com', pista: 'sk-…', pago: true },
  { value: 'nvidia', label: 'Nemotron, de NVIDIA', de: 'NVIDIA', detalle: 'Gratis y solo para probar: sus condiciones no permiten atender clientes.', web: 'https://build.nvidia.com', sitio: 'build.nvidia.com', pista: 'nvapi-…', pago: false },
] as const;
export type Proveedor = (typeof MODELOS)[number]['value'];
export interface Conexion {
  enUso: Proveedor;
  claves: Record<Proveedor, { origen: 'pantalla' | 'archivo' | null; fin: string }>; // «fin»: las cuatro últimas letras. La clave completa nunca sale del servidor
}
// Lo que el servidor va enviando mientras el agente responde.
export type Evento =
  | { tipo: 'conversacion'; ficha: string } // la llave de esta conversación: quien la tiene puede seguirla
  | { tipo: 'sigue' } // escribió algo más: contesta la solicitud de ese otro mensaje
  | { tipo: 'texto'; texto: string; foto?: string }
  | { tipo: 'accion'; texto: string }
  | { tipo: 'espera' }
  | { tipo: 'fin' }
  | { tipo: 'error'; texto: string };

// Lo que necesita el marco de todas las pantallas.
export interface Marco {
  ruta: string;
  esperan: number;
  hoy: string;
  moneda: string;
}
