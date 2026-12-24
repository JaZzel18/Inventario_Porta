import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Producto } from '../../shared/tipos'
import { urlFoto } from './util'

export function Modal({ titulo, ancho = 560, cerrar, children }: { titulo: string; ancho?: number; cerrar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current!.showModal()
  }, [])
  return (
    <dialog ref={ref} style={{ width: ancho }} onCancel={(e) => { e.preventDefault(); cerrar() }}>
      <header className="modal-cabeza">
        <h2>{titulo}</h2>
        <button type="button" className="simple" onClick={cerrar} aria-label="Cerrar">✕</button>
      </header>
      {children}
    </dialog>
  )
}

export function Campo({ titulo, ayuda, children }: { titulo: string; ayuda?: string; children: ReactNode }) {
  return (
    <label className="campo">
      <span>{titulo}</span>
      {children}
      {ayuda && <small>{ayuda}</small>}
    </label>
  )
}

/** Número entero; con `plata` muestra los puntos de miles. */
export function Numero({ valor, cambiar, plata, ...resto }: {
  valor: number | null; cambiar: (n: number | null) => void; plata?: boolean
  autoFocus?: boolean; placeholder?: string; className?: string; 'aria-label'?: string
}) {
  const visto = valor === null ? '' : plata ? `$${valor.toLocaleString('es-CL')}` : String(valor)
  return (
    <input
      {...resto} inputMode="numeric" value={visto} onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const d = e.target.value.replace(/\D/g, '').slice(0, 9)
        cambiar(d ? Number(d) : null)
      }}
    />
  )
}

export function Foto({ p, clase = 'foto' }: { p: Pick<Producto, 'id' | 'foto' | 'nombre'>; clase?: string }) {
  const url = urlFoto(p)
  return url ? <img className={clase} src={url} alt="" loading="lazy" /> : <div className={`${clase} sin-foto`} aria-hidden>{p.nombre.slice(0, 1).toUpperCase()}</div>
}

/** Ejecuta algo una sola vez a la vez y guarda el error para mostrarlo. */
export function useAccion() {
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const enCurso = useRef(false)
  const correr = async (f: () => Promise<unknown>) => {
    if (enCurso.current) return
    enCurso.current = true
    setOcupado(true)
    setError('')
    try {
      await f()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      enCurso.current = false
      setOcupado(false)
    }
  }
  return { error, ocupado, correr, setError }
}

export const Error_ = ({ children }: { children: string }) => (children ? <p className="error" role="alert">{children}</p> : null)

export function Confirmar({ titulo, detalle, boton, aceptar, cerrar }: {
  titulo: string; detalle: ReactNode; boton: string; aceptar: () => Promise<unknown>; cerrar: () => void
}) {
  const a = useAccion()
  return (
    <Modal titulo={titulo} ancho={460} cerrar={cerrar}>
      <div className="modal-cuerpo">{detalle}<Error_>{a.error}</Error_></div>
      <footer className="modal-pie">
        <button type="button" onClick={cerrar}>Volver</button>
        <button type="button" className="principal" disabled={a.ocupado} onClick={() => a.correr(async () => { await aceptar(); cerrar() })}>{boton}</button>
      </footer>
    </Modal>
  )
}

export const ContextoAviso = createContext<(texto: string) => void>(() => {})
export const useAviso = () => useContext(ContextoAviso)

/**
 * El lector escribe el código como un teclado, pero mucho más rápido que una
 * persona. Se reconoce por esa velocidad, así funciona aunque el cursor esté en
 * otro campo, y se deshace lo que alcanzó a escribir ahí.
 */
export function useLector(alLeer: (codigo: string) => void) {
  const ref = useRef(alLeer)
  ref.current = alLeer
  useEffect(() => {
    let codigo = ''
    let ultima = 0
    let campo: HTMLInputElement | null = null
    let antes = ''
    const tecla = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return
      const rapido = e.timeStamp - ultima < 50
      if (e.key === 'Enter') {
        if (rapido && codigo.length >= 6) {
          e.preventDefault()
          e.stopPropagation()
          if (campo) {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(campo, antes)
            campo.dispatchEvent(new Event('input', { bubbles: true }))
          }
          ref.current(codigo)
        }
        codigo = ''
      } else if (/^\d$/.test(e.key)) {
        if (!rapido || !codigo) {
          codigo = ''
          campo = document.activeElement instanceof HTMLInputElement ? document.activeElement : null
          antes = campo?.value ?? ''
        }
        codigo += e.key
        ultima = e.timeStamp
      } else if (e.key.length === 1) codigo = ''
    }
    window.addEventListener('keydown', tecla, true)
    return () => window.removeEventListener('keydown', tecla, true)
  }, [])
}
