import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, shell, type WebContents } from 'electron'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { DatabaseSync } from 'node:sqlite'
import { abrirBase } from './db'
import { listarRespaldos, reemplazarBase, respaldar, validarRespaldo } from './respaldo'
import { ErrorTienda, fechaHora, Tienda } from './tienda'
import { METODOS_TIENDA, type Respuesta, type Sistema } from '../shared/api'
import type { EstadoRespaldo } from '../shared/tipos'

// Permite probar con datos aparte, sin tocar los reales.
if (process.env.INVENTARIO_DATOS) app.setPath('userData', process.env.INVENTARIO_DATOS)

const PAGINAS = join(__dirname, '../renderer')
const CSP = "default-src 'self'; img-src 'self' app: data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'"
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }
])

let db: DatabaseSync
let tienda: Tienda
let ventana: BrowserWindow | null = null
let errorExterno: string | null = null

const rutaBase = () => join(app.getPath('userData'), 'inventario.db')
const carpetaInterna = () => join(app.getPath('userData'), 'respaldos')
const hoy = () => fechaHora(new Date()).slice(0, 10)

function abrir() {
  db = abrirBase(rutaBase())
  tienda = new Tienda(db)
}

function respaldarTodo() {
  respaldar(db, carpetaInterna(), hoy())
  const externa = tienda.ajustes().carpetaRespaldo
  errorExterno = null
  if (externa) {
    try {
      respaldar(db, externa, hoy())
    } catch (e) {
      console.error('Copia externa:', e)
      errorExterno = 'No se pudo copiar en la carpeta elegida. Revisa que el USB esté conectado y con espacio.'
    }
  }
}
function respaldarSinCortar() {
  try {
    respaldarTodo()
  } catch (e) {
    console.error('Copia automática:', e)
  }
}

const estadoRespaldo = (): EstadoRespaldo => ({
  ultimo: listarRespaldos(carpetaInterna()).at(-1)?.slice(11, 21) ?? null,
  carpetaInterna: carpetaInterna(),
  carpetaExterna: tienda.ajustes().carpetaRespaldo,
  errorExterno
})

const sistema = (web: WebContents): Sistema => ({
  estadoRespaldo,
  respaldarAhora() {
    respaldarTodo()
    return estadoRespaldo()
  },
  async elegirCarpetaRespaldo() {
    const r = await dialog.showOpenDialog(ventana!, {
      title: 'Elige el USB o la carpeta para las copias', properties: ['openDirectory', 'createDirectory']
    })
    if (!r.canceled) {
      tienda.guardarAjustes({ carpetaRespaldo: r.filePaths[0] })
      respaldarTodo()
    }
    return estadoRespaldo()
  },
  quitarCarpetaRespaldo() {
    tienda.guardarAjustes({ carpetaRespaldo: '' })
    errorExterno = null
    return estadoRespaldo()
  },
  abrirRespaldos() {
    void shell.openPath(carpetaInterna())
  },
  async restaurar() {
    const r = await dialog.showOpenDialog(ventana!, {
      title: 'Elige la copia que quieres recuperar', defaultPath: carpetaInterna(),
      filters: [{ name: 'Copia del inventario', extensions: ['db'] }], properties: ['openFile']
    })
    if (r.canceled) return false
    const copia = r.filePaths[0]
    validarRespaldo(copia)
    const c = await dialog.showMessageBox(ventana!, {
      type: 'warning', buttons: ['Cancelar', 'Recuperar esta copia'], defaultId: 0, cancelId: 0,
      message: '¿Reemplazar los datos actuales por los de esta copia?',
      detail: `${copia}\n\nAntes se guardará lo que hay ahora, por si necesitas volver.`
    })
    if (c.response !== 1) return false
    const previa = join(carpetaInterna(), `antes-de-recuperar-${fechaHora(new Date()).replaceAll(':', '-')}.db`)
    mkdirSync(carpetaInterna(), { recursive: true })
    db.prepare('VACUUM INTO ?').run(previa)
    db.close()
    try {
      reemplazarBase(copia, rutaBase())
    } finally {
      abrir()
    }
    return true
  },
  imprimir: (ancho, alto) =>
    new Promise((listo, fallo) => {
      web.print(
        { silent: false, printBackground: true, margins: { marginType: 'none' }, pageSize: { width: Math.round(ancho * 1000), height: Math.round(alto * 1000) } },
        (ok, motivo) => (ok || /cancel/i.test(motivo) ? listo() : fallo(new ErrorTienda(`No se pudo imprimir (${motivo}).`)))
      )
    })
})

ipcMain.handle('pedir', async (ev, metodo: string, args: unknown[]): Promise<Respuesta> => {
  try {
    const objeto = (METODOS_TIENDA as readonly string[]).includes(metodo) ? tienda : sistema(ev.sender)
    if (objeto !== tienda && !Object.hasOwn(objeto, metodo)) throw new Error(`Método desconocido: ${metodo}`)
    const f = (objeto as unknown as Record<string, (...a: unknown[]) => unknown>)[metodo]
    return { ok: true, valor: await f.apply(objeto, args) }
  } catch (e) {
    if (e instanceof ErrorTienda) return { ok: false, error: e.message }
    console.error(metodo, e)
    return { ok: false, error: `Ocurrió un problema inesperado: ${e instanceof Error ? e.message : e}` }
  }
})

function crearVentana() {
  ventana = new BrowserWindow({
    width: 1280, height: 800, minWidth: 960, minHeight: 620, show: false, backgroundColor: '#f6f5f2',
    webPreferences: { preload: join(__dirname, '../preload/index.cjs') }
  })
  ventana.once('ready-to-show', () => {
    ventana?.maximize()
    ventana?.show()
  })
  ventana.on('closed', () => (ventana = null))
  ventana.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  ventana.webContents.on('will-navigate', (e) => e.preventDefault())
  void ventana.loadURL(process.env.ELECTRON_RENDERER_URL ?? 'app://inventario/index.html')
}

// Dos copias abiertas a la vez confundirían a quien vende.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (ventana?.isMinimized()) ventana.restore()
    ventana?.focus()
  })
  void app.whenReady().then(() => {
    try {
      mkdirSync(app.getPath('userData'), { recursive: true })
      abrir()
    } catch (e) {
      dialog.showErrorBox(
        'No se pudieron abrir los datos',
        `${e instanceof Error ? e.message : e}\n\nNo se borró nada. Las copias de seguridad están en:\n${carpetaInterna()}`
      )
      app.exit(1)
      return
    }
    protocol.handle('app', async (pedido) => {
      const url = new URL(pedido.url)
      if (url.host === 'foto') {
        const datos = tienda.foto(Number(url.pathname.slice(1)))
        return datos
          ? new Response(Buffer.from(datos), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'max-age=31536000, immutable' } })
          : new Response(null, { status: 404 })
      }
      const archivo = join(PAGINAS, decodeURIComponent(url.pathname))
      if (!archivo.startsWith(PAGINAS)) return new Response(null, { status: 403 })
      const r = await net.fetch(pathToFileURL(archivo).href)
      if (!archivo.endsWith('.html')) return r
      return new Response(r.body, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': CSP } })
    })
    if (app.isPackaged) Menu.setApplicationMenu(null)
    respaldarSinCortar()
    setInterval(respaldarSinCortar, 30 * 60_000)
    crearVentana()
  })
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', () => {
    if (!db?.isOpen) return
    respaldarSinCortar()
    db.close()
  })
}
