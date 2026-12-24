import type { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { transaccion } from './db'
import {
  METODOS, UBICACIONES,
  type Ajustes, type Cierre, type DatosProducto, type Estancado, type Gasto, type Ingreso, type ItemVenta,
  type Metodo, type Movimiento, type NuevaVenta, type ProductoConStock, type Reporte, type TipoMovimiento,
  type Ubicacion, type Variante, type Venta
} from '../shared/tipos'

/** Error con un mensaje pensado para mostrarse a quien usa el programa. */
export class ErrorTienda extends Error {}

const AJUSTES: Ajustes = { negocio: 'Mi tienda', etiquetaAncho: 50, etiquetaAlto: 30, carpetaRespaldo: '' }

const dos = (n: number) => String(n).padStart(2, '0')
/** Fecha y hora local (no UTC): el cierre es por el día de la tienda. */
export const fechaHora = (d: Date) =>
  `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`

const diasEntre = (desde: string, hasta: string) =>
  Math.round((Date.parse(hasta.slice(0, 10)) - Date.parse(desde.slice(0, 10))) / 86_400_000)

function texto(v: unknown, campo: string): string {
  const t = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : ''
  if (!t) throw new ErrorTienda(`Falta completar: ${campo}.`)
  return t
}
function entero(v: unknown, campo: string, min = 0): number {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < min) {
    throw new ErrorTienda(`${campo} debe ser un número entero${min > 0 ? ` desde ${min}` : ' y no negativo'}.`)
  }
  return v
}
function dia(v: unknown): string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) {
    throw new ErrorTienda('La fecha no es válida.')
  }
  return v
}
function ubicacion(v: unknown): Ubicacion {
  if (!UBICACIONES.includes(v as Ubicacion)) throw new ErrorTienda('Elige Local o Bodega.')
  return v as Ubicacion
}

const SQL_VARIANTES = `
  SELECT v.id, v.producto_id AS productoId, v.codigo, v.talla, v.color,
    COALESCE(SUM(CASE WHEN m.ubicacion = 'Local' THEN m.cantidad END), 0) AS local,
    COALESCE(SUM(CASE WHEN m.ubicacion = 'Bodega' THEN m.cantidad END), 0) AS bodega
  FROM variante v LEFT JOIN movimiento m ON m.variante_id = v.id`

export class Tienda {
  constructor(private db: DatabaseSync, private reloj: () => Date = () => new Date()) {}

  private todas<T>(sql: string, ...p: (string | number | null)[]): T[] {
    return this.db.prepare(sql).all(...p) as T[]
  }
  private una<T>(sql: string, ...p: (string | number | null)[]): T | undefined {
    return this.db.prepare(sql).get(...p) as T | undefined
  }
  private correr(sql: string, ...p: (string | number | null | Uint8Array)[]) {
    return this.db.prepare(sql).run(...p)
  }
  private ahora = () => fechaHora(this.reloj())

  // ---------- Productos ----------

  productos(): ProductoConStock[] {
    const variantes = this.todas<Variante>(`${SQL_VARIANTES} GROUP BY v.id ORDER BY v.id`)
    const porProducto = Map.groupBy(variantes, (v) => v.productoId)
    return this.todas<Omit<ProductoConStock, 'variantes' | 'activo'> & { activo: number }>(
      `SELECT id, nombre, categoria, publico, precio, costo, minimo, activo, foto_version AS foto
       FROM producto ORDER BY nombre COLLATE NOCASE, id`
    ).map((p) => ({ ...p, activo: !!p.activo, variantes: porProducto.get(p.id) ?? [] }))
  }

  guardarProducto(id: number | null, d: DatosProducto): number {
    const nombre = texto(d.nombre, 'nombre')
    const categoria = texto(d.categoria, 'categoría')
    const publico = texto(d.publico, 'para quién es')
    const precio = entero(d.precio, 'El precio', 1)
    const costo = d.costo === null ? null : entero(d.costo, 'El costo')
    const minimo = entero(d.minimo, 'El aviso de stock')
    return transaccion(this.db, () => {
      if (id === null) {
        id = Number(this.correr(
          'INSERT INTO producto (nombre, categoria, publico, precio, costo, minimo) VALUES (?, ?, ?, ?, ?, ?)',
          nombre, categoria, publico, precio, costo, minimo
        ).lastInsertRowid)
      } else {
        const r = this.correr(
          'UPDATE producto SET nombre = ?, categoria = ?, publico = ?, precio = ?, costo = ?, minimo = ? WHERE id = ?',
          nombre, categoria, publico, precio, costo, minimo, id
        )
        if (!r.changes) throw new ErrorTienda('Ese producto ya no existe.')
      }
      if (d.foto === null) {
        this.correr('DELETE FROM foto WHERE producto_id = ?', id)
        this.correr('UPDATE producto SET foto_version = NULL WHERE id = ?', id)
      } else if (d.foto !== undefined) {
        const datos = Buffer.from(d.foto, 'base64')
        if (datos[0] !== 0xff || datos[1] !== 0xd8) throw new ErrorTienda('La foto no se pudo leer.')
        this.correr('INSERT OR REPLACE INTO foto (producto_id, datos) VALUES (?, ?)', id, datos)
        this.correr('UPDATE producto SET foto_version = ? WHERE id = ?', randomUUID(), id)
      }
      return id
    })
  }

  foto(productoId: number): Uint8Array | null {
    return this.una<{ datos: Uint8Array }>('SELECT datos FROM foto WHERE producto_id = ?', productoId)?.datos ?? null
  }

  /** No se borra: quedaría sin explicación el historial de ventas. */
  archivarProducto(id: number, archivar: boolean): void {
    if (archivar) {
      const con = this.una<{ n: number }>(
        `SELECT COUNT(*) AS n FROM (SELECT 1 FROM movimiento m JOIN variante v ON v.id = m.variante_id
         WHERE v.producto_id = ? GROUP BY m.variante_id, m.ubicacion HAVING SUM(m.cantidad) <> 0)`, id
      )!
      if (con.n) throw new ErrorTienda('Todavía tiene stock. Déjalo en cero antes de archivarlo.')
    }
    this.correr('UPDATE producto SET activo = ? WHERE id = ?', archivar ? 0 : 1, id)
  }

  // ---------- Movimientos de stock ----------

  private stock(varianteId: number, u: Ubicacion): number {
    return this.una<{ s: number }>(
      'SELECT COALESCE(SUM(cantidad), 0) AS s FROM movimiento WHERE variante_id = ? AND ubicacion = ?', varianteId, u
    )!.s
  }

  private mover(varianteId: number, u: Ubicacion, cantidad: number, tipo: TipoMovimiento, nota: string, fecha: string, ventaId: number | null = null) {
    this.correr(
      `INSERT INTO movimiento (variante_id, ubicacion, cantidad, tipo, nota, venta_id, fecha, registrado)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      varianteId, u, cantidad, tipo, nota, ventaId, fecha, this.ahora()
    )
  }

  private exigirVariante(id: number) {
    if (!this.una('SELECT 1 FROM variante WHERE id = ?', id)) throw new ErrorTienda('Esa talla y color ya no existe.')
  }

  /** Registra mercadería y crea las tallas/colores que falten. Devuelve los ids de las variantes. */
  ingresar(i: Ingreso): number[] {
    const u = ubicacion(i.ubicacion)
    const ahora = this.ahora()
    const d = dia(i.fecha)
    if (d > ahora.slice(0, 10)) throw new ErrorTienda('La fecha no puede ser futura.')
    const fecha = d === ahora.slice(0, 10) ? ahora : `${d}T00:00:00`
    if (!i.lineas.length) throw new ErrorTienda('Escribe la cantidad de al menos una talla.')
    return transaccion(this.db, () => {
      const p = this.una<{ activo: number }>('SELECT activo FROM producto WHERE id = ?', i.productoId)
      if (!p) throw new ErrorTienda('Ese producto ya no existe.')
      if (!p.activo) throw new ErrorTienda('El producto está archivado. Reactívalo primero.')
      return i.lineas.map((l) => {
        const talla = texto(l.talla, 'talla')
        const color = texto(l.color, 'color')
        const cantidad = entero(l.cantidad, 'La cantidad', 1)
        let id = this.una<{ id: number }>(
          'SELECT id FROM variante WHERE producto_id = ? AND talla = ? AND color = ?', i.productoId, talla, color
        )?.id
        if (id === undefined) {
          id = Number(this.correr(
            'INSERT INTO variante (producto_id, codigo, talla, color) VALUES (?, ?, ?, ?)',
            i.productoId, randomUUID(), talla, color
          ).lastInsertRowid)
          this.correr('UPDATE variante SET codigo = ? WHERE id = ?', String(id).padStart(6, '0'), id)
        }
        this.mover(id, u, cantidad, 'entrada', i.nota?.trim() ?? '', fecha)
        return id
      })
    })
  }

  trasladar(varianteId: number, desde: Ubicacion, cantidad: number): void {
    ubicacion(desde)
    entero(cantidad, 'La cantidad', 1)
    const hacia: Ubicacion = desde === 'Local' ? 'Bodega' : 'Local'
    transaccion(this.db, () => {
      this.exigirVariante(varianteId)
      const hay = this.stock(varianteId, desde)
      if (cantidad > hay) throw new ErrorTienda(`En ${desde} solo hay ${hay}.`)
      const ahora = this.ahora()
      this.mover(varianteId, desde, -cantidad, 'traslado', `Hacia ${hacia}`, ahora)
      this.mover(varianteId, hacia, cantidad, 'traslado', `Desde ${desde}`, ahora)
    })
  }

  /** Deja el stock en la cantidad contada a mano. */
  contar(varianteId: number, u: Ubicacion, contado: number, nota: string): void {
    ubicacion(u)
    entero(contado, 'La cantidad contada')
    transaccion(this.db, () => {
      this.exigirVariante(varianteId)
      const diferencia = contado - this.stock(varianteId, u)
      if (diferencia) this.mover(varianteId, u, diferencia, 'ajuste', nota.trim() || 'Conteo', this.ahora())
    })
  }

  /** Pérdida (resta) o devolución de un cliente (suma). */
  corregir(varianteId: number, u: Ubicacion, tipo: 'perdida' | 'devolucion', cantidad: number, nota: string): void {
    ubicacion(u)
    entero(cantidad, 'La cantidad', 1)
    if (tipo !== 'perdida' && tipo !== 'devolucion') throw new ErrorTienda('Movimiento no válido.')
    transaccion(this.db, () => {
      this.exigirVariante(varianteId)
      const hay = this.stock(varianteId, u)
      if (tipo === 'perdida' && cantidad > hay) throw new ErrorTienda(`En ${u} solo hay ${hay}.`)
      this.mover(varianteId, u, tipo === 'perdida' ? -cantidad : cantidad, tipo, nota.trim(), this.ahora())
    })
  }

  movimientos(productoId: number | null, limite = 300): Movimiento[] {
    return this.todas<Movimiento>(
      `SELECT m.id, m.registrado AS fecha, m.tipo, m.ubicacion, m.cantidad, m.nota,
         p.nombre AS producto, v.talla, v.color, v.codigo
       FROM movimiento m JOIN variante v ON v.id = m.variante_id JOIN producto p ON p.id = v.producto_id
       WHERE ? IS NULL OR p.id = ? ORDER BY m.id DESC LIMIT ?`,
      productoId, productoId, limite
    )
  }

  // ---------- Ventas ----------

  /** Si falta stock y no se fuerza, no vende y devuelve el detalle de lo que falta. */
  vender(v: NuevaVenta): { id: number } | { falta: string[] } {
    if (!METODOS.includes(v.metodo)) throw new ErrorTienda('Elige la forma de pago.')
    if (!v.lineas.length) throw new ErrorTienda('Agrega al menos una prenda.')
    return transaccion(this.db, () => {
      const pedidas = new Map<number, number>()
      const items = v.lineas.map((l) => {
        const cantidad = entero(l.cantidad, 'La cantidad', 1)
        const precio = entero(l.precio, 'El precio')
        if (l.varianteId === null) {
          return { varianteId: null, descripcion: texto(l.descripcion, 'qué prenda es'), cantidad, precio, lista: precio, costo: null }
        }
        const f = this.una<{ nombre: string; talla: string; color: string; precio: number; costo: number | null }>(
          `SELECT p.nombre, v.talla, v.color, p.precio, p.costo
           FROM variante v JOIN producto p ON p.id = v.producto_id WHERE v.id = ?`, l.varianteId
        )
        if (!f) throw new ErrorTienda('Una de las prendas ya no existe.')
        pedidas.set(l.varianteId, (pedidas.get(l.varianteId) ?? 0) + cantidad)
        return {
          varianteId: l.varianteId, descripcion: `${f.nombre} · ${f.talla} · ${f.color}`,
          cantidad, precio, lista: f.precio, costo: f.costo
        }
      })
      if (!v.forzar) {
        const falta: string[] = []
        for (const [id, n] of pedidas) {
          const hay = this.stock(id, 'Local')
          if (n > hay) falta.push(`${items.find((i) => i.varianteId === id)!.descripcion}: hay ${hay} en Local y se venden ${n}`)
        }
        if (falta.length) return { falta }
      }
      const ahora = this.ahora()
      const total = items.reduce((s, i) => s + i.cantidad * i.precio, 0)
      const id = Number(this.correr('INSERT INTO venta (fecha, metodo, total) VALUES (?, ?, ?)', ahora, v.metodo, total).lastInsertRowid)
      for (const i of items) {
        this.correr(
          `INSERT INTO venta_item (venta_id, variante_id, descripcion, cantidad, precio_lista, precio, costo)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          id, i.varianteId, i.descripcion, i.cantidad, i.lista, i.precio, i.costo
        )
        if (i.varianteId !== null) this.mover(i.varianteId, 'Local', -i.cantidad, 'venta', `Venta ${id}`, ahora, id)
      }
      return { id }
    })
  }

  anularVenta(id: number): void {
    transaccion(this.db, () => {
      const ahora = this.ahora()
      const r = this.correr('UPDATE venta SET anulada = ? WHERE id = ? AND anulada IS NULL', ahora, id)
      if (!r.changes) throw new ErrorTienda('Esa venta ya estaba anulada.')
      const items = this.todas<{ variante_id: number; cantidad: number }>(
        'SELECT variante_id, cantidad FROM venta_item WHERE venta_id = ? AND variante_id IS NOT NULL', id
      )
      for (const i of items) this.mover(i.variante_id, 'Local', i.cantidad, 'anulacion', `Venta ${id} anulada`, ahora, id)
    })
  }

  // ---------- Cierre del día ----------

  cierre(d: string): Cierre {
    dia(d)
    const filas = this.todas<Omit<Venta, 'items'>>(
      'SELECT id, fecha, metodo, total, anulada FROM venta WHERE substr(fecha, 1, 10) = ? ORDER BY id DESC', d
    )
    const ventas: Venta[] = filas.map((v) => ({
      ...v,
      items: this.todas<ItemVenta>(
        `SELECT i.descripcion, v.codigo, i.cantidad, i.precio_lista AS precioLista, i.precio
         FROM venta_item i LEFT JOIN variante v ON v.id = i.variante_id WHERE i.venta_id = ? ORDER BY i.id`, v.id
      )
    }))
    // Anulada el mismo día: como si no hubiera existido. Anulada otro día: aquel
    // cierre no cambia, y la devolución se descuenta el día en que ocurrió.
    const vale = `substr(e.fecha, 1, 10) = ? AND (e.anulada IS NULL OR substr(e.anulada, 1, 10) <> ?)`
    const devuelta = `substr(e.anulada, 1, 10) = ? AND substr(e.fecha, 1, 10) <> ?`
    const sumas = (cond: string) =>
      this.una<{ rebajas: number; ganancia: number; sinCosto: number }>(
        `SELECT COALESCE(SUM(MAX(i.precio_lista - i.precio, 0) * i.cantidad), 0) AS rebajas,
           COALESCE(SUM((i.precio - i.costo) * i.cantidad), 0) AS ganancia,
           COALESCE(SUM(CASE WHEN i.costo IS NULL THEN i.cantidad END), 0) AS sinCosto
         FROM venta e JOIN venta_item i ON i.venta_id = e.id WHERE ${cond}`, d, d
      )!
    const metodos = (cond: string) =>
      new Map(this.todas<{ metodo: Metodo; total: number }>(
        `SELECT e.metodo, SUM(e.total) AS total FROM venta e WHERE ${cond} GROUP BY e.metodo`, d, d
      ).map((f) => [f.metodo, f.total]))

    const vendido = metodos(vale)
    const devuelto = metodos(devuelta)
    const suma = (m: Map<Metodo, number>) => [...m.values()].reduce((a, b) => a + b, 0)
    const deHoy = sumas(vale)
    const gastos = this.todas<Gasto>('SELECT id, fecha, concepto, monto FROM gasto WHERE substr(fecha, 1, 10) = ? ORDER BY id', d)
    const totalGastos = gastos.reduce((s, g) => s + g.monto, 0)
    const caja = this.una<{ inicial: number; contado: number | null; nota: string }>('SELECT inicial, contado, nota FROM caja WHERE dia = ?', d)
      ?? { inicial: 0, contado: null, nota: '' }
    const devueltoEfectivo = devuelto.get('Efectivo') ?? 0
    return {
      dia: d, ventas, gastos,
      porMetodo: METODOS.map((metodo) => ({ metodo, total: vendido.get(metodo) ?? 0 })),
      totalVendido: suma(vendido), devuelto: suma(devuelto), devueltoEfectivo,
      rebajas: deHoy.rebajas, totalGastos,
      ganancia: deHoy.ganancia - sumas(devuelta).ganancia - totalGastos, unidadesSinCosto: deHoy.sinCosto,
      cajaInicial: caja.inicial,
      efectivoEsperado: caja.inicial + (vendido.get('Efectivo') ?? 0) - devueltoEfectivo - totalGastos,
      efectivoContado: caja.contado, nota: caja.nota
    }
  }

  guardarCaja(d: string, inicial: number, contado: number | null, nota: string): void {
    this.correr(
      `INSERT INTO caja (dia, inicial, contado, nota) VALUES (?, ?, ?, ?)
       ON CONFLICT (dia) DO UPDATE SET inicial = excluded.inicial, contado = excluded.contado, nota = excluded.nota`,
      dia(d), entero(inicial, 'La caja inicial'), contado === null ? null : entero(contado, 'El efectivo contado'), nota.trim()
    )
  }

  agregarGasto(d: string, concepto: string, monto: number): void {
    const ahora = this.ahora()
    const fecha = dia(d) === ahora.slice(0, 10) ? ahora : `${d}T00:00:00`
    this.correr('INSERT INTO gasto (fecha, concepto, monto) VALUES (?, ?, ?)', fecha, texto(concepto, 'en qué se gastó'), entero(monto, 'El monto', 1))
  }

  quitarGasto(id: number): void {
    this.correr('DELETE FROM gasto WHERE id = ?', id)
  }

  // ---------- Reportes ----------

  /**
   * Variantes con stock y cuántos días llevan sin venderse. Se cuenta desde lo
   * último que pasó: se vendió una, o volvió a haber después de agotarse.
   */
  estancados(diasMinimo: number): Estancado[] {
    const hoy = this.ahora()
    const movs = this.todas<{ variante_id: number; cantidad: number; tipo: string; fecha: string }>(
      `SELECT m.variante_id, m.cantidad, m.tipo, m.fecha FROM movimiento m LEFT JOIN venta e ON e.id = m.venta_id
       WHERE e.anulada IS NULL AND m.tipo <> 'traslado' ORDER BY m.fecha, m.id`
    )
    const estado = new Map<number, { total: number; desde: string }>()
    for (const m of movs) {
      const e = estado.get(m.variante_id) ?? { total: 0, desde: m.fecha }
      if (m.tipo === 'venta' || (e.total <= 0 && e.total + m.cantidad > 0)) e.desde = m.fecha
      e.total += m.cantidad
      estado.set(m.variante_id, e)
    }
    return this.productos().flatMap((p) =>
      p.variantes.filter((v) => v.local + v.bodega > 0).map((v) => {
        const desde = estado.get(v.id)!.desde
        return {
          varianteId: v.id, productoId: p.id, producto: p.nombre, categoria: p.categoria, publico: p.publico, foto: p.foto,
          talla: v.talla, color: v.color, codigo: v.codigo, local: v.local, bodega: v.bodega, precio: p.precio,
          desde: desde.slice(0, 10), dias: diasEntre(desde, hoy)
        }
      })
    ).filter((e) => e.dias >= diasMinimo).sort((a, b) => b.dias - a.dias)
  }

  reporte(desde: string, hasta: string): Reporte {
    const rango = [dia(desde), dia(hasta)] as const
    const vale = 'e.anulada IS NULL AND substr(e.fecha, 1, 10) BETWEEN ? AND ?'
    const t = this.una<{ total: number; unidades: number; rebajas: number }>(
      `SELECT COALESCE(SUM(i.precio * i.cantidad), 0) AS total, COALESCE(SUM(i.cantidad), 0) AS unidades,
         COALESCE(SUM(MAX(i.precio_lista - i.precio, 0) * i.cantidad), 0) AS rebajas
       FROM venta e JOIN venta_item i ON i.venta_id = e.id WHERE ${vale}`, ...rango
    )!
    return {
      ...t,
      porDia: this.todas(`SELECT substr(e.fecha, 1, 10) AS dia, SUM(e.total) AS total FROM venta e WHERE ${vale} GROUP BY 1 ORDER BY 1`, ...rango),
      masVendidos: this.todas(
        `SELECT COALESCE(p.nombre, i.descripcion) AS descripcion, SUM(i.cantidad) AS unidades, SUM(i.precio * i.cantidad) AS total
         FROM venta e JOIN venta_item i ON i.venta_id = e.id
         LEFT JOIN variante v ON v.id = i.variante_id LEFT JOIN producto p ON p.id = v.producto_id
         WHERE ${vale} GROUP BY COALESCE('p' || p.id, 'd' || i.descripcion) ORDER BY unidades DESC, total DESC LIMIT 15`, ...rango
      )
    }
  }

  // ---------- Ajustes ----------

  ajustes(): Ajustes {
    const g = Object.fromEntries(this.todas<{ clave: string; valor: string }>('SELECT clave, valor FROM ajuste').map((f) => [f.clave, JSON.parse(f.valor)]))
    return { ...AJUSTES, ...g }
  }

  guardarAjustes(a: Partial<Ajustes>): Ajustes {
    for (const k of ['etiquetaAncho', 'etiquetaAlto'] as const) {
      const n = a[k]
      if (n !== undefined && !(n >= 15 && n <= 120)) throw new ErrorTienda('La etiqueta debe medir entre 15 y 120 mm.')
    }
    transaccion(this.db, () => {
      for (const k of Object.keys(AJUSTES) as (keyof Ajustes)[]) {
        if (a[k] !== undefined) this.correr('INSERT OR REPLACE INTO ajuste (clave, valor) VALUES (?, ?)', k, JSON.stringify(a[k]))
      }
    })
    return this.ajustes()
  }
}
