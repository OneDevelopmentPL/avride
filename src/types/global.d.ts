import type {
  BoardInfo,
  CliStatus,
  CompilerDiagnostic,
  CompileResult,
  InstalledCore,
  InstalledLibrary,
  LibrarySymbolIndex,
  MemorySection,
  ProjectInfo,
  RegistryLibrary,
  SerialPortInfo,
  UploadResult,
} from './ide';

export interface AvrideApi {
  platform: NodeJS.Platform;
  setUnsavedChanges: (hasUnsavedChanges: boolean) => void;
  getCliStatus: () => Promise<CliStatus>;
  listAllBoards: () => Promise<BoardInfo[]>;
  listPorts: () => Promise<SerialPortInfo[]>;
  listCores: () => Promise<InstalledCore[]>;
  installCore: (coreId: string) => Promise<{ success: boolean; stdout: string; stderr: string }>;
  listLibraries: () => Promise<InstalledLibrary[]>;
  searchLibraries: (query: string) => Promise<RegistryLibrary[]>;
  browseRegistry: (
    query?: string,
    offset?: number,
    limit?: number
  ) => Promise<{ total: number; totalRegistry: number; items: RegistryLibrary[] }>;
  updateLibraryIndex: () => Promise<{ success: boolean; stdout: string; stderr: string }>;
  installLibrary: (
    name: string,
    version?: string
  ) => Promise<{ success: boolean; stdout: string; stderr: string }>;
  uninstallLibrary: (name: string) => Promise<{ success: boolean; stdout: string; stderr: string }>;
  indexLibraries: (fqbn?: string) => Promise<LibrarySymbolIndex>;
  liveCheck: (
    projectPath: string,
    projectName: string,
    unsavedFiles: Array<{ relativePath: string; content: string }>,
    fqbn: string,
    warningsAll: boolean
  ) => Promise<{
    cancelled?: boolean;
    diagnostics: CompilerDiagnostic[];
    flash?: MemorySection;
    ram?: MemorySection;
  }>;
  compile: (projectPath: string, fqbn: string, warningsAll: boolean) => Promise<CompileResult>;
  upload: (projectPath: string, fqbn: string, port: string) => Promise<UploadResult>;
  getPreprocessedCpp: (projectPath: string) => Promise<{ found: boolean; content?: string; path?: string }>;

  initStarterProject: () => Promise<ProjectInfo>;
  openProjectDialog: () => Promise<ProjectInfo | null>;
  scanProject: (rootPath: string) => Promise<ProjectInfo>;
  createProject: (name: string, template: 'clean-ino' | 'modular-cpp', fqbn?: string) => Promise<ProjectInfo>;
  createFile: (projectRoot: string, relativePath: string, content?: string) => Promise<string>;
  createModule: (projectRoot: string, moduleName: string) => Promise<string[]>;
  readFile: (filePath: string) => Promise<string>;
  writeFile: (filePath: string, content: string) => Promise<boolean>;
  deleteFile: (filePath: string) => Promise<boolean>;
  saveProjectFqbn: (projectRoot: string, fqbn: string) => Promise<boolean>;

  serialConnect: (portPath: string, baudRate: number) => Promise<{ success: boolean; error?: string }>;
  serialDisconnect: () => Promise<void>;
  serialSend: (data: string) => Promise<{ success: boolean; error?: string }>;
  serialReset: () => Promise<{ success: boolean; error?: string }>;

  onCliOutput: (cb: (payload: { stream: 'stdout' | 'stderr'; text: string }) => void) => () => void;
  onSerialData: (cb: (payload: { line: string; timestamp: number }) => void) => () => void;
  onSerialStatus: (
    cb: (payload: { connected: boolean; path: string | null; baudRate?: number }) => void
  ) => () => void;
  onSerialError: (cb: (payload: { message: string }) => void) => () => void;
}

declare global {
  interface Window {
    avride: AvrideApi;
  }
}
