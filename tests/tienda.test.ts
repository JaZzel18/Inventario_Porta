import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { abrirBase } from '../src/main/db'
import { listarRespaldos, reemplazarBase, respaldar, validarRespaldo } from '../src/main/respaldo'
import { Tienda } from '../src/main/tienda'
import type { Metodo } from '../src/shared/tipos'

let carpeta: string, ruta: string, db: DatabaseSync, t: Tienda, reloj: Date
const en = (s: string) => { reloj = new Date(s) }

beforeEach(() => {
  carpeta = mkdtempSync(join(tmpdir(), 'inv-'))
  ruta = join(carpeta, 'i.db')
  en('2026-06-10T10:00:00')
  db = abrirBase(ruta)
  t = new Tienda(db, () => reloj)
})
afterEach(() => {
  if (db.isOpen) db.close()
  rmSync(carpeta, { recursive: true, force: true })
})

const zapato = (costo: number | null = 12000) =>
  t.guardarProducto(null, { nombre: 'Zapato Oxford', categoria: 'Zapatos', publico: 'Hombre', precio: 20000, costo, minimo: 1 })
const entrar = (productoId: number, cantidad = 5, fecha = '2026-06-10', talla = '40') =>
  t.ingresar({ productoId, ubicacion: 'Local', fecha, lineas: [{ talla, color: 'Negro', cantidad }] })[0]
const vender = (varianteId: number, cantidad = 1, precio = 20000, metodo: Metodo = 'Efectivo') =>
  (t.vender({ metodo, lineas: [{ varianteId, cantidad, precio }] }) as { id: number }).id
const stock = (id: number) => {
  const v = t.productos().flatMap((p) => p.variantes).find((x) => x.id === id)!
  return [v.local, v.bodega]
}

describe('stock', () => {
  it('reutiliza el código cuando llega más de la misma talla y color', () => {
    const p = zapato()
    const a = entrar(p, 5)
    const [b] = t.ingresar({ productoId: p, ubicacion: 'Bodega', fecha: '2026-06-10', lineas: [{ talla: ' 40 ', color: 'NEGRO', cantidad: 3 }] })
    expect(b).toBe(a)
    expect(stock(a)).toEqual([5, 3])
    expect(t.productos()[0].variantes[0].codigo).toBe('000001')
  })
  it('traslada sin cambiar el total y no deja mover más de lo que hay', () => {
    const v = entrar(zapato(), 5)
    t.trasladar(v, 'Local', 2)
    expect(stock(v)).toEqual([3, 2])
    expect(() => t.trasladar(v, 'Local', 4)).toThrow('solo hay 3')
    expect(stock(v)).toEqual([3, 2])
  })
  it('ajusta al conteo, y registra pérdidas y devoluciones', () => {
    const v = entrar(zapato(), 5)
    t.contar(v, 'Local', 3, '')
    t.corregir(v, 'Local', 'perdida', 1, 'rota')
    t.corregir(v, 'Local', 'devolucion', 2, '')
    expect(stock(v)).toEqual([4, 0])
    expect(t.movimientos(null).map((m) => m.cantidad)).toEqual([2, -1, -2, 5])
  })
  it('un ingreso con una línea mala no guarda nada', () => {
    const p = zapato()
    expect(() => t.ingresar({ productoId: p, ubicacion: 'Local', fecha: '2026-06-10', lineas: [
      { talla: '40', color: 'Negro', cantidad: 1 }, { talla: '41', color: '', cantidad: 1 }] })).toThrow('color')
    expect(t.productos()[0].variantes).toEqual([])
    expect(() => entrar(p, 1, '2026-06-11')).toThrow('futura')
  })
  it('no archiva un producto con stock', () => {
    const p = zapato(); const v = entrar(p, 1)
    expect(() => t.archivarProducto(p, true)).toThrow('Todavía tiene stock')
    vender(v)
    t.archivarProducto(p, true)
    expect(t.productos()[0].activo).toBe(false)
  })
})

describe('ventas y cierre', () => {
  it('cuadra regateo, gastos, métodos y ganancia', () => {
    const v = entrar(zapato(), 5)
    vender(v, 2, 19000)
    vender(v, 1, 20000, 'Débito')
    t.agregarGasto('2026-06-10', 'Almuerzo', 5000)
    t.guardarCaja('2026-06-10', 10000, null, '')
    const c = t.cierre('2026-06-10')
    expect(c).toMatchObject({
      totalVendido: 58000, rebajas: 2000, totalGastos: 5000,
      ganancia: 7000 * 2 + 8000 - 5000, efectivoEsperado: 10000 + 38000 - 5000, unidadesSinCosto: 0
    })
    expect(stock(v)).toEqual([2, 0])
  })
  it('avisa si no alcanza el stock, sumando líneas repetidas, y deja forzar', () => {
    const v = entrar(zapato(), 1)
    const venta = { metodo: 'Efectivo' as const, lineas: [{ varianteId: v, cantidad: 1, precio: 20000 }, { varianteId: v, cantidad: 1, precio: 20000 }] }
    expect(t.vender(venta)).toHaveProperty('falta')
    expect(stock(v)).toEqual([1, 0])
    expect(t.vender({ ...venta, forzar: true })).toHaveProperty('id')
    expect(stock(v)).toEqual([-1, 0])
  })
  it('vende prendas sin registrar y no inventa su ganancia', () => {
    t.vender({ metodo: 'Efectivo', lineas: [{ varianteId: null, descripcion: 'Corbata', cantidad: 1, precio: 6000 }] })
    expect(t.cierre('2026-06-10')).toMatchObject({ totalVendido: 6000, ganancia: 0, unidadesSinCosto: 1 })
  })
  it('anular el mismo día borra la venta del cierre y devuelve el stock', () => {
    const v = entrar(zapato(), 5); const id = vender(v)
    t.anularVenta(id)
    expect(stock(v)).toEqual([5, 0])
    expect(t.cierre('2026-06-10')).toMatchObject({ totalVendido: 0, devuelto: 0, efectivoEsperado: 0, ganancia: 0 })
    expect(() => t.anularVenta(id)).toThrow('ya estaba anulada')
  })
  it('anular otro día no cambia el cierre anterior', () => {
    const v = entrar(zapato(), 5); const id = vender(v)
    en('2026-06-11T09:00:00')
    t.anularVenta(id)
    expect(t.cierre('2026-06-10')).toMatchObject({ totalVendido: 20000, efectivoEsperado: 20000, ganancia: 8000 })
    expect(t.cierre('2026-06-11')).toMatchObject({ totalVendido: 0, devuelto: 20000, efectivoEsperado: -20000, ganancia: -8000 })
  })
  it('una venta cerca de medianoche cuenta en el día local', () => {
    const v = entrar(zapato())
    en('2026-06-10T23:30:00'); vender(v)
    expect(t.cierre('2026-06-10').totalVendido).toBe(20000)
  })
  it('cambiar el precio después no altera ventas pasadas', () => {
    const p = zapato(); const v = entrar(p); vender(v, 1, 19000)
    t.guardarProducto(p, { nombre: 'X', categoria: 'Zapatos', publico: 'Hombre', precio: 50000, costo: 1, minimo: 1 })
    expect(t.cierre('2026-06-10')).toMatchObject({ rebajas: 1000, ganancia: 7000 })
  })
  it('el reporte suma el rango y agrupa por producto', () => {
    const p = zapato(); const v = entrar(p); vender(v, 2); t.anularVenta(vender(v))
    en('2026-06-12T10:00:00'); vender(entrar(p, 5, '2026-06-12', '41'))
    const r = t.reporte('2026-06-10', '2026-06-12')
    expect(r).toMatchObject({ total: 60000, unidades: 3 })
    expect(r.porDia).toEqual([{ dia: '2026-06-10', total: 40000 }, { dia: '2026-06-12', total: 20000 }])
    expect(r.masVendidos).toEqual([{ descripcion: 'Zapato Oxford', unidades: 3, total: 60000 }])
  })
})

describe('mercadería estancada', () => {
  it('cuenta desde la entrada antigua, y una venta reinicia la cuenta', () => {
    const v = entrar(zapato(), 5, '2026-01-10')
    expect(t.estancados(90)[0]).toMatchObject({ dias: 151, desde: '2026-01-10' })
    vender(v)
    expect(t.estancados(90)).toEqual([])
  })
  it('una venta anulada o un traslado no la reinician', () => {
    const v = entrar(zapato(), 5, '2026-01-10')
    t.anularVenta(vender(v)); t.trasladar(v, 'Local', 5)
    expect(t.estancados(90)[0]).toMatchObject({ dias: 151, bodega: 5 })
  })
  it('lo que se agotó y volvió a llegar es mercadería nueva', () => {
    const p = zapato()
    t.contar(entrar(p, 5, '2026-01-10'), 'Local', 0, '')
    en('2026-06-20T10:00:00'); entrar(p, 5, '2026-06-20')
    expect(t.estancados(0)[0].dias).toBe(0)
  })
})

describe('copias de seguridad', () => {
  it('restaura exactamente lo que había, con foto', () => {
    const p = zapato(); const v = entrar(p, 5)
    t.guardarProducto(p, { nombre: 'Con foto', categoria: 'Zapatos', publico: 'Hombre', precio: 1, costo: null, minimo: 1, foto: Buffer.from([0xff, 0xd8, 7]).toString('base64') })
    const copia = respaldar(db, join(carpeta, 'r'), '2026-06-10')
    vender(v, 5)
    validarRespaldo(copia)
    db.close(); reemplazarBase(copia, ruta); db = abrirBase(ruta); t = new Tienda(db, () => reloj)
    expect(stock(v)).toEqual([5, 0])
    expect([...t.foto(p)!]).toEqual([0xff, 0xd8, 7])
  })
  it('conserva las 14 más nuevas y no toca otros archivos', () => {
    const r = join(carpeta, 'r')
    respaldar(db, r, '2026-01-01')
    writeFileSync(join(r, 'mio.db'), 'x')
    for (let i = 2; i <= 16; i++) respaldar(db, r, `2026-01-${String(i).padStart(2, '0')}`)
    const l = listarRespaldos(r)
    expect(l).toHaveLength(14)
    expect(l[0]).toBe('inventario-2026-01-03.db')
  })
  it('rechaza un archivo que no es copia', () => {
    const f = join(carpeta, 'x.db'); writeFileSync(f, 'hola'.repeat(500))
    expect(() => validarRespaldo(f)).toThrow('no es una copia')
  })
})
