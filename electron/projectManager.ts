import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

export interface ProjectFileItem {
  name: string;
  path: string;
  relativePath: string;
  extension: string;
  isMainIno: boolean;
}

export interface ProjectData {
  name: string;
  rootPath: string;
  files: ProjectFileItem[];
  fqbn?: string;
}

const ALLOWED_EXTENSIONS = new Set([
  '.ino',
  '.cpp',
  '.c',
  '.cc',
  '.h',
  '.hpp',
  '.yaml',
  '.yml',
  '.md',
  '.txt',
]);

export function getDefaultWorkspaceDir(): string {
  return path.join(os.homedir(), 'Documents', 'AvrIDE');
}

export function scanProject(rootPath: string): ProjectData {
  const name = path.basename(rootPath);
  const files: ProjectFileItem[] = [];

  function walk(dir: string) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'build') continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else {
        const ext = path.extname(entry.name).toLowerCase();
        if (ALLOWED_EXTENSIONS.has(ext)) {
          files.push({
            name: entry.name,
            path: fullPath,
            relativePath: path.relative(rootPath, fullPath),
            extension: ext,
            isMainIno: ext === '.ino' && path.basename(entry.name, '.ino') === name,
          });
        }
      }
    }
  }

  if (fs.existsSync(rootPath)) {
    walk(rootPath);
  }

  files.sort((a, b) => {
    if (a.isMainIno !== b.isMainIno) return a.isMainIno ? -1 : 1;
    return a.relativePath.localeCompare(b.relativePath);
  });

  // Read fqbn from sketch.yaml if present
  let fqbn: string | undefined;
  const yamlPath = path.join(rootPath, 'sketch.yaml');
  if (fs.existsSync(yamlPath)) {
    const content = fs.readFileSync(yamlPath, 'utf-8');
    const match = content.match(/default_fqbn:\s*([^\s#]+)/);
    if (match) fqbn = match[1];
  }

  return { name, rootPath, files, fqbn };
}

export function ensureStarterProject(): ProjectData {
  const baseDir = getDefaultWorkspaceDir();
  const starterDir = path.join(baseDir, 'Sketch1');
  const mainIno = path.join(starterDir, 'Sketch1.ino');

  if (!fs.existsSync(mainIno)) {
    fs.mkdirSync(starterDir, { recursive: true });
    const inoContent = `void setup() {
  // put your setup code here, to run once:

}

void loop() {
  // put your main code here, to run repeatedly:

}
`;
    fs.writeFileSync(mainIno, inoContent, 'utf-8');
    fs.writeFileSync(
      path.join(starterDir, 'sketch.yaml'),
      `default_fqbn: arduino:avr:uno\n`,
      'utf-8'
    );
  }

  return scanProject(starterDir);
}

export function createNewProject(
  parentDir: string,
  name: string,
  template: 'clean-ino' | 'modular-cpp',
  fqbn = 'arduino:avr:uno'
): ProjectData {
  const safeName = name.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  if (!safeName) throw new Error('Invalid project name');

  const projectDir = path.join(parentDir, safeName);
  if (fs.existsSync(projectDir)) {
    throw new Error(`Project "${safeName}" already exists`);
  }
  fs.mkdirSync(projectDir);

  if (template === 'clean-ino') {
    const content = `void setup() {
  // put your setup code here, to run once:

}

void loop() {
  // put your main code here, to run repeatedly:

}
`;
    fs.writeFileSync(path.join(projectDir, `${safeName}.ino`), content, 'utf-8');
  } else {
    // Modular .ino + C++ header/source pair
    const inoContent = `#include <Arduino.h>
#include "AppTimer.hpp"

constexpr uint8_t LED_PIN = LED_BUILTIN;
constexpr uint32_t INTERVAL_MS = 500;

AppTimer blinkTimer(INTERVAL_MS);
bool ledOn = false;

void setup() {
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(115200);
}

void loop() {
  if (blinkTimer.ready(millis())) {
    ledOn = !ledOn;
    digitalWrite(LED_PIN, ledOn ? HIGH : LOW);
  }
}
`;
    const hppContent = `#pragma once
#include <stdint.h>

class AppTimer {
public:
  explicit AppTimer(uint32_t intervalMs);
  bool ready(uint32_t nowMs);

private:
  uint32_t intervalMs_;
  uint32_t lastTriggerMs_;
};
`;
    const cppContent = `#include "AppTimer.hpp"

AppTimer::AppTimer(uint32_t intervalMs)
  : intervalMs_(intervalMs), lastTriggerMs_(0) {}

bool AppTimer::ready(uint32_t nowMs) {
  if (nowMs - lastTriggerMs_ >= intervalMs_) {
    lastTriggerMs_ = nowMs;
    return true;
  }
  return false;
}
`;
    fs.writeFileSync(path.join(projectDir, `${safeName}.ino`), inoContent, 'utf-8');
    fs.writeFileSync(path.join(projectDir, 'AppTimer.hpp'), hppContent, 'utf-8');
    fs.writeFileSync(path.join(projectDir, 'AppTimer.cpp'), cppContent, 'utf-8');
  }

  fs.writeFileSync(path.join(projectDir, 'sketch.yaml'), `default_fqbn: ${fqbn}\n`, 'utf-8');
  return scanProject(projectDir);
}

export function createCppModule(projectDir: string, moduleName: string): string[] {
  const safeName = moduleName.trim().replace(/[^a-zA-Z0-9_]/g, '');
  if (!safeName) throw new Error('Invalid module name');

  const hppPath = path.join(projectDir, `${safeName}.hpp`);
  const cppPath = path.join(projectDir, `${safeName}.cpp`);

  if (!fs.existsSync(hppPath)) {
    fs.writeFileSync(
      hppPath,
      `#pragma once\n#include <stdint.h>\n\nclass ${safeName} {\npublic:\n  void begin();\n  void update(uint32_t nowMs);\n};\n`,
      'utf-8'
    );
  }
  if (!fs.existsSync(cppPath)) {
    fs.writeFileSync(
      cppPath,
      `#include "${safeName}.hpp"\n#include <Arduino.h>\n\nvoid ${safeName}::begin() {\n}\n\nvoid ${safeName}::update(uint32_t nowMs) {\n  (void)nowMs;\n}\n`,
      'utf-8'
    );
  }

  return [hppPath, cppPath];
}

export function saveProjectFqbn(projectDir: string, fqbn: string) {
  const yamlPath = path.join(projectDir, 'sketch.yaml');
  if (fs.existsSync(yamlPath)) {
    let content = fs.readFileSync(yamlPath, 'utf-8');
    if (/default_fqbn:/.test(content)) {
      content = content.replace(/default_fqbn:\s*[^\s#]+/, `default_fqbn: ${fqbn}`);
    } else {
      content = `default_fqbn: ${fqbn}\n` + content;
    }
    fs.writeFileSync(yamlPath, content, 'utf-8');
  } else {
    fs.writeFileSync(yamlPath, `default_fqbn: ${fqbn}\n`, 'utf-8');
  }
}
