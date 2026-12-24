import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('puente', {
  pedir: (metodo: string, args: unknown[]) => ipcRenderer.invoke('pedir', metodo, args)
})
