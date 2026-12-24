import { DatabaseSync } from 'node:sqlite'

/**
 * El stock nunca se guarda como número: es la suma de los movimientos.
 * Así siempre se puede explicar por qué hay lo que hay.
 *
 * Los `uid` no se usan todavía: identifican cada fila sin choques el día
 * que se sincronice con la nube o con un celular en la bodega.
 *
 * Para cambiar el esquema se AGREGA un elemento a esta lista; los anteriores
 * no se tocan porque ya se ejecutaron en la computadora de la tienda.
 */
const MIGRACIONES = [
  `
  CREATE TABLE producto (
    id INTEGER PRIMARY KEY,
    uid TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16)))),
    nombre TEXT NOT NULL,
    categoria TEXT NOT NULL,
    publico TEXT NOT NULL,
    precio INTEGER NOT NULL CHECK (precio >= 0),
    costo INTEGER CHECK (costo >= 0),
    minimo INTEGER NOT NULL DEFAULT 1 CHECK (minimo >= 0),
    activo INTEGER NOT NULL DEFAULT 1,
    foto_version TEXT
  );
  CREATE TABLE foto (
    producto_id INTEGER PRIMARY KEY REFERENCES producto(id),
    datos BLOB NOT NULL
  );
  CREATE TABLE variante (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    uid TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16)))),
    producto_id INTEGER NOT NULL REFERENCES producto(id),
    codigo TEXT NOT NULL UNIQUE,
    talla TEXT NOT NULL COLLATE NOCASE,
    color TEXT NOT NULL COLLATE NOCASE,
    UNIQUE (producto_id, talla, color)
  );
  CREATE TABLE venta (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    uid TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16)))),
    fecha TEXT NOT NULL,
    metodo TEXT NOT NULL,
    total INTEGER NOT NULL,
    anulada TEXT
  );
  CREATE INDEX venta_fecha ON venta(fecha);
  CREATE TABLE venta_item (
    id INTEGER PRIMARY KEY,
    venta_id INTEGER NOT NULL REFERENCES venta(id),
    variante_id INTEGER REFERENCES variante(id),
    descripcion TEXT NOT NULL,
    cantidad INTEGER NOT NULL CHECK (cantidad > 0),
    precio_lista INTEGER NOT NULL,
    precio INTEGER NOT NULL CHECK (precio >= 0),
    costo INTEGER
  );
  CREATE INDEX venta_item_venta ON venta_item(venta_id);
  CREATE TABLE movimiento (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    uid TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16)))),
    variante_id INTEGER NOT NULL REFERENCES variante(id),
    ubicacion TEXT NOT NULL CHECK (ubicacion IN ('Local', 'Bodega')),
    cantidad INTEGER NOT NULL CHECK (cantidad <> 0),
    tipo TEXT NOT NULL,
    nota TEXT NOT NULL DEFAULT '',
    venta_id INTEGER REFERENCES venta(id),
    fecha TEXT NOT NULL,
    registrado TEXT NOT NULL
  );
  CREATE INDEX movimiento_variante ON movimiento(variante_id, ubicacion, cantidad);
  CREATE TABLE gasto (
    id INTEGER PRIMARY KEY,
    uid TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16)))),
    fecha TEXT NOT NULL,
    concepto TEXT NOT NULL,
    monto INTEGER NOT NULL CHECK (monto > 0)
  );
  CREATE TABLE caja (
    dia TEXT PRIMARY KEY,
    inicial INTEGER NOT NULL DEFAULT 0,
    contado INTEGER,
    nota TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE ajuste (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);
  `
]

export const VERSION_ESQUEMA = MIGRACIONES.length

export function abrirBase(ruta: string): DatabaseSync {
  const db = new DatabaseSync(ruta)
  try {
    db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;')
    const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number }
    if (version > VERSION_ESQUEMA) {
      throw new Error('Estos datos son de una versión más nueva del programa. Instala la última versión.')
    }
    for (let v = version; v < VERSION_ESQUEMA; v++) {
      transaccion(db, () => db.exec(`${MIGRACIONES[v]}; PRAGMA user_version = ${v + 1};`))
    }
    return db
  } catch (e) {
    db.close()
    throw e
  }
}

export function transaccion<T>(db: DatabaseSync, accion: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const r = accion()
    db.exec('COMMIT')
    return r
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
