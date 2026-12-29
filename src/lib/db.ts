// Dónde se guarda todo. En tu computadora, en un archivo SQLite. En Vercel, en Turso: también es SQLite,
// pero en internet, porque Vercel borra los archivos después de cada uso.

// Todas las fechas son la hora del negocio. Vercel no deja configurar TZ, así que se fija aquí.
if (process.env.ZONA_HORARIA) process.env.TZ = process.env.ZONA_HORARIA;

type Valor = string | number | null;
type Orden = [sql: string, ...valores: Valor[]];
type Resultado = { filas: unknown[]; id: number };
// Hace todas las órdenes o ninguna.
type Motor = (ordenes: Orden[]) => Promise<Resultado[]>;

const ESQUEMA = `
  CREATE TABLE IF NOT EXISTS contactos (
    id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL,
    telefono TEXT NOT NULL DEFAULT '',
    correo TEXT NOT NULL DEFAULT '',
    etiquetas TEXT NOT NULL DEFAULT '[]',
    notas TEXT NOT NULL DEFAULT '',
    creado TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS conversaciones (
    id INTEGER PRIMARY KEY,
    contacto_id INTEGER REFERENCES contactos(id) ON DELETE SET NULL,
    modo TEXT NOT NULL DEFAULT 'agente' CHECK (modo IN ('agente', 'persona')),
    motivo TEXT NOT NULL DEFAULT '',
    actualizada TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS mensajes (
    id INTEGER PRIMARY KEY,
    conversacion_id INTEGER NOT NULL REFERENCES conversaciones(id) ON DELETE CASCADE,
    autor TEXT NOT NULL CHECK (autor IN ('cliente', 'agente', 'persona', 'sistema')),
    texto TEXT NOT NULL,
    creado TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS mensajes_por_conversacion ON mensajes(conversacion_id, id);
  CREATE INDEX IF NOT EXISTS mensajes_por_fecha ON mensajes(creado);
  CREATE TABLE IF NOT EXISTS oportunidades (
    id INTEGER PRIMARY KEY,
    titulo TEXT NOT NULL,
    contacto_id INTEGER REFERENCES contactos(id) ON DELETE SET NULL,
    valor INTEGER NOT NULL DEFAULT 0 CHECK (valor >= 0),
    etapa TEXT NOT NULL DEFAULT 'nuevo' CHECK (etapa IN ('nuevo', 'contactado', 'propuesta', 'ganado'))
  );
  CREATE TABLE IF NOT EXISTS citas (
    id INTEGER PRIMARY KEY,
    titulo TEXT NOT NULL,
    contacto_id INTEGER REFERENCES contactos(id) ON DELETE SET NULL,
    inicio TEXT NOT NULL,
    minutos INTEGER NOT NULL DEFAULT 30 CHECK (minutos BETWEEN 5 AND 720),
    notas TEXT NOT NULL DEFAULT '',
    estado TEXT NOT NULL DEFAULT 'confirmada' CHECK (estado IN ('pendiente', 'confirmada'))
  );
  CREATE INDEX IF NOT EXISTS citas_por_inicio ON citas(inicio);
  CREATE TABLE IF NOT EXISTS recordatorios (
    cita_id INTEGER NOT NULL,
    inicio TEXT NOT NULL, -- si la cita se mueve, es otro recordatorio
    tipo TEXT NOT NULL CHECK (tipo IN ('antes', 'mismo', 'mano')),
    momento TEXT NOT NULL,
    estado TEXT NOT NULL CHECK (estado IN ('enviando', 'enviado', 'falla')),
    detalle TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (cita_id, inicio, tipo)
  );
  CREATE TABLE IF NOT EXISTS articulos (
    id INTEGER PRIMARY KEY,
    titulo TEXT NOT NULL,
    contenido TEXT NOT NULL,
    activo INTEGER NOT NULL DEFAULT 1,
    actualizado TEXT NOT NULL
  );
  CREATE VIRTUAL TABLE IF NOT EXISTS trozos USING fts5(
    titulo, texto, articulo_id UNINDEXED, tokenize = 'unicode61 remove_diacritics 2'
  );
  CREATE TABLE IF NOT EXISTS agente (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    nombre TEXT NOT NULL DEFAULT 'Asistente',
    negocio TEXT NOT NULL DEFAULT '',
    tono TEXT NOT NULL DEFAULT 'cercano',
    comportamiento TEXT NOT NULL DEFAULT 'Haz una sola pregunta por mensaje.
Si no entiendes lo que piden, pregunta antes de responder.',
    limites TEXT NOT NULL DEFAULT 'No inventes precios, horarios ni disponibilidad.
No ofrezcas descuentos.
Si no sabes algo, dilo y ofrece pasar la conversación a una persona.',
    saludo TEXT NOT NULL DEFAULT 'Hola, ¿en qué te puedo ayudar?',
    activo INTEGER NOT NULL DEFAULT 1,
    guarda_contactos INTEGER NOT NULL DEFAULT 1,
    agenda_citas INTEGER NOT NULL DEFAULT 1,
    pasa_a_persona INTEGER NOT NULL DEFAULT 1,
    ajustes TEXT NOT NULL DEFAULT '{}'
  );
  INSERT OR IGNORE INTO agente (id) VALUES (1);
  CREATE TABLE IF NOT EXISTS accesos (id INTEGER PRIMARY KEY, huella TEXT NOT NULL UNIQUE, expira INTEGER NOT NULL, abierta TEXT NOT NULL, equipo TEXT NOT NULL);
  DROP TABLE IF EXISTS sesiones; -- la de antes de saber desde qué equipo se entró
  CREATE TABLE IF NOT EXISTS intentos (momento INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS visitas (huella TEXT NOT NULL, nueva INTEGER NOT NULL, momento INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS conexiones (nombre TEXT PRIMARY KEY, clave TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS fallas (id INTEGER PRIMARY KEY, momento TEXT NOT NULL, conversacion INTEGER NOT NULL, texto TEXT NOT NULL);
`;

async function enInternet(url: string): Promise<Motor> {
  const { createClient } = await import('@libsql/client/web');
  const turso = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  await turso.executeMultiple(ESQUEMA);
  return async (ordenes) => {
    const soloLee = ordenes.every(([sql]) => /^\s*SELECT/i.test(sql));
    const r = await turso.batch(ordenes.map(([sql, ...args]) => ({ sql, args })), soloLee ? 'read' : 'write');
    return r.map((x) => ({
      filas: x.rows.map((f) => Object.fromEntries(x.columns.map((c, i) => [c, f[i]]))),
      id: Number(x.lastInsertRowid ?? 0),
    }));
  };
}

async function enArchivo(archivo: string): Promise<Motor> {
  const [{ DatabaseSync }, { mkdirSync }, { dirname }] = await Promise.all([import('node:sqlite'), import('node:fs'), import('node:path')]);
  if (archivo !== ':memory:') mkdirSync(dirname(archivo), { recursive: true });
  const db = new DatabaseSync(archivo);
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000; ${ESQUEMA}`);
  // Bases creadas antes de que el agente tuviera más ajustes. El texto de fábrica repetía lo que ahora se elige en pantalla.
  if (!db.prepare('PRAGMA table_info(agente)').all().some((c) => c.name === 'ajustes'))
    db.exec(`
      ALTER TABLE agente ADD COLUMN ajustes TEXT NOT NULL DEFAULT '{}';
      UPDATE agente SET comportamiento = 'Haz una sola pregunta por mensaje.
Si no entiendes lo que piden, pregunta antes de responder.' WHERE comportamiento = 'Responde en 2 a 4 líneas.
Haz una sola pregunta por mensaje.
Si la persona muestra interés, pide su nombre y su teléfono.';
    `);
  return async (ordenes) => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const r = ordenes.map(([sql, ...valores]) => {
        const s = db.prepare(sql);
        return s.columns().length ? { filas: s.all(...valores), id: 0 } : { filas: [], id: Number(s.run(...valores).lastInsertRowid) };
      });
      db.exec('COMMIT');
      return r;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };
}

const { TURSO_DATABASE_URL, BASE_DE_DATOS, VERCEL } = process.env;
if (VERCEL && !TURSO_DATABASE_URL) throw new Error('Falta la base de datos. En Vercel, abre Storage, crea una de Turso y conéctala a este proyecto.');
const motor = TURSO_DATABASE_URL ? await enInternet(TURSO_DATABASE_URL) : await enArchivo(BASE_DE_DATOS || 'datos/plataforma.db');

export const juntos = (...ordenes: Orden[]) => motor(ordenes);
export const todas = async <T>(...orden: Orden) => (await motor([orden]))[0].filas as T[];
export const una = async <T>(...orden: Orden) => (await todas<T>(...orden))[0] as T | undefined;
export const correr = async (...orden: Orden) => void (await motor([orden]));
export const insertar = async (...orden: Orden) => (await motor([orden]))[0].id;

// Columnas que llegaron después. A una base que ya existe hay que añadírselas.
const tiene = await todas<{ tabla: string; name: string }>("SELECT 'conversaciones' AS tabla, name FROM pragma_table_info('conversaciones') UNION ALL SELECT 'articulos', name FROM pragma_table_info('articulos') UNION ALL SELECT 'mensajes', name FROM pragma_table_info('mensajes')");
for (const [tabla, columna, tipo] of [['mensajes', 'foto', 'TEXT'], ['conversaciones', 'canal', "TEXT NOT NULL DEFAULT 'prueba'"], ['conversaciones', 'huella', 'TEXT'], ['conversaciones', 'vuelve', "TEXT NOT NULL DEFAULT ''"], ['articulos', 'origen', "TEXT NOT NULL DEFAULT ''"]])
  if (!tiene.some((c) => c.tabla === tabla && c.name === columna))
    await correr(`ALTER TABLE ${tabla} ADD COLUMN ${columna} ${tipo}`).catch((error) => {
      if (!/duplicate column/i.test(String(error))) throw error; // otro arranque la añadió al mismo tiempo
    });
await correr('CREATE UNIQUE INDEX IF NOT EXISTS conversaciones_por_huella ON conversaciones(huella)');
