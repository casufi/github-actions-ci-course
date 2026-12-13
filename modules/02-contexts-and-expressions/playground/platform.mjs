// Tiny helpers for the 02.3 matrix build. They behave differently per OS on purpose.
import os from 'node:os';
import path from 'node:path';

export function describePlatform() {
  return `${os.platform()}-${os.arch()} node ${process.versions.node}`;
}

export function joinPosix(...parts) {
  // Always "/", even on Windows. path.join would use "\" there.
  return path.posix.join(...parts);
}
