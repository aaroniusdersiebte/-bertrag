const fs = require('fs').promises;
const fsSync = require('fs');
const path = require('path');
const chokidar = require('chokidar');

const watchers = new Map();

// Helper function to check if path should be excluded
function shouldExclude(filePath, excludePatterns) {
  return excludePatterns.some(pattern => {
    if (pattern.includes('*')) {
      const regex = new RegExp('^' + pattern.replace(/\*/g, '.*') + '$');
      return regex.test(path.basename(filePath));
    }
    return filePath.includes(pattern);
  });
}

// Get all files recursively
async function getAllFiles(dir, excludePatterns = []) {
  const files = [];

  async function scan(currentDir) {
    try {
      const entries = await fs.readdir(currentDir, { withFileTypes: true });

      for (const entry of entries) {
        const fullPath = path.join(currentDir, entry.name);
        const relativePath = path.relative(dir, fullPath);

        if (shouldExclude(relativePath, excludePatterns)) {
          continue;
        }

        if (entry.isDirectory()) {
          await scan(fullPath);
        } else {
          files.push(relativePath);
        }
      }
    } catch (error) {
      console.error(`Error scanning ${currentDir}:`, error);
    }
  }

  await scan(dir);
  return files;
}

// Copy file with directory creation
async function copyFile(source, target) {
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.copyFile(source, target);
}

// Main sync function
async function syncFolders(sourceDir, targetDir, excludePatterns = []) {
  const stats = {
    copied: 0,
    deleted: 0,
    errors: [],
    startTime: Date.now()
  };

  try {
    // Ensure source exists
    await fs.access(sourceDir);

    // Ensure target exists
    await fs.mkdir(targetDir, { recursive: true });

    // Get all files from source and target
    const sourceFiles = await getAllFiles(sourceDir, excludePatterns);
    const targetFiles = await getAllFiles(targetDir, excludePatterns);

    // Copy new and updated files from source to target
    for (const file of sourceFiles) {
      const sourcePath = path.join(sourceDir, file);
      const targetPath = path.join(targetDir, file);

      try {
        let shouldCopy = false;

        try {
          const sourceStats = await fs.stat(sourcePath);
          const targetStats = await fs.stat(targetPath);

          // Compare modification times
          if (sourceStats.mtime > targetStats.mtime) {
            shouldCopy = true;
          }
        } catch (error) {
          // Target file doesn't exist
          shouldCopy = true;
        }

        if (shouldCopy) {
          await copyFile(sourcePath, targetPath);
          stats.copied++;
        }
      } catch (error) {
        stats.errors.push({ file, error: error.message });
      }
    }

    // Delete files from target that don't exist in source
    for (const file of targetFiles) {
      if (!sourceFiles.includes(file)) {
        const targetPath = path.join(targetDir, file);

        try {
          await fs.unlink(targetPath);
          stats.deleted++;
        } catch (error) {
          stats.errors.push({ file, error: error.message });
        }
      }
    }

    // Clean up empty directories in target
    await cleanEmptyDirectories(targetDir, excludePatterns);

    stats.duration = Date.now() - stats.startTime;
    return stats;
  } catch (error) {
    stats.errors.push({ error: error.message });
    stats.duration = Date.now() - stats.startTime;
    return stats;
  }
}

// Clean up empty directories
async function cleanEmptyDirectories(dir, excludePatterns = []) {
  const entries = await fs.readdir(dir, { withFileTypes: true });

  for (const entry of entries) {
    if (entry.isDirectory()) {
      const fullPath = path.join(dir, entry.name);
      const relativePath = path.relative(dir, fullPath);

      if (shouldExclude(relativePath, excludePatterns)) {
        continue;
      }

      await cleanEmptyDirectories(fullPath, excludePatterns);

      try {
        await fs.rmdir(fullPath);
      } catch (error) {
        // Directory not empty or other error, ignore
      }
    }
  }
}

// Start watching a folder pair
function startWatching(syncPair, excludePatterns, onSync) {
  if (watchers.has(syncPair.id)) {
    stopWatching(syncPair.id);
  }

  const ignored = excludePatterns.map(pattern => {
    if (pattern.includes('*')) {
      return new RegExp(pattern.replace(/\*/g, '.*'));
    }
    return `**/${pattern}/**`;
  });

  try {
    const watcher = chokidar.watch(syncPair.source, {
      ignored,
      persistent: true,
      ignoreInitial: true,
      usePolling: true, // Use polling for WSL/network paths
      interval: 1000,
      binaryInterval: 3000,
      awaitWriteFinish: {
        stabilityThreshold: 500,
        pollInterval: 100
      }
    });

    let syncTimeout;

    const triggerSync = () => {
      clearTimeout(syncTimeout);
      syncTimeout = setTimeout(async () => {
        try {
          const result = await syncFolders(syncPair.source, syncPair.target, excludePatterns);
          onSync(result);
        } catch (error) {
          console.error('Sync error:', error);
        }
      }, 1000);
    };

    watcher
      .on('add', triggerSync)
      .on('change', triggerSync)
      .on('unlink', triggerSync)
      .on('addDir', triggerSync)
      .on('unlinkDir', triggerSync)
      .on('error', error => console.error('Watcher error:', error));

    watchers.set(syncPair.id, { watcher, timeout: syncTimeout });
  } catch (error) {
    console.error('Failed to start watcher:', error);
  }
}

// Stop watching a folder pair
function stopWatching(syncPairId) {
  if (!syncPairId) {
    // Stop all watchers
    for (const [id, { watcher, timeout }] of watchers.entries()) {
      clearTimeout(timeout);
      watcher.close();
    }
    watchers.clear();
  } else {
    const watcherData = watchers.get(syncPairId);
    if (watcherData) {
      clearTimeout(watcherData.timeout);
      watcherData.watcher.close();
      watchers.delete(syncPairId);
    }
  }
}

module.exports = {
  syncFolders,
  startWatching,
  stopWatching
};
