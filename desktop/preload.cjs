const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('sornaDesktop', {
  product: process.argv.includes('--sorna-management')?'management':'installer',
  login: input => ipcRenderer.invoke('sorna:admin-login',input),
  logout: () => ipcRenderer.invoke('sorna:admin-logout'),
  connectionInfo: () => ipcRenderer.invoke('sorna:connection-info'),
  openManagement: () => ipcRenderer.invoke('sorna:open-management'),
  openWebPanel: url => ipcRenderer.invoke('sorna:open-web-panel', url),
  copy: text => ipcRenderer.invoke('sorna:copy', String(text)),
  onSessionExpired: callback => {const listener=()=>callback();ipcRenderer.on('sorna:session-expired',listener);return ()=>ipcRenderer.removeListener('sorna:session-expired',listener);},
  testSSH: target => ipcRenderer.invoke('sorna:ssh-test', target),
  freeDomain: input => ipcRenderer.invoke('sorna:free-domain', input),
  plan: draft => ipcRenderer.invoke('sorna:plan', draft),
  install: draft => ipcRenderer.invoke('sorna:install', draft),
  status: () => ipcRenderer.invoke('sorna:status'),
  rpc: (method, args) => ipcRenderer.invoke('sorna:rpc', {method,args}),
  localInfo: () => ipcRenderer.invoke('sorna:local-info'),
  localOptions: options => ipcRenderer.invoke('sorna:local-options',options),
  resetServerLocks: target => ipcRenderer.invoke('sorna:reset-server-locks', target),
  onProgress: callback => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('sorna:progress', listener);
    return () => ipcRenderer.removeListener('sorna:progress', listener);
  }
});
