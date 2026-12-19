import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import {
  browseLibraryRegistry,
  compileProject,
  getCliStatus,
  installCore,
  installLibrary,
  listAllBoards,
  listConnectedBoards,
  listCores,
  listLibraries,
  liveCheckProject,
  readPreprocessedCpp,
  searchLibraries,
  uninstallLibrary,
  updateLibraryIndex,
  uploadProject,
} from './arduinoCli';
import { indexInstalledLibraries } from './libraryIndexer';
import {
  createCppModule,
  createNewProject,
  ensureStarterProject,
  getDefaultWorkspaceDir,
  saveProjectFqbn,
  scanProject,
} from './projectManager';
import { resolveExistingProjectFile, resolveNewProjectFile } from './projectAccess';
import { SerialManager } from './serialManager';

let mainWindow: BrowserWindow | null = null;
let activeProjectRoot: string | null = null;
let hasUnsavedChanges = false;
let allowWindowClose = false;
let closePromptOpen = false;
const serialManager = new SerialManager(() => mainWindow);

function activateProject(rootPath: string): void {
  activeProjectRoot = fs.realpathSync(rootPath);
}

function requireActiveProject(rootPath?: string): string {
  if (!activeProjectRoot) {
    throw new Error('No active project');
  }
  if (rootPath && fs.realpathSync(rootPath) !== activeProjectRoot) {
    throw new Error('Requested project is not the active project');
  }
  return activeProjectRoot;
}

function createWindow() {
  const isMac = process.platform === 'darwin';
  allowWindowClose = false;

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 620,
    backgroundColor: '#0e1015',
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    trafficLightPosition: isMac ? { x: 14, y: 12 } : undefined,
    autoHideMenuBar: !isMac,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (process.env.VITE_DEV_SERVER_URL || !app.isPackaged) {
    const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
    mainWindow.loadURL(devUrl).catch(() => {
      mainWindow?.loadFile(path.join(__dirname, '../dist/index.html'));
    });
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  const window = mainWindow;
  window.on('close', (event) => {
    if (allowWindowClose || !hasUnsavedChanges) return;

    event.preventDefault();
    if (closePromptOpen) return;
    closePromptOpen = true;
    void dialog
      .showMessageBox(window, {
        type: 'warning',
        buttons: ['Cancel', 'Discard changes'],
        defaultId: 0,
        cancelId: 0,
        message: 'There are unsaved changes.',
        detail: 'Close AvrIDE and discard them?',
      })
      .then(({ response }) => {
        if (response === 1 && !window.isDestroyed()) {
          hasUnsavedChanges = false;
          allowWindowClose = true;
          window.close();
        }
      })
      .catch((error: unknown) => {
        console.error('Failed to show the unsaved-changes prompt:', error);
      })
      .finally(() => {
        closePromptOpen = false;
      });
  });

  window.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.on('window:unsavedChanges', (event, value: unknown) => {
  if (event.sender !== mainWindow?.webContents) return;
  hasUnsavedChanges = value === true;
});

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', async () => {
  await serialManager.disconnect();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

function emitCliOutput(stream: 'stdout' | 'stderr', text: string) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('cli:output', { stream, text });
  }
}

// --- CLI IPC ---
ipcMain.handle('cli:status', () => getCliStatus());
ipcMain.handle('cli:boards', () => listAllBoards());
ipcMain.handle('cli:cores', () => listCores());
ipcMain.handle('cli:installCore', (_e, coreId: string) => installCore(coreId, emitCliOutput));
ipcMain.handle('cli:libs', () => listLibraries());
ipcMain.handle('cli:searchLibs', (_e, query: string) => searchLibraries(query));
ipcMain.handle('cli:browseRegistry', (_e, query: string, offset: number, limit: number) =>
  browseLibraryRegistry(query, offset, limit)
);
ipcMain.handle('cli:updateLibIndex', () => updateLibraryIndex(emitCliOutput));
ipcMain.handle('cli:installLib', (_e, name: string, version?: string) =>
  installLibrary(name, version, emitCliOutput)
);
ipcMain.handle('cli:uninstallLib', (_e, name: string) => uninstallLibrary(name, emitCliOutput));
ipcMain.handle('cli:indexLibs', (_e, fqbn?: string) => indexInstalledLibraries(fqbn));
ipcMain.handle(
  'cli:liveCheck',
  (
    _e,
    projectPath: string,
    projectName: string,
    unsavedFiles: Array<{ relativePath: string; content: string }>,
    fqbn: string,
    warningsAll: boolean
  ) =>
    liveCheckProject(
      requireActiveProject(projectPath),
      projectName,
      unsavedFiles,
      fqbn,
      warningsAll
    )
);

ipcMain.handle('cli:ports', async () => {
  const [cliPorts, nativePorts] = await Promise.all([
    listConnectedBoards(),
    serialManager.listPorts(),
  ]);

  const byPath = new Map<string, {
    path: string;
    label: string;
    boardName?: string;
    fqbn?: string;
    manufacturer?: string;
    serialNumber?: string;
  }>();

  for (const p of nativePorts) {
    byPath.set(p.path, p);
  }
  for (const p of cliPorts) {
    const existing = byPath.get(p.path);
    byPath.set(p.path, {
      ...existing,
      ...p,
      boardName: p.boardName || existing?.boardName,
      fqbn: p.fqbn || existing?.fqbn,
    });
  }

  return Array.from(byPath.values());
});

ipcMain.handle('cli:compile', (_e, projectPath: string, fqbn: string, warningsAll: boolean) =>
  compileProject(requireActiveProject(projectPath), fqbn, warningsAll, emitCliOutput)
);

ipcMain.handle('cli:upload', async (_e, projectPath: string, fqbn: string, port: string) => {
  // Release serial port before flashing so upload doesn't fail with "Resource busy"
  const wasConnectedToTarget = serialManager.getActivePath() === port;
  if (wasConnectedToTarget) {
    await serialManager.disconnect();
  }
  return uploadProject(requireActiveProject(projectPath), fqbn, port, emitCliOutput);
});

ipcMain.handle('cli:preprocessedCpp', (_e, projectPath: string) =>
  readPreprocessedCpp(requireActiveProject(projectPath))
);

// --- Project IPC ---
ipcMain.handle('project:initStarter', () => {
  const project = ensureStarterProject();
  activateProject(project.rootPath);
  return project;
});

ipcMain.handle('project:openDialog', async () => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
    title: 'Open Arduino Sketch / Project Folder',
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  const project = scanProject(result.filePaths[0]);
  activateProject(project.rootPath);
  return project;
});

ipcMain.handle('project:scan', (_e, rootPath: string) => {
  requireActiveProject(rootPath);
  return scanProject(rootPath);
});

ipcMain.handle(
  'project:create',
  (_e, name: string, template: 'clean-ino' | 'modular-cpp', fqbn?: string) => {
    const workspace = getDefaultWorkspaceDir();
    fs.mkdirSync(workspace, { recursive: true });
    const project = createNewProject(workspace, name, template, fqbn);
    activateProject(project.rootPath);
    return project;
  }
);

ipcMain.handle(
  'project:createFile',
  (_e, projectRoot: string, relativePath: string, content = '') => {
    const activeRoot = requireActiveProject(projectRoot);
    const targetPath = resolveNewProjectFile(activeRoot, relativePath);
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    resolveNewProjectFile(activeRoot, relativePath);
    if (!fs.existsSync(targetPath)) {
      fs.writeFileSync(targetPath, content, 'utf-8');
    }
    return targetPath;
  }
);

ipcMain.handle('project:createModule', (_e, projectRoot: string, moduleName: string) => {
  const activeRoot = requireActiveProject(projectRoot);
  return createCppModule(activeRoot, moduleName);
});

ipcMain.handle('project:readFile', (_e, filePath: string) => {
  const safePath = resolveExistingProjectFile(requireActiveProject(), filePath);
  return fs.readFileSync(safePath, 'utf-8');
});

ipcMain.handle('project:writeFile', (_e, filePath: string, content: string) => {
  const safePath = resolveExistingProjectFile(requireActiveProject(), filePath);
  fs.writeFileSync(safePath, content, 'utf-8');
  return true;
});

ipcMain.handle('project:deleteFile', (_e, filePath: string) => {
  const safePath = resolveExistingProjectFile(requireActiveProject(), filePath);
  if (fs.existsSync(safePath)) {
    fs.unlinkSync(safePath);
  }
  return true;
});

ipcMain.handle('project:saveFqbn', (_e, projectRoot: string, fqbn: string) => {
  saveProjectFqbn(requireActiveProject(projectRoot), fqbn);
  return true;
});

// --- Serial IPC ---
ipcMain.handle('serial:connect', (_e, portPath: string, baudRate: number) =>
  serialManager.connect(portPath, baudRate)
);
ipcMain.handle('serial:disconnect', () => serialManager.disconnect());
ipcMain.handle('serial:send', (_e, data: string) => serialManager.send(data));
ipcMain.handle('serial:reset', () => serialManager.pulseReset());
