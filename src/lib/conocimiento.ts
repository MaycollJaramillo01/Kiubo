// Base de conocimiento: guardar artículos y elegir cuáles lee el agente.
import { juntos, todas, una } from './db.ts';
import { ahora } from './fechas.ts';
import { FOTOS, leerFoto, LIMITE_CONOCIMIENTO, type Articulo } from './tipos.ts';

type Fila = Omit<Articulo, 'activo'> & { activo: number };
const aArticulo = (f: Fila): Articulo => ({ ...f, activo: !!f.activo });

export const listarArticulos = async () => (await todas<Fila>('SELECT * FROM articulos')).map(aArticulo).sort((a, b) => a.titulo.localeCompare(b.titulo, 'es'));

export const palabras = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

// Corta en trozos de unos 800 caracteres. Va por renglones enteros, y cada trozo repite el final del anterior: así un servicio no se separa de su precio.
export function trocear(texto: string, tope = 800, repite = 160) {
  const trozos: string[] = [];
  let actual: string[] = [];
  let largo = 0;
  for (const l of texto.split('\n').flatMap((r) => r.trim().match(/\S.{0,398}(?=\s|$)|\S{1,399}/g) ?? [''])) {
    if (largo + l.length + 1 > tope) {
      trozos.push(actual.join('\n').trim());
      const cola: string[] = [];
      largo = 0;
      while (actual.length && largo + actual.at(-1)!.length + 1 <= repite) {
        largo += actual.at(-1)!.length + 1;
        cola.unshift(actual.pop()!);
      }
      actual = cola;
    }
    actual.push(l);
    largo += l.length + 1;
  }
  return [...trozos, actual.join('\n').trim()].filter(Boolean);
}

export async function guardarArticulo({ id = null, origen = '', ...a }: { id?: number | null; titulo: string; contenido: string; activo: boolean; origen?: string }) {
  const valores = [a.titulo, a.contenido, Number(a.activo), origen, ahora()];
  // Si es nuevo, su número es el más alto en cuanto entra.
  const suyo = 'COALESCE(?, (SELECT MAX(id) FROM articulos))';
  const [{ filas }] = await juntos(
    id
      ? ['UPDATE articulos SET titulo = ?, contenido = ?, activo = ?, origen = ?, actualizado = ? WHERE id = ? RETURNING *', ...valores, id]
      : ['INSERT INTO articulos (titulo, contenido, activo, origen, actualizado) VALUES (?, ?, ?, ?, ?) RETURNING *', ...valores],
    [`DELETE FROM trozos WHERE articulo_id = ${suyo}`, id],
    ...(a.activo ? trocear(a.contenido) : []).map((t): [string, ...(string | number | null)[]] => [`INSERT INTO trozos (titulo, texto, articulo_id) SELECT ?, ?, id FROM articulos WHERE id = ${suyo}`, a.titulo, t, id]),
  );
  return filas.length ? aArticulo(filas[0] as Fila) : undefined;
}
export const borrarArticulo = (id: number) => juntos(['DELETE FROM trozos WHERE articulo_id = ?', id], ['DELETE FROM articulos WHERE id = ?', id]);

// El agente elige la foto por su nombre. El enlace no lo lee: así no puede inventarse uno.
export const leerFotos = async () =>
  (await todas<{ contenido: string }>('SELECT contenido FROM articulos WHERE activo = 1 AND titulo = ?', FOTOS)).flatMap((a) => a.contenido.split('\n')).map(leerFoto).filter((f) => f !== undefined);

const CORTO = 8_000;
const SIRVE = `activo = 1 AND titulo <> '${FOTOS}'`;
// ponytail: búsqueda por palabras. Si falla con sinónimos, añadir embeddings (NVIDIA tiene nemotron-3.5-embed-1b).
export async function buscarConocimiento(consulta: string): Promise<{ titulo: string; texto: string }[]> {
  const { total, propio } = (await una<{ total: number; propio: number }>("SELECT COALESCE(SUM(LENGTH(contenido)), 0) AS total, COALESCE(SUM(LENGTH(contenido) * (origen = '')), 0) AS propio FROM articulos WHERE " + SIRVE))!;
  // Si no cabe todo, al menos lo escrito a mano va siempre, y se busca solo en lo que se trajo de archivos y páginas.
  const todo = total <= LIMITE_CONOCIMIENTO;
  const solo = !todo && propio <= LIMITE_CONOCIMIENTO;
  const fijos = todo || solo ? await todas<{ titulo: string; texto: string }>(`SELECT titulo, contenido AS texto FROM articulos WHERE ${SIRVE} ${solo ? "AND origen = ''" : ''} ORDER BY id`) : [];
  if (total <= CORTO) return fijos;

  // En un texto largo el modelo pasa por alto datos sueltos: lo que se parece a la pregunta se le da además aparte.
  // Quita el plural para que "precios" encuentre "precio". Las comillas evitan que el texto actúe como sintaxis de búsqueda.
  const palabras = [...new Set(consulta.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])].slice(-24);
  if (!palabras.length) return fijos;
  const busqueda = palabras.map((p) => `"${p.length > 4 ? p.replace(/(es|s)$/, '') : p}"*`).join(' OR ');
  return [...fijos, ...(await todas<{ titulo: string; texto: string }>(`SELECT titulo, texto FROM trozos WHERE trozos MATCH ? AND titulo <> '${FOTOS}' ${solo ? "AND articulo_id IN (SELECT id FROM articulos WHERE origen <> '')" : ''} ORDER BY bm25(trozos, 3.0, 1.0) LIMIT 8`, busqueda))];
}
