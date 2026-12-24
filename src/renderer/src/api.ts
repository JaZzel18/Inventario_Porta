import type { Api, Respuesta } from '../../shared/api'

declare global {
  interface Window {
    puente: { pedir(metodo: string, args: unknown[]): Promise<Respuesta> }
  }
}

/** Única puerta a los datos: el día que haya nube o celular, se cambia aquí. */
export const api = new Proxy({} as Api, {
  get: (_, metodo: string) => async (...args: unknown[]) => {
    const r = await window.puente.pedir(metodo, args)
    if (!r.ok) throw new Error(r.error)
    return r.valor
  }
})
