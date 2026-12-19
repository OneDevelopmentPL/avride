const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createNewProject } = require('../dist-electron/projectManager.js');
const {
  resolveExistingProjectFile,
  resolveNewProjectFile,
} = require('../dist-electron/projectAccess.js');

test('creating a project with an existing name does not overwrite its files', (t) => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'avride-project-'));
  t.after(() => fs.rmSync(parent, { recursive: true, force: true }));

  const project = createNewProject(parent, 'Example', 'clean-ino');
  const sketchPath = path.join(project.rootPath, 'Example.ino');
  fs.writeFileSync(sketchPath, 'keep this sketch');

  assert.throws(() => createNewProject(parent, 'Example', 'clean-ino'), /already exists/);
  assert.equal(fs.readFileSync(sketchPath, 'utf8'), 'keep this sketch');
});

test('project file helpers reject paths outside the project root', (t) => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'avride-paths-'));
  t.after(() => fs.rmSync(parent, { recursive: true, force: true }));
  const root = path.join(parent, 'project');
  const outsideFile = path.join(parent, 'outside.txt');
  fs.mkdirSync(root);
  fs.writeFileSync(path.join(root, 'inside.txt'), 'inside');
  fs.writeFileSync(outsideFile, 'outside');

  assert.equal(
    resolveExistingProjectFile(root, path.join(root, 'inside.txt')),
    fs.realpathSync(path.join(root, 'inside.txt'))
  );
  assert.throws(() => resolveExistingProjectFile(root, outsideFile), /outside the active project/);
  assert.throws(() => resolveNewProjectFile(root, '../outside.txt'), /outside the active project/);
});

test('new project paths cannot escape through a symlink', (t) => {
  if (process.platform === 'win32') {
    t.skip('Creating directory symlinks may require elevated Windows permissions');
    return;
  }
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'avride-symlink-'));
  t.after(() => fs.rmSync(parent, { recursive: true, force: true }));
  const root = path.join(parent, 'project');
  const outside = path.join(parent, 'outside');
  fs.mkdirSync(root);
  fs.mkdirSync(outside);
  fs.symlinkSync(outside, path.join(root, 'linked'), 'dir');

  assert.throws(
    () => resolveNewProjectFile(root, path.join('linked', 'new.txt')),
    /outside the active project/
  );
});
