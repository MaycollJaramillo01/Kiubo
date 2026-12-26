// Base de conocimiento: guardar artículos y elegir cuáles lee el agente.
import { juntos, todas, una } from './db.ts';
import { ahora } from './fechas.ts';
import { LIMITE_CONOCIMIENTO, type Articulo } from './tipos.ts';

type Fila = Omit<Articulo, 'activo'> & { activo: number };
const aArticulo = (f: Fila): Articulo => ({ ...f, activo: !!f.activo });

export const listarArticulos = async () => (await todas<Fila>('SELECT * FROM articulos')).map(aArticulo).sort((a, b) => a.titulo.localeCompare(b.titulo, 'es'));

export const palabras = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

// Corta por párrafos en trozos de unos 800 caracteres.
export function trocear(texto: string, tope = 800) {
  const trozos: string[] = [];
  let actual = '';
  for (const parrafo of texto.split(/\n\s*\n/)) {
    for (let i = 0; i < parrafo.length; i += tope) {
      const parte = parrafo.slice(i, i + tope).trim();
      if (!parte) continue;
      if (actual && actual.length + parte.length > tope) {
        trozos.push(actual);
        actual = '';
      }
      actual = actual ? `${actual}\n\n${parte}` : parte;
    }
  }
  return actual ? [...trozos, actual] : trozos;
}

export async function guardarArticulo({ id = null, ...a }: { id?: number | null; titulo: string; contenido: string; activo: boolean }) {
  const valores = [a.titulo, a.contenido, Number(a.activo), ahora()];
  // Si es nuevo, su número es el más alto en cuanto entra.
  const suyo = 'COALESCE(?, (SELECT MAX(id) FROM articulos))';
  const [{ filas }] = await juntos(
    id
      ? ['UPDATE articulos SET titulo = ?, contenido = ?, activo = ?, actualizado = ? WHERE id = ? RETURNING *', ...valores, id]
      : ['INSERT INTO articulos (titulo, contenido, activo, actualizado) VALUES (?, ?, ?, ?) RETURNING *', ...valores],
    [`DELETE FROM trozos WHERE articulo_id = ${suyo}`, id],
    ...(a.activo ? trocear(a.contenido) : []).map((t): [string, ...(string | number | null)[]] => [`INSERT INTO trozos (titulo, texto, articulo_id) SELECT ?, ?, id FROM articulos WHERE id = ${suyo}`, a.titulo, t, id]),
  );
  return filas.length ? aArticulo(filas[0] as Fila) : undefined;
}
export const borrarArticulo = (id: number) => juntos(['DELETE FROM trozos WHERE articulo_id = ?', id], ['DELETE FROM articulos WHERE id = ?', id]);

// ponytail: búsqueda por palabras. Si falla con sinónimos, añadir embeddings (NVIDIA tiene nemotron-3.5-embed-1b).
export async function buscarConocimiento(consulta: string): Promise<{ titulo: string; texto: string }[]> {
  const { total } = (await una<{ total: number }>('SELECT COALESCE(SUM(LENGTH(contenido)), 0) AS total FROM articulos WHERE activo = 1'))!;
  if (total <= LIMITE_CONOCIMIENTO) return todas('SELECT titulo, contenido AS texto FROM articulos WHERE activo = 1 ORDER BY id');

  // Quita el plural para que "precios" encuentre "precio". Las comillas evitan que el texto actúe como sintaxis de búsqueda.
  const palabras = [...new Set(consulta.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])].slice(-24);
  if (!palabras.length) return [];
  const busqueda = palabras.map((p) => `"${p.length > 4 ? p.replace(/(es|s)$/, '') : p}"*`).join(' OR ');
  return todas('SELECT titulo, texto FROM trozos WHERE trozos MATCH ? ORDER BY bm25(trozos, 3.0, 1.0) LIMIT 8', busqueda);
}
