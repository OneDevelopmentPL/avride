import * as fs from 'fs';
import * as path from 'path';

function isWithinRoot(rootPath: string, candidatePath: string): boolean {
  const relativePath = path.relative(rootPath, candidatePath);
  return (
    relativePath === '' ||
    (relativePath !== '..' &&
      !relativePath.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relativePath))
  );
}

export function resolveExistingProjectFile(rootPath: string, filePath: string): string {
  const realRoot = fs.realpathSync(rootPath);
  const realFile = fs.realpathSync(filePath);
  if (!isWithinRoot(realRoot, realFile)) {
    throw new Error('File is outside the active project');
  }
  return realFile;
}

export function resolveNewProjectFile(rootPath: string, relativePath: string): string {
  if (path.isAbsolute(relativePath)) {
    throw new Error('File path must be relative to the project');
  }

  const realRoot = fs.realpathSync(rootPath);
  const targetPath = path.resolve(realRoot, relativePath);
  if (!isWithinRoot(realRoot, targetPath) || targetPath === realRoot) {
    throw new Error('File path is outside the active project');
  }

  let existingAncestor = path.dirname(targetPath);
  while (!fs.existsSync(existingAncestor)) {
    const parent = path.dirname(existingAncestor);
    if (parent === existingAncestor) {
      throw new Error('Unable to resolve project file path');
    }
    existingAncestor = parent;
  }

  const realAncestor = fs.realpathSync(existingAncestor);
  if (!isWithinRoot(realRoot, realAncestor)) {
    throw new Error('File path is outside the active project');
  }

  if (fs.existsSync(targetPath)) {
    return resolveExistingProjectFile(realRoot, targetPath);
  }
  return targetPath;
}
