import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import JsBarcode from 'jsbarcode'
import type { Ajustes, ProductoConStock, Variante } from '../../../shared/tipos'
import { api } from '../api'
import { Error_, Numero, useAccion } from '../ui'
import { buscarVariantes, plata, total } from '../util'

/** Cuántas etiquetas imprimir de cada variante. */
export type Cola = Record<number, number>

function Etiqueta({ p, v, a }: { p: ProductoConStock; v: Variante; a: Ajustes }) {
  const svg = useRef<SVGSVGElement>(null)
  useEffect(() => {
    JsBarcode(svg.current, v.codigo, { format: 'CODE128', displayValue: false, margin: 0, width: 2, height: 50 })
    // Estira las barras al ancho disponible, dejando el margen blanco que necesita el lector.
    const e = svg.current!
    e.setAttribute('viewBox', `0 0 ${parseFloat(e.getAttribute('width')!)} 50`)
    e.setAttribute('preserveAspectRatio', 'none')
    e.removeAttribute('width')
    e.removeAttribute('height')
    e.removeAttribute('style')
  }, [v.codigo])
  return (
    <div className="etiqueta" style={{ width: `${a.etiquetaAncho}mm`, height: `${a.etiquetaAlto}mm`, fontSize: `${Math.min(a.etiquetaAlto / 10, a.etiquetaAncho / 15)}mm` }}>
      <div className="et-nombre">{p.nombre}</div>
      <div className="et-fila"><b>{v.talla}</b><span>{v.color}</span><b>{plata(p.precio)}</b></div>
      <svg ref={svg} />
      <div className="et-codigo">{v.codigo}</div>
    </div>
  )
}

export function Etiquetas({ productos, ajustes, setAjustes, cola, setCola }: {
  productos: ProductoConStock[]; ajustes: Ajustes; setAjustes: (a: Ajustes) => void; cola: Cola; setCola: (c: Cola) => void
}) {
  const [busqueda, setBusqueda] = useState('')
  const [ancho, setAncho] = useState<number | null>(ajustes.etiquetaAncho)
  const [alto, setAlto] = useState<number | null>(ajustes.etiquetaAlto)
  const [imprimiendo, setImprimiendo] = useState(false)
  const a = useAccion()
  const todas = productos.filter((p) => p.activo).flatMap((p) => p.variantes.map((v) => ({ p, v })))
  const elegidas = todas.filter(({ v }) => cola[v.id])
  const lista = busqueda.trim() ? productos.filter((p) => p.activo).flatMap((p) => buscarVariantes(p, busqueda).map((v) => ({ p, v }))).slice(0, 100) : elegidas
  const suma = elegidas.reduce((s, { v }) => s + cola[v.id], 0)
  const muestra = elegidas[0] ?? lista[0] ?? todas[0]
  const poner = (id: number, n: number | null) => {
    const c = { ...cola }
    if (n) c[id] = Math.min(n, 500)
    else delete c[id]
    setCola(c)
  }
  const imprimir = () => a.correr(async () => {
    const nuevos = await api.guardarAjustes({ etiquetaAncho: ancho ?? 0, etiquetaAlto: alto ?? 0 })
    setAjustes(nuevos)
    setImprimiendo(true)
    // Espera a que las etiquetas y sus códigos estén dibujados.
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    try {
      await api.imprimir(nuevos.etiquetaAncho, nuevos.etiquetaAlto)
    } finally {
      setImprimiendo(false)
    }
  })
  return (
    <>
      <header className="titulo"><h1>Etiquetas</h1><button className="principal" disabled={!suma || a.ocupado} onClick={imprimir}>Imprimir {suma || ''} etiquetas</button></header>
      <Error_>{a.error}</Error_>
      <div className="con-panel">
        <section>
          <div className="barra">
            <input type="search" className="buscar" placeholder="Busca la prenda que quieres etiquetar" aria-label="Buscar prenda" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
            {suma > 0 && <button onClick={() => setCola({})}>Vaciar lista</button>}
          </div>
          {lista.length ? (
            <table>
              <thead><tr><th>Producto</th><th>Talla</th><th>Color</th><th className="n">Stock</th><th className="n">Etiquetas</th></tr></thead>
              <tbody>{lista.map(({ p, v }) => (
                <tr key={v.id}><td>{p.nombre}</td><td><b>{v.talla}</b></td><td>{v.color}</td><td className="n">{total(v)}</td>
                  <td className="n"><Numero className="corto" aria-label={`Etiquetas de ${p.nombre} ${v.talla} ${v.color}`} valor={cola[v.id] ?? null} cambiar={(n) => poner(v.id, n)} /></td></tr>
              ))}</tbody>
            </table>
          ) : <div className="vacio"><h2>No hay etiquetas en la lista</h2><p>Busca una prenda y escribe cuántas etiquetas necesitas. Al agregar mercadería también puedes prepararlas.</p></div>}
        </section>
        <aside className="panel">
          <h2>Tamaño del sticker</h2>
          <div className="fila">
            <label>Ancho (mm)<Numero className="corto" valor={ancho} cambiar={setAncho} /></label>
            <label>Alto (mm)<Numero className="corto" valor={alto} cambiar={setAlto} /></label>
          </div>
          {muestra && ancho && alto && ancho >= 15 && alto >= 15 && ancho <= 120 && alto <= 120 && (
            <div className="muestra"><Etiqueta {...muestra} a={{ ...ajustes, etiquetaAncho: ancho, etiquetaAlto: alto }} /></div>
          )}
          <p className="tenue">Imprime primero una sola para comprobar el tamaño y que el lector la reconozca.</p>
        </aside>
      </div>
      {imprimiendo && createPortal(
        <div className="impresion">
          <style>{`@page { size: ${ajustes.etiquetaAncho}mm ${ajustes.etiquetaAlto}mm; margin: 0 }`}</style>
          {elegidas.flatMap(({ p, v }) => Array.from({ length: cola[v.id] }, (_, i) => <Etiqueta key={`${v.id}-${i}`} p={p} v={v} a={ajustes} />))}
        </div>, document.body
      )}
    </>
  )
}
