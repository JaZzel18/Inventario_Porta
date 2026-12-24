import { useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { METODOS, type Metodo, type ProductoConStock, type Variante } from '../../../shared/tipos'
import { api } from '../api'
import { Campo, Confirmar, Error_, Foto, Modal, Numero, useAccion, useAviso, useLector } from '../ui'
import { buscarVariantes, coincide, plata, stockDe } from '../util'

export interface LineaCarrito {
  clave: string
  varianteId: number | null
  descripcion: string
  detalle: string
  cantidad: number
  precio: number
  lista: number
}
const REBAJA_NORMAL = 0.05

export function Vender({ productos, carrito, setCarrito, recargar }: {
  productos: ProductoConStock[]; carrito: LineaCarrito[]
  setCarrito: Dispatch<SetStateAction<LineaCarrito[]>>; recargar: () => Promise<void>
}) {
  const [busqueda, setBusqueda] = useState('')
  const [elegido, setElegido] = useState<ProductoConStock | null>(null)
  const [suelta, setSuelta] = useState(false)
  const [falta, setFalta] = useState<string[] | null>(null)
  const [metodo, setMetodo] = useState<Metodo>('Efectivo')
  const [paga, setPaga] = useState<number | null>(null)
  const a = useAccion()
  const avisar = useAviso()
  const buscador = useRef<HTMLInputElement>(null)

  const agregar = (p: ProductoConStock, v: Variante) => {
    a.setError('')
    setCarrito((c) => c.some((l) => l.varianteId === v.id)
      ? c.map((l) => (l.varianteId === v.id ? { ...l, cantidad: l.cantidad + 1 } : l))
      : [...c, { clave: `v${v.id}`, varianteId: v.id, descripcion: p.nombre, detalle: `Talla ${v.talla} · ${v.color}`, cantidad: 1, precio: p.precio, lista: p.precio }])
    setElegido(null)
    setBusqueda('')
    buscador.current?.focus()
  }
  const porCodigo = (codigo: string) => {
    for (const p of productos) {
      const v = p.variantes.find((x) => x.codigo === codigo)
      if (v) { agregar(p, v); return true }
    }
    return false
  }
  useLector((codigo) => {
    if (!porCodigo(codigo)) a.setError(`El código ${codigo} no está registrado.`)
  })
  const alEnter = () => {
    const b = busqueda.trim()
    if (!b || porCodigo(b)) return
    const halladas = visibles.flatMap((p) => buscarVariantes(p, b).map((v) => [p, v] as const))
    if (halladas.length === 1) agregar(...halladas[0])
    else if (visibles.length === 1) setElegido(visibles[0])
  }

  const visibles = productos.filter((p) => p.activo && p.variantes.length && coincide(p, busqueda))
  const cambiar = (clave: string, c: Partial<LineaCarrito>) => setCarrito((x) => x.map((l) => (l.clave === clave ? { ...l, ...c } : l)))
  const suma = carrito.reduce((s, l) => s + l.cantidad * l.precio, 0)

  const cobrar = async (forzar: boolean) => {
    const r = await api.vender({
      metodo, forzar,
      lineas: carrito.map((l) => ({ varianteId: l.varianteId, descripcion: l.descripcion, cantidad: l.cantidad, precio: l.precio }))
    })
    if ('falta' in r) return setFalta(r.falta)
    avisar(`Venta ${r.id} registrada: ${plata(suma)} · ${metodo}`)
    setCarrito([]); setPaga(null); setMetodo('Efectivo')
    await recargar()
    buscador.current?.focus()
  }

  return (
    <div className="vender">
      <section>
        <div className="barra">
          <input ref={buscador} autoFocus type="search" className="buscar" value={busqueda} placeholder="Escanea o busca: oxford negro 42"
            aria-label="Buscar prenda" onChange={(e) => setBusqueda(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && alEnter()} />
          <button onClick={() => setSuelta(true)}>Prenda sin registrar</button>
        </div>
        {visibles.length ? (
          <div className="tarjetas">
            {visibles.slice(0, 60).map((p) => (
              <button key={p.id} className="tarjeta" onClick={() => setElegido(p)}>
                <Foto p={p} />
                <b>{p.nombre}</b>
                <small>{p.categoria} · {p.publico}</small>
                <span><b>{plata(p.precio)}</b><small className={stockDe(p) > 0 ? '' : 'mal'}>{stockDe(p)} en stock</small></span>
              </button>
            ))}
          </div>
        ) : (
          <div className="vacio">
            <h2>{busqueda ? 'No hay prendas con esa búsqueda' : 'Todavía no hay prendas para vender'}</h2>
            <p>{busqueda ? 'Prueba con menos palabras, o véndela como prenda sin registrar.' : 'Agrégalas en Productos. Mientras cuentan el stock, puedes vender con “Prenda sin registrar”.'}</p>
          </div>
        )}
      </section>

      <aside className="carrito">
        <h2>Venta</h2>
        <div className="lineas">
          {!carrito.length && <p className="tenue">Escanea una etiqueta o elige una prenda.</p>}
          {carrito.map((l) => {
            const rebaja = l.lista > 0 ? (l.lista - l.precio) / l.lista : 0
            return (
              <article key={l.clave}>
                <header>
                  <div><b>{l.descripcion}</b><small>{l.detalle}</small></div>
                  <button className="simple" aria-label={`Quitar ${l.descripcion}`} onClick={() => setCarrito((c) => c.filter((x) => x.clave !== l.clave))}>✕</button>
                </header>
                <div className="fila">
                  <div className="contador">
                    <button aria-label="Una menos" disabled={l.cantidad === 1} onClick={() => cambiar(l.clave, { cantidad: l.cantidad - 1 })}>−</button>
                    <span>{l.cantidad}</span>
                    <button aria-label="Una más" onClick={() => cambiar(l.clave, { cantidad: l.cantidad + 1 })}>+</button>
                  </div>
                  <Numero plata aria-label="Precio de cada una" valor={l.precio} cambiar={(n) => cambiar(l.clave, { precio: n ?? 0 })} />
                </div>
                {rebaja > 0 && (
                  <small className={rebaja > REBAJA_NORMAL ? 'mal' : 'tenue'}>
                    Precio fijo {plata(l.lista)}, rebaja {(rebaja * 100).toLocaleString('es-CL', { maximumFractionDigits: 1 })}%{rebaja > REBAJA_NORMAL && ': es más del 5%'}
                  </small>
                )}
              </article>
            )
          })}
        </div>
        <div className="metodos" role="group" aria-label="Forma de pago">
          {METODOS.map((m) => <button key={m} className={m === metodo ? 'activo' : ''} aria-pressed={m === metodo} onClick={() => setMetodo(m)}>{m}</button>)}
        </div>
        {metodo === 'Efectivo' && suma > 0 && (
          <div className="fila">
            <Numero plata placeholder="Paga con…" aria-label="Paga con" valor={paga} cambiar={setPaga} />
            <span className="vuelto">{paga !== null && (paga >= suma ? `Vuelto ${plata(paga - suma)}` : `Faltan ${plata(suma - paga)}`)}</span>
          </div>
        )}
        <Error_>{a.error}</Error_>
        <button className="principal cobrar" disabled={!carrito.length || a.ocupado} onClick={() => a.correr(() => cobrar(false))}>
          Cobrar <b>{plata(suma)}</b>
        </button>
      </aside>

      {elegido && (
        <Modal titulo={elegido.nombre} cerrar={() => setElegido(null)}>
          <div className="modal-cuerpo">
            <p className="tenue">Elige talla y color. Se descuenta del Local.</p>
            <div className="opciones">
              {(buscarVariantes(elegido, busqueda).length ? buscarVariantes(elegido, busqueda) : elegido.variantes).map((v) => (
                <button key={v.id} onClick={() => agregar(elegido, v)}>
                  <b>{v.talla}</b><span>{v.color}</span>
                  <small className={v.local > 0 ? '' : 'mal'}>Local {v.local} · Bodega {v.bodega}</small>
                </button>
              ))}
            </div>
          </div>
        </Modal>
      )}
      {suelta && <PrendaSuelta cerrar={() => setSuelta(false)} agregar={(l) => { setCarrito((c) => [...c, l]); setSuelta(false) }} />}
      {falta && (
        <Confirmar titulo="El sistema no tiene suficiente stock" boton="Vender igual" cerrar={() => setFalta(null)} aceptar={() => cobrar(true)}
          detalle={<><ul>{falta.map((f) => <li key={f}>{f}</li>)}</ul><p>Si tienes la prenda en la mano, véndela igual. El stock quedará en negativo para que recuerdes contarla.</p></>} />
      )}
    </div>
  )
}

function PrendaSuelta({ cerrar, agregar }: { cerrar: () => void; agregar: (l: LineaCarrito) => void }) {
  const [descripcion, setDescripcion] = useState('')
  const [precio, setPrecio] = useState<number | null>(null)
  return (
    <Modal titulo="Prenda sin registrar" ancho={440} cerrar={cerrar}>
      <form onSubmit={(e) => {
        e.preventDefault()
        if (descripcion.trim() && precio) agregar({ clave: crypto.randomUUID(), varianteId: null, descripcion: descripcion.trim(), detalle: 'Sin registrar', cantidad: 1, precio, lista: precio })
      }}>
        <div className="modal-cuerpo">
          <p className="tenue">Entra en el cierre del día, pero no descuenta stock.</p>
          <Campo titulo="Qué prenda es"><input autoFocus value={descripcion} onChange={(e) => setDescripcion(e.target.value)} /></Campo>
          <Campo titulo="Precio"><Numero plata valor={precio} cambiar={setPrecio} /></Campo>
        </div>
        <footer className="modal-pie">
          <button type="button" onClick={cerrar}>Volver</button>
          <button className="principal" disabled={!descripcion.trim() || !precio}>Agregar a la venta</button>
        </footer>
      </form>
    </Modal>
  )
}
