// Small wrappers around the git command line. Arguments go as an array, never through a shell.
import { execFileSync } from 'node:child_process';

export function git(args, opts = {}) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts }).trimEnd();
}

// Every file of a commit as { path: blobId }.
export function listFiles(ref, opts = {}) {
  const out = git(['ls-tree', '-r', '-z', ref], opts);
  const files = {};
  for (const entry of out.split('\0').filter(Boolean)) {
    const [meta, path] = entry.split('\t');
    const [, type, id] = meta.split(' ');
    if (type === 'blob') files[path] = id;
  }
  return files;
}

// A file's text at a commit, or null when it does not exist there.
export function showFile(ref, path, opts = {}) {
  try {
    return git(['show', `${ref}:${path}`], opts);
  } catch {
    return null;
  }
}
