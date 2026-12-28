// Descargas para el dueño: tablas para Excel y una copia completa. Nunca incluyen claves, contraseñas ni sesiones.
import { correr, todas, una } from './db.ts';
import { ahora } from './fechas.ts';

type Fila = Record<string, string | number | null>;
const TABLAS = ['agente', 'articulos', 'contactos', 'conversaciones', 'mensajes', 'oportunidades', 'citas', 'recordatorios'];

// Una celda que empieza así, Excel la ejecuta como fórmula, y aquí hay textos que escribieron desconocidos. Los teléfonos con «+» se dejan.
const celda = (v: Fila[string]) => {
  const t = String(v ?? '');
  return `"${(/^[=+\-@\t\r]/.test(t) && !/^\+?[\d\s().-]+$/.test(t) ? `'${t}` : t).replaceAll('"', '""')}"`;
};
// ponytail: separa con punto y coma, que es lo que espera Excel en español. Google Sheets lo reconoce solo.
export const aCsv = (filas: Fila[]) => `\u{FEFF}${filas.length ? [Object.keys(filas[0]), ...filas.map(Object.values)].map((f) => f.map(celda).join(';')).join('\r\n') : ''}\r\n`;

const TABLAS_DE_EXCEL: Record<string, string> = {
  contactos: `SELECT nombre AS "Nombre", telefono AS "Teléfono", correo AS "Correo", (SELECT group_concat(value, ', ') FROM json_each(etiquetas)) AS "Etiquetas", notas AS "Notas", replace(creado, 'T', ' ') AS "Desde" FROM contactos ORDER BY nombre`,
  conversaciones: `SELECT v.id AS "Conversación", c.nombre AS "Contacto", replace(m.creado, 'T', ' ') AS "Fecha", m.autor AS "Quién", m.texto AS "Mensaje"
    FROM mensajes m JOIN conversaciones v ON v.id = m.conversacion_id LEFT JOIN contactos c ON c.id = v.contacto_id ORDER BY v.id, m.id`,
  citas: `SELECT a.titulo AS "Motivo", c.nombre AS "Contacto", c.telefono AS "Teléfono", replace(a.inicio, 'T', ' ') AS "Inicio", a.minutos AS "Minutos", a.estado AS "Estado", a.notas AS "Notas"
    FROM citas a LEFT JOIN contactos c ON c.id = a.contacto_id ORDER BY a.inicio`,
};

export async function copia(de: string): Promise<{ archivo: string; tipo: string; texto: string } | undefined> {
  const fecha = ahora();
  const archivo = `kiubo-${de}-${fecha.slice(0, 10)}`;
  if (Object.hasOwn(TABLAS_DE_EXCEL, de)) return { archivo: `${archivo}.csv`, tipo: 'text/csv', texto: aCsv(await todas<Fila>(TABLAS_DE_EXCEL[de])) };
  if (de !== 'todo') return;
  const tablas = await Promise.all(TABLAS.map(async (t) => [t, await todas(`SELECT * FROM ${t}`)]));
  await correr("INSERT OR REPLACE INTO conexiones (nombre, clave) VALUES ('ultima_copia', ?)", fecha);
  return { archivo: `${archivo}.json`, tipo: 'application/json', texto: JSON.stringify({ fecha, ...Object.fromEntries(tablas) }, (campo, valor) => (campo === 'huella' ? undefined : valor), 1) };
}
export const ultimaCopia = async () => (await una<{ clave: string }>("SELECT clave FROM conexiones WHERE nombre = 'ultima_copia'"))?.clave ?? '';
