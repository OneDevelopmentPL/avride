import { spawn } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

export interface CliDiagnostic {
  file: string;
  line: number;
  column: number;
  severity: 'error' | 'warning' | 'info' | 'hint';
  message: string;
  source: 'compiler';
}

export interface MemorySection {
  name: string;
  size: number;
  maxSize: number;
  percentage: number;
}

export interface CompileOutput {
  success: boolean;
  stdout: string;
  stderr: string;
  diagnostics: CliDiagnostic[];
  flash?: MemorySection;
  ram?: MemorySection;
  buildPath: string;
  durationMs: number;
}

const CLI_QUERY_TIMEOUT_MS = 30_000;
const MAX_LIVE_CHECK_OUTPUT_BYTES = 32 * 1024 * 1024;

function getCandidateCliPaths(): string[] {
  const isWin = process.platform === 'win32';
  const exe = isWin ? 'arduino-cli.exe' : 'arduino-cli';
  const candidates: string[] = [exe];

  if (isWin) {
    if (process.resourcesPath) {
      candidates.unshift(path.join(process.resourcesPath, 'arduino-cli', exe));
    }
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
    candidates.push(
      path.join(programFiles, 'Arduino CLI', exe),
      path.join(localAppData, 'Programs', 'Arduino CLI', exe),
      path.join(os.homedir(), 'scoop', 'shims', exe),
      path.join('C:\\ProgramData\\chocolatey\\bin', exe)
    );
  } else {
    candidates.push(
      '/opt/homebrew/bin/arduino-cli',
      '/usr/local/bin/arduino-cli',
      path.join(os.homedir(), '.local', 'bin', 'arduino-cli'),
      path.join(os.homedir(), 'bin', 'arduino-cli')
    );
  }

  return candidates;
}

let cachedCliPath: string | null = null;

export function resolveArduinoCliPath(): string {
  if (cachedCliPath) return cachedCliPath;

  for (const candidate of getCandidateCliPaths()) {
    if (path.isAbsolute(candidate)) {
      if (fs.existsSync(candidate)) {
        cachedCliPath = candidate;
        return candidate;
      }
    }
  }
  return process.platform === 'win32' ? 'arduino-cli.exe' : 'arduino-cli';
}

export function getIsolatedUserDir(): string {
  const dir = path.join(os.homedir(), 'Documents', 'AvrIDE', '.arduino-user');
  fs.mkdirSync(path.join(dir, 'libraries'), { recursive: true });
  return dir;
}

function getCliEnv(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    ARDUINO_DIRECTORIES_USER: getIsolatedUserDir(),
    PATH: `${process.env.PATH || ''}${path.delimiter}/opt/homebrew/bin${path.delimiter}/usr/local/bin`,
  };
}

function runCli(
  args: string[],
  onChunk?: (stream: 'stdout' | 'stderr', text: string) => void,
  timeoutMs?: number
): Promise<{ code: number; stdout: string; stderr: string; timedOut: boolean }> {
  return new Promise((resolve) => {
    const bin = resolveArduinoCliPath();
    const child = spawn(bin, args, {
      env: getCliEnv(),
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timeout = timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          const text = `arduino-cli timed out after ${timeoutMs / 1000}s: ${args[0]}\n`;
          stderr += text;
          onChunk?.('stderr', text);
          child.kill();
        }, timeoutMs)
      : undefined;

    child.stdout.on('data', (chunk: Buffer) => {
      const text = chunk.toString();
      stdout += text;
      onChunk?.('stdout', text);
    });

    child.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString();
      stderr += text;
      onChunk?.('stderr', text);
    });

    child.on('error', (err) => {
      if (timeout) clearTimeout(timeout);
      const msg = `Failed to launch arduino-cli (${bin}): ${err.message}\n`;
      stderr += msg;
      onChunk?.('stderr', msg);
      resolve({ code: 1, stdout, stderr, timedOut: false });
    });

    child.on('close', (code) => {
      if (timeout) clearTimeout(timeout);
      resolve({ code: timedOut ? 1 : code ?? 1, stdout, stderr, timedOut });
    });
  });
}

export async function getCliStatus() {
  const res = await runCli(['version', '--format', 'json'], undefined, CLI_QUERY_TIMEOUT_MS);
  if (res.code !== 0) {
    return {
      available: false,
      error: res.stderr.trim() || 'arduino-cli not found in PATH',
    };
  }
  try {
    const parsed = JSON.parse(res.stdout);
    return {
      available: true,
      version: parsed.VersionString || parsed.version || 'unknown',
      path: resolveArduinoCliPath(),
    };
  } catch {
    return {
      available: true,
      version: res.stdout.trim(),
      path: resolveArduinoCliPath(),
    };
  }
}

export async function listAllBoards() {
  const res = await runCli(['board', 'listall', '--format', 'json'], undefined, CLI_QUERY_TIMEOUT_MS);
  if (res.code !== 0) {
    if (res.timedOut) throw new Error(res.stderr.trim());
    return [];
  }
  try {
    const parsed = JSON.parse(res.stdout);
    const boards = Array.isArray(parsed.boards) ? parsed.boards : [];
    return boards.map((b: { name?: string; fqbn?: string; platform?: { id?: string } }) => ({
      name: b.name || b.fqbn || 'Unknown Board',
      fqbn: b.fqbn || '',
      platform: b.platform?.id,
    }));
  } catch {
    return [];
  }
}

export async function listConnectedBoards() {
  const res = await runCli(['board', 'list', '--format', 'json'], undefined, CLI_QUERY_TIMEOUT_MS);
  if (res.code !== 0) {
    if (res.timedOut) throw new Error(res.stderr.trim());
    return [];
  }
  try {
    const parsed = JSON.parse(res.stdout);
    const detected = Array.isArray(parsed.detected_ports) ? parsed.detected_ports : [];
    return detected.map(
      (entry: {
        port?: { address?: string; label?: string; protocol?: string; properties?: Record<string, string> };
        matching_boards?: Array<{ name?: string; fqbn?: string }>;
      }) => {
        const portAddress = entry.port?.address || '';
        const match = entry.matching_boards?.[0];
        return {
          path: portAddress,
          label: entry.port?.label || portAddress,
          protocol: entry.port?.protocol || 'serial',
          boardName: match?.name,
          fqbn: match?.fqbn,
          serialNumber: entry.port?.properties?.serialNumber,
        };
      }
    );
  } catch {
    return [];
  }
}

export async function listCores() {
  const res = await runCli(['core', 'list', '--format', 'json'], undefined, CLI_QUERY_TIMEOUT_MS);
  if (res.code !== 0) {
    if (res.timedOut) throw new Error(res.stderr.trim());
    return [];
  }
  try {
    const parsed = JSON.parse(res.stdout);
    const platforms = Array.isArray(parsed.platforms) ? parsed.platforms : Array.isArray(parsed) ? parsed : [];
    return platforms.map((p: { id?: string; installed_version?: string; latest_version?: string; name?: string }) => ({
      id: p.id || '',
      installed: p.installed_version || '',
      latest: p.latest_version || '',
      name: p.name || p.id || '',
    }));
  } catch {
    return [];
  }
}

export async function installCore(
  coreId: string,
  onChunk?: (stream: 'stdout' | 'stderr', text: string) => void
) {
  const trimmed = coreId.trim();
  if (!trimmed) throw new Error('Platform ID is required');
  const res = await runCli(['core', 'install', trimmed], onChunk);
  return { success: res.code === 0, stdout: res.stdout, stderr: res.stderr };
}

export async function listLibraries() {
  const res = await runCli(['lib', 'list', '--format', 'json'], undefined, CLI_QUERY_TIMEOUT_MS);
  if (res.code !== 0) {
    if (res.timedOut) throw new Error(res.stderr.trim());
    return [];
  }
  try {
    const parsed = JSON.parse(res.stdout);
    const libs = Array.isArray(parsed.installed_libraries) ? parsed.installed_libraries : [];
    return libs.map(
      (item: {
        library?: {
          name?: string;
          version?: string;
          sentence?: string;
          author?: string;
          provides_includes?: string[];
        };
      }) => ({
        name: item.library?.name || 'Unknown',
        version: item.library?.version || '',
        sentence: item.library?.sentence || '',
        author: item.library?.author || '',
        includes: Array.isArray(item.library?.provides_includes)
          ? item.library!.provides_includes!
          : [],
      })
    );
  } catch {
    return [];
  }
}

export async function searchLibraries(query: string) {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const res = await runCli(['lib', 'search', trimmed, '--format', 'json']);
  if (res.code !== 0) return [];
  try {
    const parsed = JSON.parse(res.stdout);
    const libs = Array.isArray(parsed.libraries) ? parsed.libraries : [];
    return libs.slice(0, 80).map(
      (lib: {
        name?: string;
        available_versions?: string[];
        latest?: {
          version?: string;
          author?: string;
          sentence?: string;
          category?: string;
          website?: string;
        };
      }) => ({
        name: lib.name || 'Unknown',
        version: lib.latest?.version || '',
        author: lib.latest?.author || '',
        sentence: lib.latest?.sentence || '',
        category: lib.latest?.category || '',
        website: lib.latest?.website || '',
        availableVersions: Array.isArray(lib.available_versions) ? lib.available_versions : [],
      })
    );
  } catch {
    return [];
  }
}

export interface RegistryItem {
  name: string;
  version: string;
  author?: string;
  sentence?: string;
  category?: string;
  website?: string;
}

let cachedRegistry: RegistryItem[] | null = null;

function getArduinoDataDir(): string {
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Arduino15');
  }
  if (process.platform === 'win32') {
    return path.join(
      process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
      'Arduino15'
    );
  }
  return path.join(os.homedir(), '.arduino15');
}

async function ensureRegistryLoaded(): Promise<RegistryItem[]> {
  if (cachedRegistry) return cachedRegistry;

  const indexPath = path.join(getArduinoDataDir(), 'library_index.json');
  if (!fs.existsSync(indexPath)) {
    await runCli(['lib', 'update-index']);
  }

  if (!fs.existsSync(indexPath)) {
    return [];
  }

  try {
    const raw = fs.readFileSync(indexPath, 'utf-8');
    const parsed = JSON.parse(raw);
    const byName = new Map<string, RegistryItem>();
    for (const entry of parsed.libraries || []) {
      if (!entry?.name) continue;
      byName.set(entry.name, {
        name: entry.name,
        version: entry.version || '',
        author: entry.author || '',
        sentence: entry.sentence || '',
        category: entry.category || '',
        website: entry.website || '',
      });
    }
    cachedRegistry = Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name));
    return cachedRegistry;
  } catch {
    return [];
  }
}

export async function browseLibraryRegistry(query = '', offset = 0, limit = 100) {
  const all = await ensureRegistryLoaded();
  const q = query.trim().toLowerCase();
  const filtered = q
    ? all.filter(
        (l) =>
          l.name.toLowerCase().includes(q) ||
          (l.sentence || '').toLowerCase().includes(q) ||
          (l.author || '').toLowerCase().includes(q) ||
          (l.category || '').toLowerCase().includes(q)
      )
    : all;

  return {
    total: filtered.length,
    totalRegistry: all.length,
    items: filtered.slice(offset, offset + limit),
  };
}

export async function updateLibraryIndex(
  onChunk?: (stream: 'stdout' | 'stderr', text: string) => void
) {
  cachedRegistry = null;
  const res = await runCli(['lib', 'update-index'], onChunk);
  return { success: res.code === 0, stdout: res.stdout, stderr: res.stderr };
}

export async function installLibrary(
  name: string,
  version?: string,
  onChunk?: (stream: 'stdout' | 'stderr', text: string) => void
) {
  const spec = version ? `${name}@${version}` : name;
  const res = await runCli(['lib', 'install', spec], onChunk);
  return { success: res.code === 0, stdout: res.stdout, stderr: res.stderr };
}

export async function uninstallLibrary(
  name: string,
  onChunk?: (stream: 'stdout' | 'stderr', text: string) => void
) {
  const res = await runCli(['lib', 'uninstall', name], onChunk);
  if (res.code !== 0) {
    // Fallback: remove matching directory in isolated user libraries folder if arduino-cli couldn't match the name
    const libsDir = path.join(getIsolatedUserDir(), 'libraries');
    if (fs.existsSync(libsDir)) {
      const normalized = name.toLowerCase().replace(/[^a-z0-9]/g, '');
      for (const entry of fs.readdirSync(libsDir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          const entryNorm = entry.name.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (entry.name === name || entryNorm === normalized) {
            fs.rmSync(path.join(libsDir, entry.name), { recursive: true, force: true });
            return { success: true, stdout: `Removed ${entry.name}\n`, stderr: '' };
          }
        }
      }
    }
  }
  return { success: res.code === 0, stdout: res.stdout, stderr: res.stderr };
}

let activeLiveCheckChild: ReturnType<typeof spawn> | null = null;
let liveCheckGeneration = 0;

function cancelLiveCheck(): void {
  liveCheckGeneration++;
  if (activeLiveCheckChild) terminateLiveCheckProcess(activeLiveCheckChild);
  activeLiveCheckChild = null;
}

function terminateLiveCheckProcess(child: ReturnType<typeof spawn>): void {
  if (process.platform === 'win32' && child.pid) {
    const killer = spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], {
      windowsHide: true,
      stdio: 'ignore',
    });
    killer.on('error', (error) => {
      console.error('Failed to terminate the live-check process tree:', error);
      child.kill('SIGTERM');
    });
    killer.on('close', (code) => {
      if (code !== 0 && child.exitCode === null && child.signalCode === null) {
        child.kill('SIGTERM');
      }
    });
    return;
  }

  if (child.pid) {
    try {
      process.kill(-child.pid, 'SIGTERM');
      return;
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
      if (code !== 'ESRCH') {
        console.error('Failed to terminate the live-check process group:', error);
      }
    }
  }
  child.kill('SIGTERM');
}

async function copyProjectTree(
  src: string,
  dst: string,
  generation: number
): Promise<boolean> {
  if (generation !== liveCheckGeneration) return false;
  await fs.promises.mkdir(dst, { recursive: true });

  for (const entry of await fs.promises.readdir(src, { withFileTypes: true })) {
    if (generation !== liveCheckGeneration) return false;
    if (entry.name.startsWith('.') || entry.name === 'build') continue;

    const sourcePath = path.join(src, entry.name);
    const destinationPath = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      if (!(await copyProjectTree(sourcePath, destinationPath, generation))) return false;
    } else if (entry.isFile()) {
      await fs.promises.copyFile(sourcePath, destinationPath);
    }
  }

  return generation === liveCheckGeneration;
}

function removeLiveCheckWorkspace(liveWorkspaceDir: string): void {
  void fs.promises.rm(liveWorkspaceDir, { recursive: true, force: true }).catch((error: unknown) => {
    console.error('Failed to clean live-check temporary files:', error);
  });
}

export async function liveCheckProject(
  projectPath: string,
  projectName: string,
  unsavedFiles: Array<{ relativePath: string; content: string }>,
  fqbn: string,
  warningsAll: boolean
): Promise<{ cancelled?: boolean; diagnostics: CliDiagnostic[]; flash?: MemorySection; ram?: MemorySection }> {
  cancelLiveCheck();
  const generation = liveCheckGeneration;

  const safeName = projectName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'sketch';
  const liveId = `${safeName}-${process.pid}-${generation}`;
  const liveWorkspaceDir = path.join(os.tmpdir(), 'avride-live-src', liveId);
  const liveSketchDir = path.join(liveWorkspaceDir, safeName);
  const safeFqbn = fqbn.replace(/[^a-zA-Z0-9_-]/g, '_');
  const liveBuildDir = path.join(
    os.tmpdir(),
    'avride-live-build',
    `${safeName}-${safeFqbn}-${process.pid}`
  );

  try {
    if (!(await copyProjectTree(projectPath, liveSketchDir, generation))) {
      removeLiveCheckWorkspace(liveWorkspaceDir);
      return { cancelled: true, diagnostics: [] };
    }

    for (const uf of unsavedFiles) {
      if (generation !== liveCheckGeneration) {
        removeLiveCheckWorkspace(liveWorkspaceDir);
        return { cancelled: true, diagnostics: [] };
      }
      if (!uf.relativePath) continue;

      const target = path.resolve(liveSketchDir, uf.relativePath);
      const relativeTarget = path.relative(liveSketchDir, target);
      if (
        relativeTarget === '..' ||
        relativeTarget.startsWith(`..${path.sep}`) ||
        path.isAbsolute(relativeTarget)
      ) {
        throw new Error('Unsaved file path is outside the project');
      }
      await fs.promises.mkdir(path.dirname(target), { recursive: true });
      await fs.promises.writeFile(target, uf.content, 'utf-8');
    }

    if (generation !== liveCheckGeneration) {
      removeLiveCheckWorkspace(liveWorkspaceDir);
      return { cancelled: true, diagnostics: [] };
    }
    await fs.promises.mkdir(liveBuildDir, { recursive: true });
  } catch (error) {
    removeLiveCheckWorkspace(liveWorkspaceDir);
    throw error;
  }

  const args = [
    'compile',
    '--fqbn',
    fqbn,
    '--warnings',
    warningsAll ? 'all' : 'default',
    '--build-path',
    liveBuildDir,
    '--format',
    'json',
    liveSketchDir,
  ];

  return new Promise((resolve, reject) => {
    const bin = resolveArduinoCliPath();
    const child = spawn(bin, args, {
      env: getCliEnv(),
      windowsHide: true,
      detached: process.platform !== 'win32',
    });
    activeLiveCheckChild = child;

    let stdout = '';
    let stderr = '';
    let outputBytes = 0;
    let outputLimitExceeded = false;
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      terminateLiveCheckProcess(child);
    }, 120_000);

    child.stdout.on('data', (chunk: Buffer) => {
      if (outputLimitExceeded) return;
      if (outputBytes + chunk.length > MAX_LIVE_CHECK_OUTPUT_BYTES) {
        outputLimitExceeded = true;
        terminateLiveCheckProcess(child);
        return;
      }
      outputBytes += chunk.length;
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (outputLimitExceeded) return;
      if (outputBytes + chunk.length > MAX_LIVE_CHECK_OUTPUT_BYTES) {
        outputLimitExceeded = true;
        terminateLiveCheckProcess(child);
        return;
      }
      outputBytes += chunk.length;
      stderr += chunk.toString();
    });

    child.on('error', (error) => {
      clearTimeout(timeout);
      if (activeLiveCheckChild === child) activeLiveCheckChild = null;
      removeLiveCheckWorkspace(liveWorkspaceDir);
      reject(new Error(`Failed to launch arduino-cli (${bin}): ${error.message}`));
    });

    child.on('close', (code, signal) => {
      clearTimeout(timeout);
      if (activeLiveCheckChild === child) activeLiveCheckChild = null;
      if (timedOut) {
        removeLiveCheckWorkspace(liveWorkspaceDir);
        reject(new Error('Live check timed out after 120 seconds'));
        return;
      }
      if (outputLimitExceeded) {
        removeLiveCheckWorkspace(liveWorkspaceDir);
        reject(new Error('Live check exceeded the 32 MB compiler output limit'));
        return;
      }
      if (signal === 'SIGTERM' || generation !== liveCheckGeneration) {
        removeLiveCheckWorkspace(liveWorkspaceDir);
        resolve({ cancelled: true, diagnostics: [] });
        return;
      }

      let diagnostics: CliDiagnostic[] = [];
      let flash: MemorySection | undefined;
      let ram: MemorySection | undefined;
      let compilerOut = '';
      let compilerErr = stderr;

      try {
        const parsed = JSON.parse(stdout);
        const builder = parsed.builder_result || parsed;
        compilerOut = parsed.compiler_out || builder.compiler_out || '';
        compilerErr = [parsed.compiler_err || builder.compiler_err || '', stderr]
          .filter(Boolean)
          .join('\n');

        if (Array.isArray(builder.diagnostics)) {
          diagnostics = builder.diagnostics.map(
            (diagnostic: {
              severity?: string;
              message?: string;
              file?: string;
              line?: number;
              column?: number;
            }) => ({
              file: diagnostic.file || '',
              line: diagnostic.line || 1,
              column: diagnostic.column || 1,
              severity:
                diagnostic.severity?.toUpperCase() === 'ERROR'
                  ? 'error'
                  : diagnostic.severity?.toUpperCase() === 'WARNING'
                    ? 'warning'
                    : 'info',
              message: diagnostic.message || '',
              source: 'compiler' as const,
            })
          );
        }

        const sections = builder.executable_sections_size || builder.executable_sections;
        if (Array.isArray(sections)) {
          for (const sec of sections) {
            if (sec.name === 'text' && sec.max_size > 0) {
              flash = {
                name: 'Flash',
                size: sec.size,
                maxSize: sec.max_size,
                percentage: Math.round((sec.size / sec.max_size) * 100),
              };
            } else if (sec.name === 'data' && sec.max_size > 0) {
              ram = {
                name: 'RAM',
                size: sec.size,
                maxSize: sec.max_size,
                percentage: Math.round((sec.size / sec.max_size) * 100),
              };
            }
          }
        }
      } catch {
        compilerOut = stdout;
      }

      const norm = (p: string) =>
        process.platform === 'win32' ? p.replace(/\\/g, '/').toLowerCase() : p;
      const liveDirNorm = norm(path.resolve(liveSketchDir));

      if (diagnostics.length === 0) {
        diagnostics = parseGccDiagnostics(`${compilerErr}\n${compilerOut}`);
      }
      if (code !== 0 && diagnostics.length === 0) {
        const failureMessage = [compilerErr, compilerOut]
          .filter(Boolean)
          .join('\n')
          .split(/\r?\n/)
          .filter(Boolean)
          .at(-1);
        diagnostics.push({
          file: '',
          line: 1,
          column: 1,
          severity: 'error',
          message: failureMessage || `arduino-cli exited with code ${code ?? 'unknown'}`,
          source: 'compiler',
        });
      }

      diagnostics = diagnostics.map((d) => {
        if (!d.file) return d;
        const resolvedFile = path.isAbsolute(d.file)
          ? path.resolve(d.file)
          : path.resolve(liveSketchDir, d.file);
        const fNorm = norm(resolvedFile);
        const relative = path.relative(liveDirNorm, fNorm);
        if (
          relative !== '..' &&
          !relative.startsWith(`..${path.sep}`) &&
          !path.isAbsolute(relative)
        ) {
          return { ...d, file: path.join(projectPath, relative) };
        }
        // Fallback: match by basename if path is inside avride-live-src
        if (d.file.includes('avride-live-src')) {
          return { ...d, file: path.join(projectPath, path.basename(d.file)) };
        }
        return d;
      });

      const projNorm = norm(path.resolve(projectPath));
      diagnostics = diagnostics.filter(
        (d) => d.severity === 'error' || norm(path.resolve(d.file)).startsWith(projNorm)
      );

      if (code === 0 && diagnostics.length === 0) {
        removeLiveCheckWorkspace(liveWorkspaceDir);
        resolve({ diagnostics: [], flash, ram });
      } else {
        removeLiveCheckWorkspace(liveWorkspaceDir);
        resolve({ diagnostics, flash, ram });
      }
    });
  });
}

function parseGccDiagnostics(text: string): CliDiagnostic[] {
  const diagnostics: CliDiagnostic[] = [];
  const seen = new Set<string>();
  const lines = text.split(/\r?\n/);
  // Matches: /path/to/file.ino:12:5: error: 'foo' was not declared in this scope
  // Also handles Windows drive letters: C:\path\file.ino:12:5: warning: ...
  const regex = /^((?:[A-Za-z]:)?[^:\r\n]+):(\d+):(?:(\d+):)?\s*(fatal error|error|warning|note):\s*(.+)$/;

  for (const rawLine of lines) {
    const match = rawLine.match(regex);
    if (!match) continue;
    const [, file, lineStr, colStr, rawSev, message] = match;
    const line = parseInt(lineStr, 10) || 1;
    const column = colStr ? parseInt(colStr, 10) : 1;
    const severity: CliDiagnostic['severity'] =
      rawSev === 'error' || rawSev === 'fatal error'
        ? 'error'
        : rawSev === 'warning'
        ? 'warning'
        : 'info';

    const key = `${file}:${line}:${column}:${severity}:${message}`;
    if (seen.has(key)) continue;
    seen.add(key);

    diagnostics.push({
      file,
      line,
      column,
      severity,
      message: message.trim(),
      source: 'compiler',
    });
  }

  return diagnostics;
}

export function getBuildDirForProject(projectPath: string): string {
  const safeName = path.basename(projectPath).replace(/[^a-zA-Z0-9_-]/g, '_');
  return path.join(os.tmpdir(), 'avride-builds', safeName);
}

export async function compileProject(
  projectPath: string,
  fqbn: string,
  warningsAll: boolean,
  onChunk?: (stream: 'stdout' | 'stderr', text: string) => void
): Promise<CompileOutput> {
  cancelLiveCheck();
  const start = Date.now();
  const buildPath = getBuildDirForProject(projectPath);
  fs.mkdirSync(buildPath, { recursive: true });

  const args = [
    'compile',
    '--fqbn',
    fqbn,
    '--warnings',
    warningsAll ? 'all' : 'default',
    '--build-path',
    buildPath,
    '--format',
    'json',
    projectPath,
  ];

  const res = await runCli(args, (stream, text) => {
    // Only stream stderr live during JSON compile so we don't dump raw JSON into console
    if (stream === 'stderr') {
      onChunk?.(stream, text);
    }
  });

  const durationMs = Date.now() - start;
  let diagnostics: CliDiagnostic[] = [];
  let flash: MemorySection | undefined;
  let ram: MemorySection | undefined;
  let compilerOut = '';
  let compilerErr = res.stderr;

  try {
    const parsed = JSON.parse(res.stdout);
    const builder = parsed.builder_result || parsed;
    compilerOut = parsed.compiler_out || builder.compiler_out || '';
    compilerErr = [parsed.compiler_err || builder.compiler_err || '', res.stderr]
      .filter(Boolean)
      .join('\n');

    if (Array.isArray(builder.diagnostics)) {
      diagnostics = builder.diagnostics.map(
        (d: {
          severity?: string;
          message?: string;
          file?: string;
          line?: number;
          column?: number;
        }) => ({
          file: d.file || '',
          line: d.line || 1,
          column: d.column || 1,
          severity:
            d.severity === 'ERROR'
              ? 'error'
              : d.severity === 'WARNING'
              ? 'warning'
              : 'info',
          message: d.message || '',
          source: 'compiler' as const,
        })
      );
    }

    const sections = builder.executable_sections_size || builder.executable_sections;
    if (Array.isArray(sections)) {
      for (const sec of sections) {
        if (sec.name === 'text' && sec.max_size > 0) {
          flash = {
            name: 'Flash',
            size: sec.size,
            maxSize: sec.max_size,
            percentage: Math.round((sec.size / sec.max_size) * 100),
          };
        } else if (sec.name === 'data' && sec.max_size > 0) {
          ram = {
            name: 'RAM',
            size: sec.size,
            maxSize: sec.max_size,
            percentage: Math.round((sec.size / sec.max_size) * 100),
          };
        }
      }
    }
  } catch {
    compilerOut = res.stdout;
  }

  if (diagnostics.length === 0) {
    diagnostics = parseGccDiagnostics(`${compilerErr}\n${compilerOut}`);
  }

  return {
    success: res.code === 0,
    stdout: compilerOut,
    stderr: compilerErr,
    diagnostics,
    flash,
    ram,
    buildPath,
    durationMs,
  };
}

export async function uploadProject(
  projectPath: string,
  fqbn: string,
  port: string,
  onChunk?: (stream: 'stdout' | 'stderr', text: string) => void
) {
  cancelLiveCheck();
  const start = Date.now();
  const buildPath = getBuildDirForProject(projectPath);
  const args = ['upload', '-p', port, '--fqbn', fqbn, '--input-dir', buildPath, projectPath];
  const res = await runCli(args, onChunk);
  return {
    success: res.code === 0,
    stdout: res.stdout,
    stderr: res.stderr,
    durationMs: Date.now() - start,
  };
}

export function readPreprocessedCpp(projectPath: string): { found: boolean; content?: string; path?: string } {
  const buildPath = getBuildDirForProject(projectPath);
  const sketchDir = path.join(buildPath, 'sketch');
  if (!fs.existsSync(sketchDir)) {
    return { found: false };
  }
  const files = fs.readdirSync(sketchDir);
  const cppFile = files.find((f) => f.endsWith('.ino.cpp'));
  if (!cppFile) {
    return { found: false };
  }
  const fullPath = path.join(sketchDir, cppFile);
  return {
    found: true,
    path: fullPath,
    content: fs.readFileSync(fullPath, 'utf-8'),
  };
}
