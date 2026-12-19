export interface ProjectFile {
  name: string;
  path: string;
  relativePath: string;
  extension: string;
  isMainIno?: boolean;
}

export interface ProjectInfo {
  name: string;
  rootPath: string;
  files: ProjectFile[];
  fqbn?: string;
}

export interface BoardInfo {
  name: string;
  fqbn: string;
  platform?: string;
  port?: string;
  protocol?: string;
}

export interface SerialPortInfo {
  path: string;
  label: string;
  boardName?: string;
  fqbn?: string;
  manufacturer?: string;
  serialNumber?: string;
}

export interface CompilerDiagnostic {
  file: string;
  line: number;
  column: number;
  severity: 'error' | 'warning' | 'info' | 'hint';
  message: string;
  source: 'compiler';
  ruleId?: string;
  suggestion?: string;
}

export interface MemorySection {
  name: string;
  size: number;
  maxSize: number;
  percentage: number;
}

export interface CompileResult {
  success: boolean;
  stdout: string;
  stderr: string;
  diagnostics: CompilerDiagnostic[];
  flash?: MemorySection;
  ram?: MemorySection;
  buildPath?: string;
  durationMs: number;
}

export interface UploadResult {
  success: boolean;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export interface InstalledCore {
  id: string;
  installed: string;
  latest: string;
  name: string;
}

export interface InstalledLibrary {
  name: string;
  version: string;
  sentence?: string;
  author?: string;
  includes?: string[];
}

export interface RegistryLibrary {
  name: string;
  version: string;
  author?: string;
  sentence?: string;
  category?: string;
  website?: string;
  availableVersions?: string[];
}

export interface CliStatus {
  available: boolean;
  checking?: boolean;
  version?: string;
  path?: string;
  error?: string;
}

export interface IndexedMember {
  name: string;
  signature: string;
  kind: 'method' | 'field';
  returnType?: string;
}

export interface LibrarySymbolIndex {
  headers: string[];
  classes: Record<string, IndexedMember[]>;
  globals: Record<string, string>;
  functions: Array<{ name: string; signature: string; source: string }>;
  constants: Array<{ name: string; signature: string; source: string }>;
  libraryCount: number;
}

export interface EditorSettings {
  liveErrorCheck: boolean;
  liveCheckDelayMs: number;
  compilerWarningsAll: boolean;
  smoothScrolling: boolean;
  cursorSmoothCaretAnimation: boolean;
  bracketPairColorization: boolean;
  fontLigatures: boolean;
  minimap: boolean;
  wordWrap: boolean;
}
