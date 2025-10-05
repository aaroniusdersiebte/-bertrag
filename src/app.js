// Window controls
document.getElementById('minimize-btn').addEventListener('click', () => {
  window.api.windowMinimize();
});

document.getElementById('maximize-btn').addEventListener('click', () => {
  window.api.windowMaximize();
});

document.getElementById('close-btn').addEventListener('click', () => {
  window.api.windowClose();
});

// State
let syncPairs = [];
let settings = {};
let currentEditingPair = null;
let activeSyncs = new Set();

// Initialize
async function init() {
  syncPairs = await window.api.getSyncPairs();
  settings = await window.api.getSettings();
  renderSyncPairs();

  // Listen for sync completion
  window.api.onSyncComplete((data) => {
    handleSyncComplete(data);
  });

  // Auto-start watchers for pairs with auto-sync enabled
  syncPairs.forEach(pair => {
    if (pair.autoSync) {
      startAutoSync(pair.id);
    }
  });
}

// Render sync pairs
function renderSyncPairs() {
  const container = document.getElementById('sync-pairs-list');

  if (syncPairs.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>Keine Sync Paare</h3>
        <p>Erstelle dein erstes Sync Paar um zu beginnen</p>
      </div>
    `;
    return;
  }

  container.innerHTML = syncPairs.map(pair => `
    <div class="sync-pair-card" data-id="${pair.id}">
      <div class="sync-pair-header">
        <div class="sync-pair-name">${pair.name}</div>
        <div class="sync-pair-actions">
          <button class="icon-btn sync-btn" data-id="${pair.id}" title="Jetzt synchronisieren">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M13 8c0 2.76-2.24 5-5 5s-5-2.24-5-5 2.24-5 5-5c1.31 0 2.5.51 3.39 1.33" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
              <path d="M11 1v4h4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>
          <button class="icon-btn auto-sync-btn ${pair.autoSync ? 'active' : ''}" data-id="${pair.id}" title="Auto-Sync ${pair.autoSync ? 'deaktivieren' : 'aktivieren'}">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.5"/>
              <path d="M8 4v4l3 2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            </svg>
          </button>
          <button class="icon-btn edit-btn" data-id="${pair.id}" title="Bearbeiten">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M11.5 2.5l2 2L6 12H4v-2L11.5 2.5z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>
          <button class="icon-btn delete-btn delete" data-id="${pair.id}" title="Löschen">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M2 4h12M5.5 4V3a1 1 0 011-1h3a1 1 0 011 1v1m2 0v9a1 1 0 01-1 1h-7a1 1 0 01-1-1V4h9z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            </svg>
          </button>
        </div>
      </div>
      <div class="sync-pair-paths">
        <div class="path-row">
          <span class="path-label">Quelle:</span>
          <span class="path-value">${pair.source}</span>
        </div>
        <div class="path-row">
          <span class="path-label">Ziel:</span>
          <span class="path-value">${pair.target}</span>
        </div>
      </div>
      <div class="sync-pair-status">
        <div class="status-indicator">
          <div class="status-dot ${getStatusClass(pair)}"></div>
          <span>${getStatusText(pair)}</span>
        </div>
        <span>${pair.lastSync ? formatDate(pair.lastSync) : 'Noch nie synchronisiert'}</span>
      </div>
    </div>
  `).join('');

  // Add event listeners
  document.querySelectorAll('.sync-btn').forEach(btn => {
    btn.addEventListener('click', () => syncNow(btn.dataset.id));
  });

  document.querySelectorAll('.auto-sync-btn').forEach(btn => {
    btn.addEventListener('click', () => toggleAutoSync(btn.dataset.id));
  });

  document.querySelectorAll('.edit-btn').forEach(btn => {
    btn.addEventListener('click', () => editPair(btn.dataset.id));
  });

  document.querySelectorAll('.delete-btn').forEach(btn => {
    btn.addEventListener('click', () => deletePair(btn.dataset.id));
  });
}

// Status helpers
function getStatusClass(pair) {
  if (activeSyncs.has(pair.id)) return 'syncing';
  if (pair.lastSync) return 'success';
  return '';
}

function getStatusText(pair) {
  if (activeSyncs.has(pair.id)) return 'Synchronisiert...';
  if (pair.autoSync && !activeSyncs.has(pair.id)) return 'Auto-Sync aktiv';
  return 'Bereit';
}

function formatDate(dateString) {
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);

  if (diffMins < 1) return 'Gerade eben';
  if (diffMins < 60) return `vor ${diffMins} Min.`;

  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `vor ${diffHours} Std.`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Gestern';
  if (diffDays < 7) return `vor ${diffDays} Tagen`;

  return date.toLocaleDateString('de-DE');
}

// Sync operations
async function syncNow(id) {
  activeSyncs.add(id);
  renderSyncPairs();

  const result = await window.api.syncNow(id);

  if (result.success) {
    console.log(`Sync completed: ${result.copied} copied, ${result.deleted} deleted`);
  } else {
    console.error('Sync failed:', result.error);
  }
}

async function toggleAutoSync(id) {
  const pair = syncPairs.find(p => p.id === id);

  if (pair.autoSync) {
    // Disable auto-sync
    pair.autoSync = false;
    await window.api.saveSyncPair(pair);
    await window.api.stopAutoSync(id);
  } else {
    // Enable auto-sync
    pair.autoSync = true;
    await window.api.saveSyncPair(pair);
    await startAutoSync(id);
  }

  await init();
}

async function startAutoSync(id) {
  const result = await window.api.startAutoSync(id);
  if (result.success) {
    activeSyncs.add(id);
  }
}

function handleSyncComplete(data) {
  const { id, result } = data;

  activeSyncs.delete(id);

  // Update the pair's lastSync time
  const pair = syncPairs.find(p => p.id === id);
  if (pair) {
    pair.lastSync = new Date().toISOString();
  }

  renderSyncPairs();

  console.log(`Sync ${id} completed:`, result);
}

// Modal handling
const modal = document.getElementById('modal');
const modalTitle = document.getElementById('modal-title');
const modalCloseBtn = document.getElementById('modal-close-btn');
const modalCancelBtn = document.getElementById('modal-cancel-btn');
const modalSaveBtn = document.getElementById('modal-save-btn');

const pairNameInput = document.getElementById('pair-name');
const pairSourceInput = document.getElementById('pair-source');
const pairTargetInput = document.getElementById('pair-target');
const pairAutoSyncInput = document.getElementById('pair-auto-sync');

const selectSourceBtn = document.getElementById('select-source-btn');
const selectTargetBtn = document.getElementById('select-target-btn');

document.getElementById('add-pair-btn').addEventListener('click', () => {
  currentEditingPair = null;
  modalTitle.textContent = 'Neues Sync Paar';
  pairNameInput.value = '';
  pairSourceInput.value = '';
  pairTargetInput.value = '';
  pairAutoSyncInput.checked = false;
  modal.classList.remove('hidden');
});

modalCloseBtn.addEventListener('click', () => {
  modal.classList.add('hidden');
});

modalCancelBtn.addEventListener('click', () => {
  modal.classList.add('hidden');
});

selectSourceBtn.addEventListener('click', async () => {
  const folder = await window.api.selectFolder();
  if (folder) {
    pairSourceInput.value = folder;
  }
});

selectTargetBtn.addEventListener('click', async () => {
  const folder = await window.api.selectFolder();
  if (folder) {
    pairTargetInput.value = folder;
  }
});

modalSaveBtn.addEventListener('click', async () => {
  const name = pairNameInput.value.trim();
  const source = pairSourceInput.value.trim();
  const target = pairTargetInput.value.trim();
  const autoSync = pairAutoSyncInput.checked;

  if (!name || !source || !target) {
    alert('Bitte alle Felder ausfüllen');
    return;
  }

  const pair = {
    id: currentEditingPair?.id,
    name,
    source,
    target,
    autoSync,
    lastSync: currentEditingPair?.lastSync
  };

  await window.api.saveSyncPair(pair);
  modal.classList.add('hidden');
  await init();
});

function editPair(id) {
  const pair = syncPairs.find(p => p.id === id);
  if (!pair) return;

  currentEditingPair = pair;
  modalTitle.textContent = 'Sync Paar bearbeiten';
  pairNameInput.value = pair.name;
  pairSourceInput.value = pair.source;
  pairTargetInput.value = pair.target;
  pairAutoSyncInput.checked = pair.autoSync;
  modal.classList.remove('hidden');
}

async function deletePair(id) {
  if (!confirm('Möchtest du dieses Sync Paar wirklich löschen?')) {
    return;
  }

  await window.api.deleteSyncPair(id);
  await init();
}

// Settings modal
const settingsModal = document.getElementById('settings-modal');
const settingsBtn = document.getElementById('settings-btn');
const settingsModalCloseBtn = document.getElementById('settings-modal-close-btn');
const settingsCancelBtn = document.getElementById('settings-cancel-btn');
const settingsSaveBtn = document.getElementById('settings-save-btn');
const excludePatternsTextarea = document.getElementById('exclude-patterns');

settingsBtn.addEventListener('click', () => {
  excludePatternsTextarea.value = settings.excludePatterns.join('\n');
  settingsModal.classList.remove('hidden');
});

settingsModalCloseBtn.addEventListener('click', () => {
  settingsModal.classList.add('hidden');
});

settingsCancelBtn.addEventListener('click', () => {
  settingsModal.classList.add('hidden');
});

settingsSaveBtn.addEventListener('click', async () => {
  const patterns = excludePatternsTextarea.value
    .split('\n')
    .map(p => p.trim())
    .filter(p => p.length > 0);

  settings.excludePatterns = patterns;
  await window.api.saveSettings(settings);
  settingsModal.classList.add('hidden');
});

// Close modals on background click
modal.addEventListener('click', (e) => {
  if (e.target === modal) {
    modal.classList.add('hidden');
  }
});

settingsModal.addEventListener('click', (e) => {
  if (e.target === settingsModal) {
    settingsModal.classList.add('hidden');
  }
});

// Initialize app
init();
