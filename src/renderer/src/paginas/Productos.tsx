import { useState } from 'react'
import { CATEGORIAS, PUBLICOS, UBICACIONES, type DatosProducto, type ProductoConStock, type Ubicacion, type Variante } from '../../../shared/tipos'
import { api } from '../api'
import { Campo, Error_, Foto, Modal, Numero, useAccion, useAviso } from '../ui'
import { achicarFoto, buscarVariantes, coincide, haceDias, hoy, leerLista, plata, stockDe, total, urlFoto } from '../util'
import type { Cola } from './Etiquetas'

interface Props {
  productos: ProductoConStock[]
  recargar: () => Promise<void>
  ver: number | null
  setVer: (id: number | null) => void
  etiquetas: (c: Cola) => void
}
const poco = (p: ProductoConStock) => p.variantes.filter((v) => total(v) <= p.minimo)

export function Productos({ productos, recargar, ver, setVer, etiquetas }: Props) {
  const [busqueda, setBusqueda] = useState('')
  const [categoria, setCategoria] = useState('')
  const [publico, setPublico] = useState('')
  const [estado, setEstado] = useState<'activos' | 'poco' | 'archivados'>('activos')
  const [nuevo, setNuevo] = useState(false)
  const [ingresar, setIngresar] = useState<number | null>(null)

  const abierto = productos.find((p) => p.id === ver)
  const aIngresar = productos.find((p) => p.id === ingresar)
  const lista = productos.filter((p) =>
    p.activo === (estado !== 'archivados') && (estado !== 'poco' || poco(p).length > 0) &&
    (!categoria || p.categoria === categoria) && (!publico || p.publico === publico) && coincide(p, busqueda))
  const unidades = (p: ProductoConStock, u: 'local' | 'bodega') =>
    (busqueda ? buscarVariantes(p, busqueda) : p.variantes).reduce((s, v) => s + v[u], 0)

  return (
    <>
      {abierto ? (
        <Detalle p={abierto} volver={() => setVer(null)} recargar={recargar} ingresar={() => setIngresar(abierto.id)} etiquetas={etiquetas} />
      ) : (
        <>
          <header className="titulo"><h1>Productos</h1><button className="principal" onClick={() => setNuevo(true)}>Agregar producto</button></header>
          <div className="barra">
            <input type="search" className="buscar" autoFocus placeholder="Busca por nombre, color, talla o código" aria-label="Buscar producto" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
            <select aria-label="Categoría" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
              <option value="">Todas las categorías</option>{[...new Set(productos.map((p) => p.categoria))].sort().map((c) => <option key={c}>{c}</option>)}
            </select>
            <select aria-label="Para quién" value={publico} onChange={(e) => setPublico(e.target.value)}>
              <option value="">Para todos</option>{PUBLICOS.map((c) => <option key={c}>{c}</option>)}
            </select>
            <select aria-label="Mostrar" value={estado} onChange={(e) => setEstado(e.target.value as typeof estado)}>
              <option value="activos">En venta</option><option value="poco">Con poco stock</option><option value="archivados">Archivados</option>
            </select>
          </div>
          {lista.length ? (
            <table>
              <thead><tr><th>Producto</th><th>Para</th><th className="n">Precio</th><th className="n">Local</th><th className="n">Bodega</th><th>Poco stock</th></tr></thead>
              <tbody>
                {lista.map((p) => (
                  <tr key={p.id} className="clic" onClick={() => setVer(p.id)}>
                    <td><div className="con-foto"><Foto p={p} clase="mini" /><div><button className="enlace">{p.nombre}</button><small>{p.categoria}</small></div></div></td>
                    <td>{p.publico}</td><td className="n">{plata(p.precio)}</td>
                    <td className="n">{unidades(p, 'local')}</td><td className="n">{unidades(p, 'bodega')}</td>
                    <td className="mal">{poco(p).length > 0 && `${poco(p).length} de ${p.variantes.length}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="vacio">
              <h2>{productos.length ? 'Nada coincide con estos filtros' : 'Empieza por un grupo pequeño'}</h2>
              <p>{productos.length ? 'Cambia la búsqueda o los filtros.' : 'Por ejemplo, solo los zapatos de hombre. Agrega un modelo y escribe cuántos hay de cada talla y color.'}</p>
            </div>
          )}
        </>
      )}
      {nuevo && <Formulario cerrar={() => setNuevo(false)} listo={async (id) => { await recargar(); setNuevo(false); setVer(id); setIngresar(id) }} />}
      {aIngresar && <Ingreso p={aIngresar} cerrar={() => setIngresar(null)} recargar={recargar} etiquetas={etiquetas} />}
    </>
  )
}

function Formulario({ p, cerrar, listo }: { p?: ProductoConStock; cerrar: () => void; listo: (id: number) => Promise<void> }) {
  const [d, setD] = useState({
    nombre: p?.nombre ?? '', categoria: p?.categoria ?? 'Zapatos', publico: p?.publico ?? 'Hombre',
    precio: p?.precio ?? null, costo: p?.costo ?? null, minimo: p?.minimo ?? 1
  } as Omit<DatosProducto, 'precio' | 'foto'> & { precio: number | null })
  const [foto, setFoto] = useState<string | null | undefined>(undefined)
  const a = useAccion()
  const vista = foto ? `data:image/jpeg;base64,${foto}` : foto === undefined && p ? urlFoto(p) : null
  return (
    <Modal titulo={p ? 'Editar producto' : 'Agregar producto'} ancho={680} cerrar={cerrar}>
      <form onSubmit={(e) => { e.preventDefault(); void a.correr(async () => listo(await api.guardarProducto(p?.id ?? null, { ...d, precio: d.precio ?? 0, foto }))) }}>
        <div className="modal-cuerpo con-lado">
          <div className="lado">
            <label className="subir">
              {vista ? <img src={vista} alt="Foto del producto" /> : <span>Elegir foto</span>}
              <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void a.correr(async () => setFoto(await achicarFoto(f))) }} />
            </label>
            {vista && <button type="button" className="enlace" onClick={() => setFoto(null)}>Quitar foto</button>}
          </div>
          <div>
            <Campo titulo="Nombre del modelo" ayuda="Sin talla ni color. Por ejemplo: Oxford con cordón punta fina">
              <input autoFocus value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} />
            </Campo>
            <div className="dos">
              <Campo titulo="Categoría">
                <input list="categorias" value={d.categoria} onFocus={(e) => e.target.select()} onChange={(e) => setD({ ...d, categoria: e.target.value })} />
                <datalist id="categorias">{CATEGORIAS.map((c) => <option key={c} value={c} />)}</datalist>
              </Campo>
              <Campo titulo="Para quién"><select value={d.publico} onChange={(e) => setD({ ...d, publico: e.target.value })}>{PUBLICOS.map((c) => <option key={c}>{c}</option>)}</select></Campo>
              <Campo titulo="Precio fijo"><Numero plata valor={d.precio} cambiar={(n) => setD({ ...d, precio: n })} /></Campo>
              <Campo titulo="Cuánto costó (opcional)" ayuda="Para calcular la ganancia"><Numero plata valor={d.costo} cambiar={(n) => setD({ ...d, costo: n })} /></Campo>
            </div>
            <Campo titulo="Avisar cuando queden" ayuda="Unidades por talla y color"><Numero valor={d.minimo} cambiar={(n) => setD({ ...d, minimo: n ?? 0 })} /></Campo>
            <Error_>{a.error}</Error_>
          </div>
        </div>
        <footer className="modal-pie">
          <button type="button" onClick={cerrar}>Volver</button>
          <button className="principal" disabled={a.ocupado}>{p ? 'Guardar cambios' : 'Guardar y poner tallas'}</button>
        </footer>
      </form>
    </Modal>
  )
}

const TALLAS: [string, string][] = [
  ['Calzado hombre', '38 a 44'], ['Calzado mujer', '35 a 40'], ['Calzado infantil', '22 a 34'],
  ['Letras', 'S, M, L, XL, XXL'], ['Terno', '46, 48, 50, 52, 54, 56'], ['Única', 'Única']
]
const ANTIGUEDAD: [string, () => string][] = [
  ['Llegó hoy', hoy], ['Hace 3 meses', () => haceDias(90)], ['Hace 6 meses', () => haceDias(180)], ['Hace 1 año o más', () => haceDias(365)]
]

function Ingreso({ p, cerrar, recargar, etiquetas }: { p: ProductoConStock; cerrar: () => void; recargar: () => Promise<void>; etiquetas: (c: Cola) => void }) {
  const unicos = (k: 'talla' | 'color') => leerLista(p.variantes.map((v) => v[k]).join(','))
  const [tallas, setTallas] = useState(unicos('talla').join(', '))
  const [colores, setColores] = useState(unicos('color').join(', '))
  const [cant, setCant] = useState<Record<string, number | null>>({})
  const [ubicacion, setUbicacion] = useState<Ubicacion>('Local')
  const [fecha, setFecha] = useState(hoy())
  const [hechas, setHechas] = useState<Cola | null>(null)
  const a = useAccion()
  const avisar = useAviso()
  const lt = leerLista(tallas), lc = leerLista(colores)
  const clave = (t: string, c: string) => `${t}|${c}`.toLowerCase()
  const lineas = lt.flatMap((talla) => lc.map((color) => ({ talla, color, cantidad: cant[clave(talla, color)] ?? 0 }))).filter((l) => l.cantidad > 0)
  const suma = lineas.reduce((s, l) => s + l.cantidad, 0)

  if (hechas) {
    return (
      <Modal titulo="Mercadería registrada" ancho={460} cerrar={cerrar}>
        <div className="modal-cuerpo"><p>Se agregaron {suma} unidades de {p.nombre}. ¿Quieres imprimir sus etiquetas ahora?</p></div>
        <footer className="modal-pie">
          <button onClick={cerrar}>Ahora no</button>
          <button className="principal" autoFocus onClick={() => { cerrar(); etiquetas(hechas) }}>Preparar {suma} etiquetas</button>
        </footer>
      </Modal>
    )
  }
  return (
    <Modal titulo={`Agregar mercadería: ${p.nombre}`} ancho={820} cerrar={cerrar}>
      <form onSubmit={(e) => {
        e.preventDefault()
        void a.correr(async () => {
          const ids = await api.ingresar({ productoId: p.id, ubicacion, fecha, lineas })
          await recargar()
          avisar(`${suma} unidades agregadas en ${ubicacion}`)
          setHechas(Object.fromEntries(ids.map((id, i) => [id, lineas[i].cantidad])))
        })
      }}>
        <div className="modal-cuerpo">
          <Campo titulo="Tallas" ayuda="Separadas por coma. También puedes escribir “38 a 44”."><input autoFocus={!tallas} value={tallas} onChange={(e) => setTallas(e.target.value)} /></Campo>
          <div className="fichas">{TALLAS.map(([n, v]) => <button type="button" key={n} onClick={() => setTallas(v)}>{n}</button>)}</div>
          <Campo titulo="Colores" ayuda="Separados por coma. Por ejemplo: Negro, Café"><input value={colores} onChange={(e) => setColores(e.target.value)} /></Campo>
          {lt.length > 0 && lc.length > 0 && (
            <div className="matriz">
              <table>
                <thead><tr><th>Cuántas agregas</th>{lt.map((t) => <th key={t}>{t}</th>)}</tr></thead>
                <tbody>{lc.map((c) => (
                  <tr key={c}><th>{c}</th>{lt.map((t) => (
                    <td key={t}><Numero aria-label={`Talla ${t}, ${c}`} valor={cant[clave(t, c)] ?? null} cambiar={(n) => setCant((x) => ({ ...x, [clave(t, c)]: n }))} /></td>
                  ))}</tr>
                ))}</tbody>
              </table>
            </div>
          )}
          <div className="dos">
            <Campo titulo="Dónde está"><select value={ubicacion} onChange={(e) => setUbicacion(e.target.value as Ubicacion)}>{UBICACIONES.map((u) => <option key={u}>{u}</option>)}</select></Campo>
            <Campo titulo="Desde cuándo la tienen"><input type="date" max={hoy()} value={fecha} onChange={(e) => setFecha(e.target.value)} /></Campo>
          </div>
          <div className="fichas">{ANTIGUEDAD.map(([n, f]) => <button type="button" key={n} className={fecha === f() ? 'activo' : ''} onClick={() => setFecha(f())}>{n}</button>)}</div>
          <Error_>{a.error}</Error_>
        </div>
        <footer className="modal-pie">
          <button type="button" onClick={cerrar}>Volver</button>
          <button className="principal" disabled={!suma || a.ocupado}>Agregar {suma || ''} unidades</button>
        </footer>
      </form>
    </Modal>
  )
}

function Detalle({ p, volver, recargar, ingresar, etiquetas }: { p: ProductoConStock; volver: () => void; recargar: () => Promise<void>; ingresar: () => void; etiquetas: (c: Cola) => void }) {
  const [editar, setEditar] = useState(false)
  const [corregir, setCorregir] = useState<Variante | null>(null)
  const a = useAccion()
  const avisar = useAviso()
  return (
    <>
      <button className="enlace" onClick={volver}>← Todos los productos</button>
      <header className="ficha">
        <Foto p={p} />
        <div>
          <h1>{p.nombre}</h1>
          <p className="tenue">{p.categoria} · {p.publico}{!p.activo && ' · Archivado'}</p>
          <p><b className="grande">{plata(p.precio)}</b>{p.costo !== null && <span className="tenue"> · costó {plata(p.costo)}</span>}</p>
          <p>{stockDe(p)} unidades en total</p>
          <div className="fila">
            {p.activo && <button className="principal" onClick={ingresar}>Agregar mercadería</button>}
            <button onClick={() => setEditar(true)}>Editar</button>
            {stockDe(p) > 0 && <button onClick={() => etiquetas(Object.fromEntries(p.variantes.filter((v) => total(v) > 0).map((v) => [v.id, total(v)])))}>Imprimir etiquetas</button>}
            <button onClick={() => a.correr(async () => { await api.archivarProducto(p.id, p.activo); await recargar(); avisar(p.activo ? 'Producto archivado' : 'Producto reactivado') })}>{p.activo ? 'Archivar' : 'Reactivar'}</button>
          </div>
          <Error_>{a.error}</Error_>
        </div>
      </header>
      {p.variantes.length ? (
        <table>
          <thead><tr><th>Código</th><th>Talla</th><th>Color</th><th className="n">Local</th><th className="n">Bodega</th><th /></tr></thead>
          <tbody>{p.variantes.map((v) => (
            <tr key={v.id}>
              <td className="codigo">{v.codigo}</td><td><b>{v.talla}</b></td><td>{v.color}</td>
              <td className={`n ${v.local < 0 ? 'mal' : ''}`}>{v.local}</td><td className={`n ${v.bodega < 0 ? 'mal' : ''}`}>{v.bodega}</td>
              <td className="n"><button onClick={() => setCorregir(v)}>Mover o corregir</button></td>
            </tr>
          ))}</tbody>
        </table>
      ) : <div className="vacio"><h2>Faltan las tallas y colores</h2><p>Usa “Agregar mercadería” para escribir cuántas hay de cada una.</p></div>}
      {editar && <Formulario p={p} cerrar={() => setEditar(false)} listo={async () => { await recargar(); setEditar(false); avisar('Cambios guardados') }} />}
      {corregir && <Corregir v={corregir} cerrar={() => setCorregir(null)} listo={async () => { await recargar(); setCorregir(null); avisar('Stock actualizado') }} />}
    </>
  )
}

const ACCIONES = {
  mover: 'Llevar al otro lugar', contar: 'Corregir por conteo', perdida: 'Perdida o dañada', devolucion: 'Un cliente la devolvió'
}
function Corregir({ v, cerrar, listo }: { v: Variante; cerrar: () => void; listo: () => Promise<void> }) {
  const [accion, setAccion] = useState<keyof typeof ACCIONES>('mover')
  const [u, setU] = useState<Ubicacion>(v.local > 0 || v.bodega <= 0 ? 'Local' : 'Bodega')
  const [n, setN] = useState<number | null>(null)
  const [nota, setNota] = useState('')
  const a = useAccion()
  const otro = u === 'Local' ? 'Bodega' : 'Local'
  const guardar = async () => {
    if (n === null) throw new Error('Escribe la cantidad.')
    if (accion === 'mover') await api.trasladar(v.id, u, n)
    else if (accion === 'contar') await api.contar(v.id, u, n, nota)
    else await api.corregir(v.id, u, accion, n, nota)
    await listo()
  }
  return (
    <Modal titulo={`Talla ${v.talla} · ${v.color}`} cerrar={cerrar}>
      <form onSubmit={(e) => { e.preventDefault(); void a.correr(guardar) }}>
        <div className="modal-cuerpo">
          <p className="tenue">Ahora: {v.local} en Local y {v.bodega} en Bodega.</p>
          <div className="fichas">{(Object.keys(ACCIONES) as (keyof typeof ACCIONES)[]).map((k) => <button type="button" key={k} className={k === accion ? 'activo' : ''} aria-pressed={k === accion} onClick={() => setAccion(k)}>{ACCIONES[k]}</button>)}</div>
          <div className="dos">
            <Campo titulo={accion === 'mover' ? 'Desde' : 'Dónde'}><select value={u} onChange={(e) => setU(e.target.value as Ubicacion)}>{UBICACIONES.map((x) => <option key={x}>{x}</option>)}</select></Campo>
            <Campo titulo={accion === 'contar' ? 'Cuántas contaste' : accion === 'mover' ? `Cuántas van a ${otro}` : 'Cuántas'}><Numero autoFocus valor={n} cambiar={setN} /></Campo>
          </div>
          {accion !== 'mover' && <Campo titulo="Motivo (opcional)"><input value={nota} onChange={(e) => setNota(e.target.value)} /></Campo>}
          {accion === 'devolucion' && <p className="tenue">Solo devuelve la prenda al stock. Si también devolviste el dinero, anula la venta en Cierre del día en vez de usar esto.</p>}
          <Error_>{a.error}</Error_>
        </div>
        <footer className="modal-pie"><button type="button" onClick={cerrar}>Volver</button><button className="principal" disabled={n === null || a.ocupado}>Guardar</button></footer>
      </form>
    </Modal>
  )
}
