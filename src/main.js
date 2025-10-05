const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const Store = require('electron-store');
const { syncFolders, startWatching, stopWatching } = require('./sync-engine');

const store = new Store();

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 700,
    minWidth: 700,
    minHeight: 500,
    frame: false,
    backgroundColor: '#1a1a1a',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  if (process.argv.includes('--dev')) {
    mainWindow.webContents.openDevTools();
  }
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  stopWatching();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

// Window controls
ipcMain.on('window-minimize', () => {
  mainWindow.minimize();
});

ipcMain.on('window-maximize', () => {
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow.maximize();
  }
});

ipcMain.on('window-close', () => {
  mainWindow.close();
});

// Folder selection
ipcMain.handle('select-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory']
  });
  return result.canceled ? null : result.filePaths[0];
});

// Sync pairs management
ipcMain.handle('get-sync-pairs', () => {
  return store.get('syncPairs', []);
});

ipcMain.handle('save-sync-pair', (event, syncPair) => {
  const pairs = store.get('syncPairs', []);
  syncPair.id = syncPair.id || Date.now().toString();

  const existingIndex = pairs.findIndex(p => p.id === syncPair.id);
  if (existingIndex >= 0) {
    pairs[existingIndex] = syncPair;
  } else {
    pairs.push(syncPair);
  }

  store.set('syncPairs', pairs);
  return syncPair;
});

ipcMain.handle('delete-sync-pair', (event, id) => {
  const pairs = store.get('syncPairs', []);
  const filtered = pairs.filter(p => p.id !== id);
  store.set('syncPairs', filtered);
  stopWatching(id);
  return true;
});

// Settings
ipcMain.handle('get-settings', () => {
  return store.get('settings', {
    autoSync: false,
    syncInterval: 5000,
    excludePatterns: ['node_modules', '.git', '.DS_Store', 'Thumbs.db', '*.tmp', '*.log']
  });
});

ipcMain.handle('save-settings', (event, settings) => {
  store.set('settings', settings);
  return settings;
});

// Sync operations
ipcMain.handle('sync-now', async (event, syncPairId) => {
  const pairs = store.get('syncPairs', []);
  const pair = pairs.find(p => p.id === syncPairId);

  if (!pair) {
    return { success: false, error: 'Sync pair not found' };
  }

  const settings = store.get('settings', {});

  try {
    const result = await syncFolders(pair.source, pair.target, settings.excludePatterns || []);

    // Update last sync time
    pair.lastSync = new Date().toISOString();
    const pairIndex = pairs.findIndex(p => p.id === syncPairId);
    pairs[pairIndex] = pair;
    store.set('syncPairs', pairs);

    mainWindow.webContents.send('sync-complete', { id: syncPairId, result });

    return { success: true, ...result };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('start-auto-sync', (event, syncPairId) => {
  const pairs = store.get('syncPairs', []);
  const pair = pairs.find(p => p.id === syncPairId);
  const settings = store.get('settings', {});

  if (!pair) {
    return { success: false, error: 'Sync pair not found' };
  }

  startWatching(pair, settings.excludePatterns || [], (result) => {
    // Update last sync time
    pair.lastSync = new Date().toISOString();
    const pairIndex = pairs.findIndex(p => p.id === syncPairId);
    pairs[pairIndex] = pair;
    store.set('syncPairs', pairs);

    mainWindow.webContents.send('sync-complete', { id: syncPairId, result });
  });

  return { success: true };
});

ipcMain.handle('stop-auto-sync', (event, syncPairId) => {
  stopWatching(syncPairId);
  return { success: true };
});
