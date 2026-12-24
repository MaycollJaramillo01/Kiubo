import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

// ponytail: un archivo SQLite y un solo servidor. Si algún día hay varios servidores, pasar a Postgres.
const archivo = process.env.BASE_DE_DATOS || 'datos/plataforma.db';
if (archivo !== ':memory:') mkdirSync(dirname(archivo), { recursive: true });

const db = new DatabaseSync(archivo);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 3000;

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
  CREATE TABLE IF NOT EXISTS sesiones (huella TEXT PRIMARY KEY, expira INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS conexiones (nombre TEXT PRIMARY KEY, clave TEXT NOT NULL);
`);
// Bases creadas antes de que el agente tuviera más ajustes. El texto de fábrica repetía lo que ahora se elige en pantalla.
if (!db.prepare('PRAGMA table_info(agente)').all().some((c) => c.name === 'ajustes'))
  db.exec(`
    ALTER TABLE agente ADD COLUMN ajustes TEXT NOT NULL DEFAULT '{}';
    UPDATE agente SET comportamiento = 'Haz una sola pregunta por mensaje.
Si no entiendes lo que piden, pregunta antes de responder.' WHERE comportamiento = 'Responde en 2 a 4 líneas.
Haz una sola pregunta por mensaje.
Si la persona muestra interés, pide su nombre y su teléfono.';
  `);

type Valor = SQLInputValue;
export const todas = <T>(sql: string, ...p: Valor[]) => db.prepare(sql).all(...p) as T[];
export const una = <T>(sql: string, ...p: Valor[]) => db.prepare(sql).get(...p) as T | undefined;
export const correr = (sql: string, ...p: Valor[]) => db.prepare(sql).run(...p);
export const insertar = (sql: string, ...p: Valor[]) => Number(correr(sql, ...p).lastInsertRowid);

export function juntos<T>(tarea: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = tarea();
    db.exec('COMMIT');
    return r;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
