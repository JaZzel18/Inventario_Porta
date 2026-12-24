import { useEffect, useState } from 'react'
import type { Movimiento, TipoMovimiento } from '../../../shared/tipos'
import { api } from '../api'
import { Error_ } from '../ui'
import { verDia, verHora } from '../util'

const NOMBRES: Record<TipoMovimiento, string> = {
  entrada: 'Entrada', venta: 'Venta', anulacion: 'Venta anulada', ajuste: 'Conteo', traslado: 'Traslado', perdida: 'Pérdida', devolucion: 'Devolución'
}
export function Movimientos() {
  const [l, setL] = useState<Movimiento[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { api.movimientos(null).then(setL, (e: Error) => setError(e.message)) }, [])
  return (
    <>
      <header className="titulo"><h1>Movimientos</h1><p className="tenue">Los últimos 300 cambios de stock</p></header>
      <Error_>{error}</Error_>
      {l && (l.length ? (
        <table>
          <thead><tr><th>Cuándo</th><th>Qué pasó</th><th>Prenda</th><th>Dónde</th><th className="n">Cambio</th><th>Nota</th></tr></thead>
          <tbody>{l.map((m) => (
            <tr key={m.id}><td>{verDia(m.fecha)} {verHora(m.fecha)}</td><td>{NOMBRES[m.tipo]}</td><td>{m.producto} <small>{m.talla} · {m.color}</small></td><td>{m.ubicacion}</td>
              <td className={`n ${m.cantidad > 0 ? 'bien' : 'mal'}`}><b>{m.cantidad > 0 ? '+' : '−'}{Math.abs(m.cantidad)}</b></td><td>{m.nota}</td></tr>
          ))}</tbody>
        </table>
      ) : <div className="vacio"><h2>Todavía no hay movimientos</h2><p>Cada entrada, venta, traslado o corrección quedará anotada aquí.</p></div>)}
    </>
  )
}
