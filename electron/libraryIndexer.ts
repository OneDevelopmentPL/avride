import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { getIsolatedUserDir } from './arduinoCli';

export interface IndexedMethod {
  name: string;
  signature: string;
  kind: 'method' | 'field';
  returnType?: string;
}

export interface IndexedSymbol {
  name: string;
  signature: string;
  source: string;
}

export interface LibrarySymbolIndex {
  headers: string[];
  classes: Record<string, IndexedMethod[]>;
  globals: Record<string, string>;
  functions: IndexedSymbol[];
  constants: IndexedSymbol[];
  libraryCount: number;
}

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

function collectLibraryRoots(fqbn?: string): Array<{ libName: string; dir: string }> {
  const roots: Array<{ libName: string; dir: string }> = [];

  // 1. User-installed libraries in AvrIDE's isolated directory
  const userLibsDir = path.join(getIsolatedUserDir(), 'libraries');
  if (fs.existsSync(userLibsDir)) {
    for (const entry of fs.readdirSync(userLibsDir, { withFileTypes: true })) {
      if (entry.isDirectory() && !entry.name.startsWith('.')) {
        roots.push({ libName: entry.name, dir: path.join(userLibsDir, entry.name) });
      }
    }
  }

  // 2. Built-in core libraries from Arduino15/packages
  const packagesDir = path.join(getArduinoDataDir(), 'packages');
  if (fs.existsSync(packagesDir)) {
    const fqbnParts = (fqbn || '').split(':');
    const targetVendor = fqbnParts[0];
    const targetArch = fqbnParts[1];

    for (const vendor of fs.readdirSync(packagesDir, { withFileTypes: true })) {
      if (!vendor.isDirectory()) continue;
      if (targetVendor && vendor.name !== targetVendor) continue;

      const hwDir = path.join(packagesDir, vendor.name, 'hardware');
      if (!fs.existsSync(hwDir)) continue;

      for (const arch of fs.readdirSync(hwDir, { withFileTypes: true })) {
        if (!arch.isDirectory()) continue;
        if (targetArch && arch.name !== targetArch) continue;

        const archDir = path.join(hwDir, arch.name);
        const versions = fs
          .readdirSync(archDir, { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .map((d) => d.name)
          .sort();
        const latestVer = versions[versions.length - 1];
        if (!latestVer) continue;

        const libsDir = path.join(archDir, latestVer, 'libraries');
        if (!fs.existsSync(libsDir)) continue;

        for (const lib of fs.readdirSync(libsDir, { withFileTypes: true })) {
          if (lib.isDirectory() && !lib.name.startsWith('.')) {
            roots.push({ libName: lib.name, dir: path.join(libsDir, lib.name) });
          }
        }
      }
    }
  }

  return roots;
}

function findHeaderFiles(libDir: string): string[] {
  const results: string[] = [];
  const srcDir = path.join(libDir, 'src');
  const searchDirs = fs.existsSync(srcDir) ? [srcDir] : [libDir];

  for (const dir of searchDirs) {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.isFile() && /\.(h|hpp)$/i.test(entry.name)) {
        results.push(path.join(dir, entry.name));
      }
    }
  }
  return results;
}

function stripComments(code: string): string {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
}

function parseHeaderFile(
  content: string,
  libName: string,
  classes: Record<string, IndexedMethod[]>,
  globals: Record<string, string>,
  functions: IndexedSymbol[],
  constants: IndexedSymbol[],
  seenFn: Set<string>,
  seenConst: Set<string>
) {
  const clean = stripComments(content);

  // Extract #define CONSTANTS (all-caps identifiers)
  const defineRegex = /^\s*#\s*define\s+([A-Z][A-Z0-9_]{2,})\b/gm;
  let m: RegExpExecArray | null;
  while ((m = defineRegex.exec(clean)) !== null) {
    const name = m[1];
    if (name.endsWith('_H') || name.endsWith('_HPP') || seenConst.has(name)) continue;
    seenConst.add(name);
    constants.push({ name, signature: `#define ${name}`, source: libName });
  }

  // Extract global extern instances (e.g. "extern IRrecv IrReceiver;", "extern TwoWire Wire;")
  const externRegex = /^\s*extern\s+([A-Za-z_][A-Za-z0-9_]*)\s+([A-Za-z_][A-Za-z0-9_]*)\s*;/gm;
  while ((m = externRegex.exec(clean)) !== null) {
    const typeName = m[1];
    const varName = m[2];
    if (!globals[varName]) {
      globals[varName] = typeName;
    }
  }

  // Extract classes and their public methods
  const classRegex = /\b(?:class|struct)\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?::([^{]*))?\{/g;
  while ((m = classRegex.exec(clean)) !== null) {
    const className = m[1];
    const baseClause = m[2] || '';
    const startIdx = m.index + m[0].length;
    let depth = 1;
    let i = startIdx;
    while (i < clean.length && depth > 0) {
      if (clean[i] === '{') depth++;
      else if (clean[i] === '}') depth--;
      i++;
    }
    const body = clean.slice(startIdx, i - 1);
    if (!classes[className]) classes[className] = [];
    const methodSeen = new Set(classes[className].map((x) => x.name));

    // Include common Arduino base class methods (Print / Stream)
    if (/\b(Print|Stream|Client)\b/.test(baseClause)) {
      const printMethods: IndexedMethod[] = [
        { name: 'print', signature: 'size_t print(val)', kind: 'method', returnType: 'size_t' },
        { name: 'println', signature: 'size_t println(val)', kind: 'method', returnType: 'size_t' },
        { name: 'write', signature: 'size_t write(uint8_t val)', kind: 'method', returnType: 'size_t' },
      ];
      for (const pm of printMethods) {
        if (!methodSeen.has(pm.name)) {
          methodSeen.add(pm.name);
          classes[className].push(pm);
        }
      }
    }
    if (/\b(Stream|Client)\b/.test(baseClause)) {
      const streamMethods: IndexedMethod[] = [
        { name: 'available', signature: 'int available()', kind: 'method', returnType: 'int' },
        { name: 'read', signature: 'int read()', kind: 'method', returnType: 'int' },
        { name: 'peek', signature: 'int peek()', kind: 'method', returnType: 'int' },
        { name: 'flush', signature: 'void flush()', kind: 'method', returnType: 'void' },
      ];
      for (const sm of streamMethods) {
        if (!methodSeen.has(sm.name)) {
          methodSeen.add(sm.name);
          classes[className].push(sm);
        }
      }
    }

    // Only parse public section (default public for struct, or after public: for class)
    const isStruct = m[0].startsWith('struct');
    let isPublic = isStruct;
    const lines = body.split(/\r?\n/);
    let buffer = '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      if (/^public\s*:/.test(line)) {
        isPublic = true;
        buffer = '';
        continue;
      }
      if (/^(private|protected)\s*:/.test(line)) {
        isPublic = false;
        buffer = '';
        continue;
      }
      if (!isPublic) continue;

      buffer = buffer ? `${buffer} ${line}` : line;
      if (!buffer.includes(';') && !buffer.includes('{')) {
        continue; // multi-line signature continues on next line
      }
      const stmt = buffer;
      buffer = '';

      const methodMatch = stmt.match(
        /^(?:virtual\s+|inline\s+|static\s+)?([A-Za-z_~][A-Za-z0-9_:*&<>\s]*?)\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)\s*(?:const\s*)?(?:override\s*)?(?:=\s*0\s*)?(?:__attribute__\s*\(\([^)]*\)\)\s*)?(?:;|{)/
      );
      if (methodMatch) {
        const retType = methodMatch[1].trim();
        const methodName = methodMatch[2];
        const params = methodMatch[3].replace(/\s+/g, ' ').trim();
        if (
          methodName === className ||
          methodName.startsWith('_') ||
          retType === 'return' ||
          methodSeen.has(methodName)
        ) {
          continue;
        }
        methodSeen.add(methodName);
        classes[className].push({
          name: methodName,
          signature: `${retType} ${methodName}(${params})`,
          kind: 'method',
          returnType: retType.replace(/[*&\s]+$/, ''),
        });
        continue;
      }

      // Also extract public member fields (e.g. "IRData decodedIRData;" or "uint16_t command;")
      const fieldMatch = stmt.match(
        /^(?:volatile\s+|const\s+|static\s+)?([A-Za-z_][A-Za-z0-9_:*&<>\s]*?)\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:\[[^\]]*\])?\s*(?:=\s*[^;]+)?;/
      );
      if (fieldMatch) {
        const fieldType = fieldMatch[1].trim();
        const fieldName = fieldMatch[2];
        if (
          !fieldName.startsWith('_') &&
          !fieldType.includes('typedef') &&
          !fieldType.includes('return') &&
          !methodSeen.has(fieldName)
        ) {
          methodSeen.add(fieldName);
          classes[className].push({
            name: fieldName,
            signature: `${fieldType} ${fieldName}`,
            kind: 'field',
            returnType: fieldType.replace(/[*&\s]+$/, ''),
          });
        }
      }
    }
  }

  // Extract top-level functions (simple heuristic outside class bodies)
  const fnRegex =
    /^(?:extern\s+"C"\s+)?(?:inline\s+|static\s+)?([A-Za-z_][A-Za-z0-9_:*&<>\s]{1,30})\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)\s*;/gm;
  while ((m = fnRegex.exec(clean)) !== null) {
    const retType = m[1].trim();
    const fnName = m[2];
    const params = m[3].trim();
    if (
      fnName.startsWith('_') ||
      retType.includes('typedef') ||
      seenFn.has(fnName)
    ) {
      continue;
    }
    seenFn.add(fnName);
    functions.push({
      name: fnName,
      signature: `${retType} ${fnName}(${params})`,
      source: libName,
    });
  }
}

export function indexInstalledLibraries(fqbn?: string): LibrarySymbolIndex {
  const roots = collectLibraryRoots(fqbn);
  const headersSet = new Set<string>();
  const classes: Record<string, IndexedMethod[]> = {};
  const globals: Record<string, string> = {};
  const functions: IndexedSymbol[] = [];
  const constants: IndexedSymbol[] = [];
  const seenFn = new Set<string>();
  const seenConst = new Set<string>();

  for (const { libName, dir } of roots) {
    const headerFiles = findHeaderFiles(dir);
    for (const hPath of headerFiles) {
      headersSet.add(path.basename(hPath));
      try {
        const content = fs.readFileSync(hPath, 'utf-8');
        parseHeaderFile(content, libName, classes, globals, functions, constants, seenFn, seenConst);
      } catch {
        // skip unreadable header
      }
    }
  }

  return {
    headers: Array.from(headersSet).sort(),
    classes,
    globals,
    functions,
    constants,
    libraryCount: roots.length,
  };
}
