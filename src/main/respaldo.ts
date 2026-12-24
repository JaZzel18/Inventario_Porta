import { DatabaseSync } from 'node:sqlite'
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { VERSION_ESQUEMA } from './db'
import { ErrorTienda } from './tienda'

const PATRON = /^inventario-\d{4}-\d{2}-\d{2}\.db$/
const CONSERVAR = 14

export function listarRespaldos(carpeta: string): string[] {
  return existsSync(carpeta) ? readdirSync(carpeta).filter((f) => PATRON.test(f)).sort() : []
}

/** Copia completa y consistente en un solo archivo, aunque la base esté en uso. */
export function respaldar(db: DatabaseSync, carpeta: string, dia: string): string {
  mkdirSync(carpeta, { recursive: true })
  const destino = join(carpeta, `inventario-${dia}.db`)
  // Primero a un temporal: si se corta la luz o sacan el USB, la copia anterior sigue sana.
  const temporal = `${destino}.tmp`
  rmSync(temporal, { force: true })
  db.prepare('VACUUM INTO ?').run(temporal)
  renameSync(temporal, destino)
  for (const viejo of listarRespaldos(carpeta).slice(0, -CONSERVAR)) rmSync(join(carpeta, viejo))
  return destino
}

export function validarRespaldo(ruta: string): void {
  let db: DatabaseSync | undefined
  try {
    db = new DatabaseSync(ruta, { readOnly: true })
    const { user_version: v } = db.prepare('PRAGMA user_version').get() as { user_version: number }
    const { integrity_check: ok } = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }
    db.prepare('SELECT COUNT(*) FROM movimiento').get()
    if (v < 1 || ok !== 'ok') throw new Error('dañado')
    if (v > VERSION_ESQUEMA) throw new ErrorTienda('La copia es de una versión más nueva del programa. Actualízalo primero.')
  } catch (e) {
    if (e instanceof ErrorTienda) throw e
    throw new ErrorTienda('Ese archivo no es una copia de seguridad válida.')
  } finally {
    db?.close()
  }
}

/** La base debe estar cerrada antes de llamar. */
export function reemplazarBase(respaldo: string, base: string): void {
  const temporal = `${base}.nuevo`
  copyFileSync(respaldo, temporal)
  for (const s of ['-wal', '-shm']) rmSync(base + s, { force: true })
  renameSync(temporal, base)
}
