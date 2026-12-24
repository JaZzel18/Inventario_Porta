export const UBICACIONES = ['Local', 'Bodega'] as const
export type Ubicacion = (typeof UBICACIONES)[number]

export const METODOS = ['Efectivo', 'Débito', 'Crédito', 'Transferencia'] as const
export type Metodo = (typeof METODOS)[number]

export const PUBLICOS = ['Hombre', 'Mujer', 'Niño', 'Niña', 'Unisex'] as const
export const CATEGORIAS = ['Zapatos', 'Ternos', 'Camisas', 'Pantalones', 'Vestidos', 'Poleras', 'Chaquetas', 'Accesorios', 'Otros']

export type TipoMovimiento = 'entrada' | 'venta' | 'anulacion' | 'ajuste' | 'traslado' | 'perdida' | 'devolucion'

export interface Producto {
  id: number
  nombre: string
  categoria: string
  publico: string
  precio: number
  costo: number | null
  minimo: number
  activo: boolean
  /** Cambia con cada foto nueva; null si no tiene. */
  foto: string | null
}

export interface Variante {
  id: number
  productoId: number
  codigo: string
  talla: string
  color: string
  local: number
  bodega: number
}

export interface ProductoConStock extends Producto {
  variantes: Variante[]
}

export interface DatosProducto {
  nombre: string
  categoria: string
  publico: string
  precio: number
  costo: number | null
  minimo: number
  /** undefined = no tocar; null = quitar; texto = JPEG en base64. */
  foto?: string | null
}

export interface LineaIngreso {
  talla: string
  color: string
  cantidad: number
}

export interface Ingreso {
  productoId: number
  ubicacion: Ubicacion
  /** Día (AAAA-MM-DD) desde el que se tiene la mercadería. */
  fecha: string
  nota?: string
  lineas: LineaIngreso[]
}

export interface LineaVenta {
  /** null = prenda que todavía no está registrada en el inventario. */
  varianteId: number | null
  descripcion?: string
  cantidad: number
  precio: number
}

export interface NuevaVenta {
  metodo: Metodo
  lineas: LineaVenta[]
  /** Vender aunque el sistema diga que no queda stock en el local. */
  forzar?: boolean
}

export interface ItemVenta {
  descripcion: string
  codigo: string | null
  cantidad: number
  precioLista: number
  precio: number
}

export interface Venta {
  id: number
  fecha: string
  metodo: Metodo
  total: number
  anulada: string | null
  items: ItemVenta[]
}

export interface Movimiento {
  id: number
  fecha: string
  tipo: TipoMovimiento
  ubicacion: Ubicacion
  cantidad: number
  nota: string
  producto: string
  talla: string
  color: string
  codigo: string
}

export interface Gasto {
  id: number
  fecha: string
  concepto: string
  monto: number
}

export interface Cierre {
  dia: string
  ventas: Venta[]
  gastos: Gasto[]
  porMetodo: { metodo: Metodo; total: number }[]
  totalVendido: number
  /** Dinero devuelto hoy por ventas de días anteriores. */
  devuelto: number
  devueltoEfectivo: number
  rebajas: number
  totalGastos: number
  ganancia: number
  /** Unidades vendidas cuyo costo no se conoce y no entran en la ganancia. */
  unidadesSinCosto: number
  cajaInicial: number
  efectivoEsperado: number
  efectivoContado: number | null
  nota: string
}

export interface Estancado {
  varianteId: number
  productoId: number
  producto: string
  categoria: string
  publico: string
  foto: string | null
  talla: string
  color: string
  codigo: string
  local: number
  bodega: number
  precio: number
  desde: string
  dias: number
}

export interface Reporte {
  total: number
  unidades: number
  rebajas: number
  porDia: { dia: string; total: number }[]
  masVendidos: { descripcion: string; unidades: number; total: number }[]
}

export interface Ajustes {
  negocio: string
  etiquetaAncho: number
  etiquetaAlto: number
  carpetaRespaldo: string
}

export interface EstadoRespaldo {
  ultimo: string | null
  carpetaInterna: string
  carpetaExterna: string
  errorExterno: string | null
}
