/* Minimal, hardened bridge — exposes NOTHING from Node. Reads only public info. */
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('CD_DESKTOP', {
  isDesktop: true,
  info: () => ipcRenderer.invoke('cd:desktop-info')
});
