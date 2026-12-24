import { useCallback, useEffect, useRef, useState } from 'react'
import type { Ajustes as TAjustes, EstadoRespaldo, ProductoConStock } from '../../shared/tipos'
import { api } from './api'
import { ContextoAviso } from './ui'
import { Vender, type LineaCarrito } from './paginas/Vender'
import { Productos } from './paginas/Productos'
import { Etiquetas, type Cola } from './paginas/Etiquetas'
import { Cierre } from './paginas/Cierre'
import { Reportes } from './paginas/Reportes'
import { Movimientos } from './paginas/Movimientos'
import { Ajustes } from './paginas/Ajustes'

const MENU = ['Vender', 'Productos', 'Etiquetas', 'Cierre del día', 'Reportes', 'Movimientos', 'Ajustes'] as const
export type Pagina = (typeof MENU)[number]

export function App() {
  const [pagina, setPagina] = useState<Pagina>('Vender')
  const [productos, setProductos] = useState<ProductoConStock[] | null>(null)
  const [ajustes, setAjustes] = useState<TAjustes | null>(null)
  const [respaldo, setRespaldo] = useState<EstadoRespaldo | null>(null)
  const [carrito, setCarrito] = useState<LineaCarrito[]>([])
  const [cola, setCola] = useState<Cola>({})
  const [verProducto, setVerProducto] = useState<number | null>(null)
  const [aviso, setAviso] = useState('')
  const [error, setError] = useState('')
  const reloj = useRef<ReturnType<typeof setTimeout>>(undefined)

  const avisar = useCallback((t: string) => {
    setAviso(t)
    clearTimeout(reloj.current)
    reloj.current = setTimeout(() => setAviso(''), 4000)
  }, [])
  const recargar = useCallback(async () => setProductos(await api.productos()), [])
  const cargarTodo = useCallback(async () => {
    const [p, a, r] = await Promise.all([api.productos(), api.ajustes(), api.estadoRespaldo()])
    setProductos(p); setAjustes(a); setRespaldo(r)
  }, [])

  useEffect(() => {
    cargarTodo().catch((e: Error) => setError(e.message))
  }, [cargarTodo])

  if (error) return <main className="pagina"><p className="error">{error}</p></main>
  if (!productos || !ajustes || !respaldo) return null

  const imprimirEtiquetas = (c: Cola) => { setCola(c); setPagina('Etiquetas') }
  return (
    <ContextoAviso value={avisar}>
      <nav>
        <strong>{ajustes.negocio}</strong>
        {MENU.map((m) => (
          <button key={m} className={m === pagina ? 'activo' : ''} aria-current={m === pagina ? 'page' : undefined}
            onClick={() => { setPagina(m); setVerProducto(null) }}>
            {m}{m === 'Vender' && carrito.length > 0 && <b>{carrito.reduce((s, l) => s + l.cantidad, 0)}</b>}
          </button>
        ))}
        {!respaldo.carpetaExterna && <p>Las copias están solo en esta PC. Elige un USB o carpeta en Ajustes.</p>}
        {respaldo.errorExterno && <p>{respaldo.errorExterno}</p>}
      </nav>
      <main className="pagina">
        {pagina === 'Vender' && <Vender productos={productos} carrito={carrito} setCarrito={setCarrito} recargar={recargar} />}
        {pagina === 'Productos' && <Productos productos={productos} recargar={recargar} ver={verProducto} setVer={setVerProducto} etiquetas={imprimirEtiquetas} />}
        {pagina === 'Etiquetas' && <Etiquetas productos={productos} ajustes={ajustes} setAjustes={setAjustes} cola={cola} setCola={setCola} />}
        {pagina === 'Cierre del día' && <Cierre recargar={recargar} />}
        {pagina === 'Reportes' && <Reportes abrir={(id) => { setVerProducto(id); setPagina('Productos') }} />}
        {pagina === 'Movimientos' && <Movimientos />}
        {pagina === 'Ajustes' && (
          <Ajustes ajustes={ajustes} setAjustes={setAjustes} respaldo={respaldo} setRespaldo={setRespaldo}
            restaurado={async () => { setCarrito([]); setCola({}); await cargarTodo() }} />
        )}
      </main>
      <div className="aviso" role="status" data-visible={!!aviso}>{aviso}</div>
    </ContextoAviso>
  )
}
