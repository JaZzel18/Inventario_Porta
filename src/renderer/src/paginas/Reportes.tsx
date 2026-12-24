import { useEffect, useState } from 'react'
import type { Estancado, Reporte } from '../../../shared/tipos'
import { api } from '../api'
import { Error_, Foto } from '../ui'
import { haceDias, hoy, plata, verDia } from '../util'

export function Reportes({ abrir }: { abrir: (productoId: number) => void }) {
  const [vista, setVista] = useState<'estancado' | 'ventas'>('estancado')
  return (
    <>
      <header className="titulo"><h1>Reportes</h1>
        <div className="fichas">
          <button className={vista === 'estancado' ? 'activo' : ''} onClick={() => setVista('estancado')}>Mercadería sin vender</button>
          <button className={vista === 'ventas' ? 'activo' : ''} onClick={() => setVista('ventas')}>Ventas</button>
        </div>
      </header>
      {vista === 'estancado' ? <Estancada abrir={abrir} /> : <Ventas />}
    </>
  )
}

function Estancada({ abrir }: { abrir: (id: number) => void }) {
  const [dias, setDias] = useState(60)
  const [l, setL] = useState<Estancado[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { api.estancados(dias).then(setL, (e: Error) => setError(e.message)) }, [dias])
  if (!l) return <Error_>{error}</Error_>
  const unidades = l.reduce((s, e) => s + e.local + e.bodega, 0)
  return (
    <>
      <div className="fichas">{[30, 60, 90, 180, 365].map((d) => <button key={d} className={d === dias ? 'activo' : ''} onClick={() => setDias(d)}>Más de {d} días</button>)}</div>
      {l.length ? (
        <>
          <p>{unidades} unidades paradas, que a precio fijo suman <b>{plata(l.reduce((s, e) => s + (e.local + e.bodega) * e.precio, 0))}</b>.</p>
          <table>
            <thead><tr><th>Producto</th><th>Talla</th><th>Color</th><th className="n">Local</th><th className="n">Bodega</th><th className="n">Precio</th><th className="n">Sin venderse</th></tr></thead>
            <tbody>{l.map((e) => (
              <tr key={e.varianteId} className="clic" onClick={() => abrir(e.productoId)}>
                <td><div className="con-foto"><Foto p={{ id: e.productoId, foto: e.foto, nombre: e.producto }} clase="mini" /><div><button className="enlace">{e.producto}</button><small>{e.categoria} · {e.publico}</small></div></div></td>
                <td><b>{e.talla}</b></td><td>{e.color}</td><td className="n">{e.local}</td><td className="n">{e.bodega}</td><td className="n">{plata(e.precio)}</td>
                <td className="n"><b>{e.dias} días</b><small>desde {verDia(e.desde)}</small></td>
              </tr>
            ))}</tbody>
          </table>
        </>
      ) : <div className="vacio"><h2>Nada lleva tanto tiempo parado</h2><p>Aquí aparecerá la mercadería con stock que no se vende hace más de {dias} días.</p></div>}
    </>
  )
}

function Ventas() {
  const [desde, setDesde] = useState(haceDias(29))
  const [hasta, setHasta] = useState(hoy())
  const [r, setR] = useState<Reporte | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { setError(''); api.reporte(desde, hasta).then(setR, (e: Error) => setError(e.message)) }, [desde, hasta])
  return (
    <>
      <div className="barra">
        <label>Desde <input type="date" value={desde} max={hasta} onChange={(e) => e.target.value && setDesde(e.target.value)} /></label>
        <label>Hasta <input type="date" value={hasta} min={desde} onChange={(e) => e.target.value && setHasta(e.target.value)} /></label>
      </div>
      <Error_>{error}</Error_>
      {r && (r.unidades ? (
        <>
          <dl className="cifras">
            <div><dt>Vendido</dt><dd>{plata(r.total)}</dd></div><div><dt>Prendas</dt><dd>{r.unidades}</dd></div><div><dt>Rebajas</dt><dd>{plata(r.rebajas)}</dd></div>
          </dl>
          <div className="mitades">
            <section><h2>Lo más vendido</h2><table><thead><tr><th>Producto</th><th className="n">Unidades</th><th className="n">Total</th></tr></thead>
              <tbody>{r.masVendidos.map((m) => <tr key={m.descripcion}><td>{m.descripcion}</td><td className="n">{m.unidades}</td><td className="n">{plata(m.total)}</td></tr>)}</tbody></table></section>
            <section><h2>Por día</h2><table><thead><tr><th>Día</th><th className="n">Vendido</th></tr></thead>
              <tbody>{r.porDia.toReversed().map((d) => <tr key={d.dia}><td>{verDia(d.dia)}</td><td className="n">{plata(d.total)}</td></tr>)}</tbody></table></section>
          </div>
        </>
      ) : <div className="vacio"><h2>No hay ventas en estas fechas</h2><p>Elige un rango más amplio.</p></div>)}
    </>
  )
}
