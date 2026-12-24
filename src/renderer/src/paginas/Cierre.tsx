import { useCallback, useEffect, useState } from 'react'
import type { Cierre as TCierre, Venta } from '../../../shared/tipos'
import { api } from '../api'
import { Campo, Confirmar, Error_, Numero, useAccion, useAviso } from '../ui'
import { hoy, plata, verDia, verHora } from '../util'

export function Cierre({ recargar }: { recargar: () => Promise<void> }) {
  const [dia, setDia] = useState(hoy())
  const [c, setC] = useState<TCierre | null>(null)
  const [error, setError] = useState('')
  const cargar = useCallback(() => api.cierre(dia).then(setC, (e: Error) => setError(e.message)), [dia])
  useEffect(() => { void cargar() }, [cargar])
  return (
    <>
      <header className="titulo"><h1>Cierre del día</h1><input type="date" aria-label="Día" max={hoy()} value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} /></header>
      <Error_>{error}</Error_>
      {c && <Contenido key={c.dia} c={c} cargar={cargar} recargar={recargar} />}
    </>
  )
}

function Contenido({ c, cargar, recargar }: { c: TCierre; cargar: () => Promise<void>; recargar: () => Promise<void> }) {
  const [inicial, setInicial] = useState<number | null>(c.cajaInicial)
  const [contado, setContado] = useState<number | null>(c.efectivoContado)
  const [nota, setNota] = useState(c.nota)
  const [concepto, setConcepto] = useState('')
  const [monto, setMonto] = useState<number | null>(null)
  const [anular, setAnular] = useState<Venta | null>(null)
  const caja = useAccion(), gasto = useAccion()
  const avisar = useAviso()
  const esperado = c.efectivoEsperado - c.cajaInicial + (inicial ?? 0)
  const diferencia = contado === null ? null : contado - esperado
  return (
    <>
      <dl className="cifras">
        <div><dt>Vendido</dt><dd>{plata(c.totalVendido)}</dd></div>
        <div><dt>Rebajas</dt><dd>{plata(c.rebajas)}</dd></div>
        <div><dt>Gastos</dt><dd>{plata(c.totalGastos)}</dd></div>
        <div><dt>Ganancia, ya sin gastos</dt><dd>{plata(c.ganancia)}</dd>{c.unidadesSinCosto > 0 && <small>Sin contar {c.unidadesSinCosto} {c.unidadesSinCosto === 1 ? 'prenda' : 'prendas'} sin costo registrado</small>}</div>
      </dl>
      <div className="con-panel">
        <section>
          <h2>Ventas</h2>
          {c.ventas.length ? (
            <table>
              <thead><tr><th>Hora</th><th>Prendas</th><th>Pago</th><th className="n">Total</th><th /></tr></thead>
              <tbody>{c.ventas.map((v) => (
                <tr key={v.id} className={v.anulada ? 'anulada' : ''}>
                  <td>{verHora(v.fecha)}</td>
                  <td>{v.items.map((i, k) => <div key={k}>{i.cantidad > 1 && `${i.cantidad} × `}{i.descripcion}{i.precio < i.precioLista && <small> rebajado de {plata(i.precioLista)}</small>}</div>)}</td>
                  <td>{v.metodo}</td><td className="n"><b>{plata(v.total)}</b></td>
                  <td className="n">{v.anulada ? `Anulada el ${verDia(v.anulada)}` : <button onClick={() => setAnular(v)}>Anular</button>}</td>
                </tr>
              ))}</tbody>
            </table>
          ) : <p className="tenue">No hay ventas este día.</p>}

          <h2>Gastos en efectivo</h2>
          {c.gastos.length > 0 && <table><tbody>{c.gastos.map((g) => (
            <tr key={g.id}><td>{g.concepto}</td><td className="n">{plata(g.monto)}</td><td className="n"><button onClick={() => gasto.correr(async () => { await api.quitarGasto(g.id); await cargar() })}>Quitar</button></td></tr>
          ))}</tbody></table>}
          <form className="barra" onSubmit={(e) => { e.preventDefault(); void gasto.correr(async () => { await api.agregarGasto(c.dia, concepto, monto ?? 0); setConcepto(''); setMonto(null); await cargar() }) }}>
            <input className="buscar" placeholder="En qué se gastó" aria-label="En qué se gastó" value={concepto} onChange={(e) => setConcepto(e.target.value)} />
            <Numero plata placeholder="Monto" aria-label="Monto" valor={monto} cambiar={setMonto} />
            <button disabled={!concepto.trim() || !monto}>Agregar gasto</button>
          </form>
          <Error_>{gasto.error}</Error_>
        </section>
        <aside className="panel">
          <h2>Cuadre de caja</h2>
          <form onSubmit={(e) => { e.preventDefault(); void caja.correr(async () => { await api.guardarCaja(c.dia, inicial ?? 0, contado, nota); await cargar(); avisar('Cierre guardado') }) }}>
            <Campo titulo="Efectivo al abrir"><Numero plata valor={inicial} cambiar={setInicial} /></Campo>
            <dl className="suma">
              {c.porMetodo.map((m) => <div key={m.metodo}><dt>{m.metodo}</dt><dd>{plata(m.total)}</dd></div>)}
              {c.devuelto > 0 && <div><dt>Devuelto de días anteriores</dt><dd>−{plata(c.devuelto)}</dd></div>}
              <div className="fuerte"><dt>Debe haber en caja</dt><dd>{plata(esperado)}</dd></div>
            </dl>
            <Campo titulo="Efectivo que contaste"><Numero plata valor={contado} cambiar={setContado} /></Campo>
            {diferencia !== null && <p className={diferencia ? 'mal' : 'bien'}>{diferencia === 0 ? 'La caja cuadra.' : diferencia > 0 ? `Sobran ${plata(diferencia)}.` : `Faltan ${plata(-diferencia)}.`}</p>}
            <Campo titulo="Nota (opcional)"><input value={nota} onChange={(e) => setNota(e.target.value)} /></Campo>
            <Error_>{caja.error}</Error_>
            <button className="principal" disabled={caja.ocupado}>Guardar cierre</button>
          </form>
        </aside>
      </div>
      {anular && (
        <Confirmar titulo={`¿Anular la venta de ${plata(anular.total)}?`} boton="Anular venta" cerrar={() => setAnular(null)}
          detalle={<p>Las prendas vuelven al stock del Local y el dinero se descuenta {c.dia === hoy() ? 'de este día' : 'del cierre de hoy'}. No se puede deshacer.</p>}
          aceptar={async () => { await api.anularVenta(anular.id); await Promise.all([cargar(), recargar()]); avisar('Venta anulada') }} />
      )}
    </>
  )
}
