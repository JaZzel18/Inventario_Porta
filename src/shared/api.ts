import type { Tienda } from '../main/tienda'
import type { EstadoRespaldo } from './tipos'

/** Lo único que las pantallas pueden pedirle al programa. */
export const METODOS_TIENDA = [
  'productos', 'guardarProducto', 'archivarProducto', 'ingresar', 'trasladar', 'contar', 'corregir', 'movimientos',
  'vender', 'anularVenta', 'cierre', 'guardarCaja', 'agregarGasto', 'quitarGasto', 'estancados', 'reporte',
  'ajustes', 'guardarAjustes'
] as const satisfies readonly (keyof Tienda)[]

export interface Sistema {
  estadoRespaldo(): EstadoRespaldo
  respaldarAhora(): EstadoRespaldo
  elegirCarpetaRespaldo(): Promise<EstadoRespaldo>
  quitarCarpetaRespaldo(): EstadoRespaldo
  abrirRespaldos(): void
  /** true si se restauró; false si se canceló. */
  restaurar(): Promise<boolean>
  imprimir(anchoMm: number, altoMm: number): Promise<void>
}

type Remoto<T> = { [K in keyof T]: T[K] extends (...a: infer A) => infer R ? (...a: A) => Promise<Awaited<R>> : never }
export type Api = Remoto<Pick<Tienda, (typeof METODOS_TIENDA)[number]> & Sistema>
export type Respuesta = { ok: true; valor: unknown } | { ok: false; error: string }
