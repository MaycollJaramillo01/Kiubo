// Lecturas y escrituras de contactos, conversaciones, embudo, citas y agente.
import { correr, insertar, juntos, todas, una } from './db.ts';
import { ahora, aTexto, dia } from './fechas.ts';
import { huella } from './sesion.ts';
import { AJUSTES, type Agente, type Autor, type Cita, type Contacto, type Conversacion, type Etapa, type Mensaje, type Modo, type Oportunidad } from './tipos.ts';

// ---------- Contactos
type FilaContacto = Omit<Contacto, 'etiquetas'> & { etiquetas: string };
const aContacto = (f: FilaContacto): Contacto => ({ ...f, etiquetas: JSON.parse(f.etiquetas) });

export const listarContactos = async () => (await todas<FilaContacto>('SELECT * FROM contactos')).map(aContacto).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
export const leerContacto = async (id: number) => {
  const f = await una<FilaContacto>('SELECT * FROM contactos WHERE id = ?', id);
  return f && aContacto(f);
};
export async function guardarContacto(c: Omit<Contacto, 'id' | 'creado'> & { id?: number }) {
  const valores = [c.nombre, c.telefono, c.correo, JSON.stringify(c.etiquetas), c.notas];
  const f = c.id
    ? await una<FilaContacto>('UPDATE contactos SET nombre = ?, telefono = ?, correo = ?, etiquetas = ?, notas = ? WHERE id = ? RETURNING *', ...valores, c.id)
    : await una<FilaContacto>('INSERT INTO contactos (nombre, telefono, correo, etiquetas, notas, creado) VALUES (?, ?, ?, ?, ?, ?) RETURNING *', ...valores, ahora());
  return f && aContacto(f);
}
// Suelta primero lo que apunta al contacto: no se confía en que la base de internet lo haga sola.
export const borrarContacto = (id: number) =>
  juntos(
    ['UPDATE conversaciones SET contacto_id = NULL WHERE contacto_id = ?', id],
    ['UPDATE oportunidades SET contacto_id = NULL WHERE contacto_id = ?', id],
    ['UPDATE citas SET contacto_id = NULL WHERE contacto_id = ?', id],
    ['DELETE FROM contactos WHERE id = ?', id],
  );
// Cuando la persona pide que se borren sus datos: se va todo lo suyo, no solo la ficha.
export const borrarPersona = (id: number) =>
  juntos(
    ['DELETE FROM mensajes WHERE conversacion_id IN (SELECT id FROM conversaciones WHERE contacto_id = ?)', id],
    ['DELETE FROM conversaciones WHERE contacto_id = ?', id],
    ['DELETE FROM oportunidades WHERE contacto_id = ?', id],
    ['DELETE FROM recordatorios WHERE cita_id IN (SELECT id FROM citas WHERE contacto_id = ?)', id],
    ['DELETE FROM citas WHERE contacto_id = ?', id],
    ['DELETE FROM contactos WHERE id = ?', id],
  );

// ---------- Conversaciones
const CONVERSACION = `
  SELECT v.id, v.contacto_id, c.nombre AS contacto, v.modo, v.motivo, v.vuelve, v.canal, v.actualizada, m.texto AS ultimo, m.autor AS ultimo_autor
  FROM conversaciones v
  LEFT JOIN contactos c ON c.id = v.contacto_id
  JOIN mensajes m ON m.id = (SELECT MAX(id) FROM mensajes WHERE conversacion_id = v.id AND autor <> 'sistema')`;
// Espera respuesta: la lleva una persona y lo último lo escribió el cliente, o el agente acaba de pasarla.
const ESPERA = `v.modo = 'persona' AND (m.autor = 'cliente' OR v.motivo <> '')`;

export const listarConversaciones = () => todas<Conversacion>(`${CONVERSACION} ORDER BY v.actualizada DESC, v.id DESC LIMIT 200`);
export const listarEnEspera = () => todas<Conversacion>(`${CONVERSACION} WHERE ${ESPERA} ORDER BY v.actualizada`);
export const leerConversacion = (id: number) => una<Conversacion>(`${CONVERSACION} WHERE v.id = ?`, id);
export const leerMensajes = async (id: number): Promise<Mensaje[]> =>
  (await todas<Mensaje>('SELECT id, autor, texto, creado, foto FROM mensajes WHERE conversacion_id = ? ORDER BY id', id)).map(({ foto, ...mensaje }) => foto ? { ...mensaje, foto } : mensaje);

// «permiso»: el aviso de datos que la persona acepta. Se guarda tal como lo leyó, para poder demostrarlo.
// «ficha»: la llave con la que esa persona vuelve a su conversación. Aquí solo queda su huella.
export async function crearConversacion(permiso = '', canal: Conversacion['canal'] = 'prueba', ficha?: string) {
  const { activo, saludo } = await leerAgente();
  const id = await insertar('INSERT INTO conversaciones (modo, actualizada, canal, huella) VALUES (?, ?, ?, ?)', activo ? 'agente' : 'persona', ahora(), canal, ficha ? huella(ficha) : null);
  if (permiso) await agregarMensaje(id, 'sistema', `Aceptó el aviso de datos: «${permiso}»`);
  if (activo && saludo) await agregarMensaje(id, 'agente', saludo);
  return id;
}
export const leerPorFicha = (ficha: string) => una<Pick<Conversacion, 'id' | 'canal' | 'modo' | 'vuelve'>>('SELECT id, canal, modo, vuelve FROM conversaciones WHERE huella = ?', huella(ficha));
// Devuelve el número del mensaje.
export async function agregarMensaje(conversacion: number, autor: Autor, texto: string, foto?: string) {
  const creado = ahora();
  const [{ id }] = await juntos(
    ['INSERT INTO mensajes (conversacion_id, autor, texto, creado, foto) VALUES (?, ?, ?, ?, ?)', conversacion, autor, texto, creado, foto ?? null],
    ['UPDATE conversaciones SET actualizada = ? WHERE id = ?', creado, conversacion],
  );
  return id;
}
// ¿Después de ese mensaje el cliente escribió otro, o contestaste tú?
export const siguio = async (conversacion: number, mensaje: number) =>
  !!(await una("SELECT 1 AS si FROM mensajes WHERE conversacion_id = ? AND id > ? AND autor IN ('cliente', 'persona') LIMIT 1", conversacion, mensaje));
// Respuestas del agente hoy: en total, y a esta persona aunque haya abierto varias conversaciones.
export const respuestasDeHoy = async (conversacion: number) =>
  (await una<{ dia: number; persona: number }>(
    `SELECT COUNT(*) AS dia, COALESCE(SUM(CASE WHEN v.id = ? OR v.contacto_id = (SELECT contacto_id FROM conversaciones WHERE id = ?) THEN 1 ELSE 0 END), 0) AS persona
     FROM mensajes m JOIN conversaciones v ON v.id = m.conversacion_id WHERE m.creado >= ? AND m.autor = 'agente'`,
    conversacion, conversacion, dia(ahora()),
  ))!;
export const dentroDe = (horas: number) => (horas ? aTexto(new Date(Date.now() + horas * 3_600_000)) : '');
// «vuelve»: cuándo sigue el agente. Si no se dice, lo que se eligió en Creación.
export const cambiarModo = async (id: number, modo: Modo, motivo = '', vuelve?: string) =>
  correr('UPDATE conversaciones SET modo = ?, motivo = ?, vuelve = ? WHERE id = ?', modo, motivo, modo === 'agente' ? '' : (vuelve ?? dentroDe((await leerAgente()).pausa)), id);
export async function responderComoPersona(id: number, texto: string) {
  const v = await leerConversacion(id);
  const suya = dentroDe((await leerAgente()).pausa);
  // Si ya la llevabas tú, se respeta lo que elegiste para esta conversación. La pausa se alarga, nunca se acorta.
  await cambiarModo(id, 'persona', '', v?.modo === 'persona' && !v.motivo ? (v.vuelve && suya > v.vuelve ? suya : v.vuelve) : suya);
  await agregarMensaje(id, 'persona', texto);
}
export const borrarConversacion = (id: number) =>
  juntos(['DELETE FROM mensajes WHERE conversacion_id = ?', id], ['DELETE FROM conversaciones WHERE id = ?', id]);
export const vincularContacto = (conversacion: number, contacto: number) =>
  correr('UPDATE conversaciones SET contacto_id = ? WHERE id = ?', contacto, conversacion);

// ---------- Embudo
const OPORTUNIDAD = 'SELECT o.*, c.nombre AS contacto FROM oportunidades o LEFT JOIN contactos c ON c.id = o.contacto_id';
export const listarOportunidades = () => todas<Oportunidad>(`${OPORTUNIDAD} ORDER BY o.id DESC`);
export async function guardarOportunidad(o: Omit<Oportunidad, 'id' | 'contacto'> & { id?: number }) {
  const valores = [o.titulo, o.contacto_id, o.valor, o.etapa];
  let id = o.id;
  if (id) await correr('UPDATE oportunidades SET titulo = ?, contacto_id = ?, valor = ?, etapa = ? WHERE id = ?', ...valores, id);
  else id = await insertar('INSERT INTO oportunidades (titulo, contacto_id, valor, etapa) VALUES (?, ?, ?, ?)', ...valores);
  return una<Oportunidad>(`${OPORTUNIDAD} WHERE o.id = ?`, id);
}
export const moverOportunidad = (id: number, etapa: Etapa) => correr('UPDATE oportunidades SET etapa = ? WHERE id = ?', etapa, id);
export const borrarOportunidad = (id: number) => correr('DELETE FROM oportunidades WHERE id = ?', id);

// ---------- Citas
const CITA = 'SELECT a.*, c.nombre AS contacto FROM citas a LEFT JOIN contactos c ON c.id = a.contacto_id';
export const listarCitas = (desde: string, hasta: string) =>
  todas<Cita>(`${CITA} WHERE a.inicio >= ? AND a.inicio < ? ORDER BY a.inicio`, desde, hasta);
// La primera cita que se cruza con ese horario, si hay alguna.
export async function citaQueChoca(inicio: string, minutos: number, salvo = 0) {
  const fin = aTexto(new Date(new Date(inicio).getTime() + minutos * 60_000));
  const desde = aTexto(new Date(new Date(inicio).getTime() - 720 * 60_000));
  return (await todas<Cita>(`${CITA} WHERE a.id <> ? AND a.inicio > ? AND a.inicio < ? ORDER BY a.inicio`, salvo, desde, fin)).find(
    (c) => new Date(c.inicio).getTime() + c.minutos * 60_000 > new Date(inicio).getTime(),
  );
}
export async function guardarCita(c: Omit<Cita, 'id' | 'contacto'> & { id?: number }) {
  const valores = [c.titulo, c.contacto_id, c.inicio, c.minutos, c.notas, c.estado];
  let id = c.id;
  if (id) await correr('UPDATE citas SET titulo = ?, contacto_id = ?, inicio = ?, minutos = ?, notas = ?, estado = ? WHERE id = ?', ...valores, id);
  else id = await insertar('INSERT INTO citas (titulo, contacto_id, inicio, minutos, notas, estado) VALUES (?, ?, ?, ?, ?, ?)', ...valores);
  return una<Cita>(`${CITA} WHERE a.id = ?`, id);
}
// Con sus recordatorios: el número de una cita borrada lo puede heredar la siguiente.
export const borrarCita = (id: number) => juntos(['DELETE FROM recordatorios WHERE cita_id = ?', id], ['DELETE FROM citas WHERE id = ?', id]);

// ---------- Agente
export async function leerAgente(): Promise<Agente> {
  const { id, ajustes, ...f } = (await una<Record<string, string | number>>('SELECT * FROM agente WHERE id = 1'))!;
  return {
    ...AJUSTES,
    trato: f.tono === 'profesional' ? 'usted' : 'tu',
    ...JSON.parse(String(ajustes)),
    ...f,
    activo: !!f.activo,
    guarda_contactos: !!f.guarda_contactos,
    agenda_citas: !!f.agenda_citas,
    pasa_a_persona: !!f.pasa_a_persona,
  };
}
export async function guardarAgente({ nombre, negocio, tono, comportamiento, limites, saludo, activo, guarda_contactos, agenda_citas, pasa_a_persona, ...ajustes }: Omit<Agente, 'politica_desde'>) {
  const antes = await leerAgente();
  const igual = (['responsable', 'direccion', 'correo_datos', 'telefono_datos'] as const).every((c) => ajustes[c] === antes[c]);
  const politica_desde = (igual && antes.politica_desde) || ahora();
  await correr(
    `UPDATE agente SET nombre = ?, negocio = ?, tono = ?, comportamiento = ?, limites = ?, saludo = ?,
       activo = ?, guarda_contactos = ?, agenda_citas = ?, pasa_a_persona = ?, ajustes = ? WHERE id = 1`,
    nombre, negocio, tono, comportamiento, limites, saludo,
    Number(activo), Number(guarda_contactos), Number(agenda_citas), Number(pasa_a_persona), JSON.stringify({ ...ajustes, politica_desde }),
  );
}
