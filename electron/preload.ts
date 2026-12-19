import { contextBridge, ipcRenderer } from 'electron';

const avrideApi = {
  platform: process.platform,
  setUnsavedChanges: (hasUnsavedChanges: boolean) =>
    ipcRenderer.send('window:unsavedChanges', hasUnsavedChanges),

  // CLI & Boards
  getCliStatus: () => ipcRenderer.invoke('cli:status'),
  listAllBoards: () => ipcRenderer.invoke('cli:boards'),
  listPorts: () => ipcRenderer.invoke('cli:ports'),
  listCores: () => ipcRenderer.invoke('cli:cores'),
  installCore: (coreId: string) => ipcRenderer.invoke('cli:installCore', coreId),
  listLibraries: () => ipcRenderer.invoke('cli:libs'),
  searchLibraries: (query: string) => ipcRenderer.invoke('cli:searchLibs', query),
  browseRegistry: (query = '', offset = 0, limit = 100) =>
    ipcRenderer.invoke('cli:browseRegistry', query, offset, limit),
  updateLibraryIndex: () => ipcRenderer.invoke('cli:updateLibIndex'),
  installLibrary: (name: string, version?: string) =>
    ipcRenderer.invoke('cli:installLib', name, version),
  uninstallLibrary: (name: string) => ipcRenderer.invoke('cli:uninstallLib', name),
  indexLibraries: (fqbn?: string) => ipcRenderer.invoke('cli:indexLibs', fqbn),
  liveCheck: (
    projectPath: string,
    projectName: string,
    unsavedFiles: Array<{ relativePath: string; content: string }>,
    fqbn: string,
    warningsAll: boolean
  ) => ipcRenderer.invoke('cli:liveCheck', projectPath, projectName, unsavedFiles, fqbn, warningsAll),
  compile: (projectPath: string, fqbn: string, warningsAll: boolean) =>
    ipcRenderer.invoke('cli:compile', projectPath, fqbn, warningsAll),
  upload: (projectPath: string, fqbn: string, port: string) =>
    ipcRenderer.invoke('cli:upload', projectPath, fqbn, port),
  getPreprocessedCpp: (projectPath: string) =>
    ipcRenderer.invoke('cli:preprocessedCpp', projectPath),

  // Projects & Files
  initStarterProject: () => ipcRenderer.invoke('project:initStarter'),
  openProjectDialog: () => ipcRenderer.invoke('project:openDialog'),
  scanProject: (rootPath: string) => ipcRenderer.invoke('project:scan', rootPath),
  createProject: (name: string, template: 'clean-ino' | 'modular-cpp', fqbn?: string) =>
    ipcRenderer.invoke('project:create', name, template, fqbn),
  createFile: (projectRoot: string, relativePath: string, content?: string) =>
    ipcRenderer.invoke('project:createFile', projectRoot, relativePath, content),
  createModule: (projectRoot: string, moduleName: string) =>
    ipcRenderer.invoke('project:createModule', projectRoot, moduleName),
  readFile: (filePath: string) => ipcRenderer.invoke('project:readFile', filePath),
  writeFile: (filePath: string, content: string) =>
    ipcRenderer.invoke('project:writeFile', filePath, content),
  deleteFile: (filePath: string) => ipcRenderer.invoke('project:deleteFile', filePath),
  saveProjectFqbn: (projectRoot: string, fqbn: string) =>
    ipcRenderer.invoke('project:saveFqbn', projectRoot, fqbn),

  // Serial Monitor
  serialConnect: (portPath: string, baudRate: number) =>
    ipcRenderer.invoke('serial:connect', portPath, baudRate),
  serialDisconnect: () => ipcRenderer.invoke('serial:disconnect'),
  serialSend: (data: string) => ipcRenderer.invoke('serial:send', data),
  serialReset: () => ipcRenderer.invoke('serial:reset'),

  // Event listeners
  onCliOutput: (cb: (payload: { stream: 'stdout' | 'stderr'; text: string }) => void) => {
    const handler = (_: Electron.IpcRendererEvent, payload: { stream: 'stdout' | 'stderr'; text: string }) =>
      cb(payload);
    ipcRenderer.on('cli:output', handler);
    return () => ipcRenderer.removeListener('cli:output', handler);
  },
  onSerialData: (cb: (payload: { line: string; timestamp: number }) => void) => {
    const handler = (_: Electron.IpcRendererEvent, payload: { line: string; timestamp: number }) =>
      cb(payload);
    ipcRenderer.on('serial:data', handler);
    return () => ipcRenderer.removeListener('serial:data', handler);
  },
  onSerialStatus: (cb: (payload: { connected: boolean; path: string | null; baudRate?: number }) => void) => {
    const handler = (
      _: Electron.IpcRendererEvent,
      payload: { connected: boolean; path: string | null; baudRate?: number }
    ) => cb(payload);
    ipcRenderer.on('serial:status', handler);
    return () => ipcRenderer.removeListener('serial:status', handler);
  },
  onSerialError: (cb: (payload: { message: string }) => void) => {
    const handler = (_: Electron.IpcRendererEvent, payload: { message: string }) => cb(payload);
    ipcRenderer.on('serial:error', handler);
    return () => ipcRenderer.removeListener('serial:error', handler);
  },
};

contextBridge.exposeInMainWorld('avride', avrideApi);
