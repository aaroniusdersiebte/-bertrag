const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // Window controls
  windowMinimize: () => ipcRenderer.send('window-minimize'),
  windowMaximize: () => ipcRenderer.send('window-maximize'),
  windowClose: () => ipcRenderer.send('window-close'),

  // Folder selection
  selectFolder: () => ipcRenderer.invoke('select-folder'),

  // Sync pairs
  getSyncPairs: () => ipcRenderer.invoke('get-sync-pairs'),
  saveSyncPair: (syncPair) => ipcRenderer.invoke('save-sync-pair', syncPair),
  deleteSyncPair: (id) => ipcRenderer.invoke('delete-sync-pair', id),

  // Settings
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (settings) => ipcRenderer.invoke('save-settings', settings),

  // Sync operations
  syncNow: (syncPairId) => ipcRenderer.invoke('sync-now', syncPairId),
  startAutoSync: (syncPairId) => ipcRenderer.invoke('start-auto-sync', syncPairId),
  stopAutoSync: (syncPairId) => ipcRenderer.invoke('stop-auto-sync', syncPairId),

  // Events
  onSyncComplete: (callback) => {
    ipcRenderer.on('sync-complete', (event, data) => callback(data));
  }
});
