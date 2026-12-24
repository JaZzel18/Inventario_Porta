import { useState } from 'react'
import type { Ajustes as TAjustes, EstadoRespaldo } from '../../../shared/tipos'
import { api } from '../api'
import { Campo, Error_, useAccion, useAviso } from '../ui'
import { verDia } from '../util'

export function Ajustes({ ajustes, setAjustes, respaldo, setRespaldo, restaurado }: {
  ajustes: TAjustes; setAjustes: (a: TAjustes) => void; respaldo: EstadoRespaldo; setRespaldo: (r: EstadoRespaldo) => void; restaurado: () => Promise<void>
}) {
  const [negocio, setNegocio] = useState(ajustes.negocio)
  const a = useAccion()
  const avisar = useAviso()
  return (
    <div className="angosta">
      <h1>Ajustes</h1>
      <Error_>{a.error}</Error_>
      <form className="barra" onSubmit={(e) => { e.preventDefault(); void a.correr(async () => { setAjustes(await api.guardarAjustes({ negocio: negocio.trim() || 'Mi tienda' })); avisar('Nombre guardado') }) }}>
        <Campo titulo="Nombre de la tienda"><input value={negocio} maxLength={40} onChange={(e) => setNegocio(e.target.value)} /></Campo>
        <button disabled={a.ocupado}>Guardar nombre</button>
      </form>
      <h2>Copias de seguridad</h2>
      <p>El programa copia todo solo, cada media hora y al cerrarse. Conserva una copia por día, de los últimos 14 días de uso. {respaldo.ultimo && <>La más reciente es del <b>{verDia(respaldo.ultimo)}</b>.</>}</p>
      {respaldo.carpetaExterna
        ? <p>También se copia en <b>{respaldo.carpetaExterna}</b>.</p>
        : <p className="error">Ahora las copias están solo en esta computadora. Si se daña, se pierden también. Elige un USB o una carpeta que se suba a la nube.</p>}
      <Error_>{respaldo.errorExterno ?? ''}</Error_>
      <div className="fila">
        <button className="principal" disabled={a.ocupado} onClick={() => a.correr(async () => setRespaldo(await api.elegirCarpetaRespaldo()))}>{respaldo.carpetaExterna ? 'Cambiar carpeta' : 'Elegir USB o carpeta'}</button>
        {respaldo.carpetaExterna && <button onClick={() => a.correr(async () => setRespaldo(await api.quitarCarpetaRespaldo()))}>Dejar de copiar ahí</button>}
        <button disabled={a.ocupado} onClick={() => a.correr(async () => { const r = await api.respaldarAhora(); setRespaldo(r); if (!r.errorExterno) avisar('Copia hecha') })}>Copiar ahora</button>
        <button onClick={() => a.correr(() => api.abrirRespaldos())}>Ver copias</button>
      </div>
      <h2>Recuperar una copia</h2>
      <p>Reemplaza todo lo que hay en el programa por lo que había el día de la copia.</p>
      <button disabled={a.ocupado} onClick={() => a.correr(async () => { if (await api.restaurar()) { await restaurado(); avisar('Copia recuperada') } })}>Elegir copia y recuperar</button>
    </div>
  )
}
