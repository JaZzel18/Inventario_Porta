import type { Producto, ProductoConStock, Variante } from '../../shared/tipos'

const pesos = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 })
export const plata = (n: number) => pesos.format(n)

const dos = (n: number) => String(n).padStart(2, '0')
export const aDia = (d: Date) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`
export const hoy = () => aDia(new Date())
export function haceDias(n: number) {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return aDia(d)
}
export const verDia = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`
export const verHora = (s: string) => s.slice(11, 16)

export const total = (v: Variante) => v.local + v.bodega
export const stockDe = (p: ProductoConStock) => p.variantes.reduce((s, v) => s + total(v), 0)
export const urlFoto = (p: Pick<Producto, 'id' | 'foto'>) => (p.foto ? `app://foto/${p.id}?v=${p.foto}` : null)

const simple = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
/** Cada palabra buscada debe aparecer en el producto: "oxford negro 42". */
export function buscarVariantes(p: ProductoConStock, busqueda: string): Variante[] {
  const palabras = simple(busqueda).split(/\s+/).filter(Boolean)
  const base = simple(`${p.nombre} ${p.categoria} ${p.publico}`)
  return p.variantes.filter((v) => {
    const propias = [simple(v.talla), v.codigo]
    const color = simple(v.color)
    return palabras.every((w) => base.includes(w) || color.includes(w) || propias.includes(w))
  })
}
export function coincide(p: ProductoConStock, busqueda: string): boolean {
  if (!busqueda.trim() || buscarVariantes(p, busqueda).length) return true
  const base = simple(`${p.nombre} ${p.categoria} ${p.publico}`)
  return simple(busqueda).split(/\s+/).filter(Boolean).every((w) => base.includes(w))
}

/** "38 a 41, 43" → 38, 39, 40, 41, 43. Sin repetidos. */
export function leerLista(s: string): string[] {
  const partes = s.split(/[,;\n]/).flatMap((x) => {
    const t = x.trim().replace(/\s+/g, ' ')
    const r = /^(\d{1,3}) a (\d{1,3})$/i.exec(t)
    if (!r) return t ? [t] : []
    const [a, b] = [Number(r[1]), Number(r[2])]
    return b >= a && b - a <= 40 ? Array.from({ length: b - a + 1 }, (_, i) => String(a + i)) : [t]
  })
  const vistos = new Set<string>()
  return partes.filter((x) => !vistos.has(x.toLowerCase()) && vistos.add(x.toLowerCase()))
}

/** Achica la foto para que la base de datos y sus copias pesen poco. */
export async function achicarFoto(archivo: File): Promise<string> {
  const img = await createImageBitmap(archivo).catch(() => {
    throw new Error('Esa imagen no se pudo abrir. Prueba con una foto JPG o PNG.')
  })
  const escala = Math.min(1, 480 / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(img.width * escala))
  c.height = Math.max(1, Math.round(img.height * escala))
  const x = c.getContext('2d')!
  x.fillStyle = '#fff'
  x.fillRect(0, 0, c.width, c.height)
  x.drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.8).split(',')[1]
}
