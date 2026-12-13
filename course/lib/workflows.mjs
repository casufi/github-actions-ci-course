// Helpers for reading workflow files as data, so checks can assert on their structure.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';

export const WORKFLOWS_DIR = '.github/workflows';

// Course-owned workflows start with "course-". Everything else is yours.
export function isCourseWorkflow(file) {
  return path.basename(file).startsWith('course-');
}

export function listWorkflowFiles(root = process.cwd()) {
  const dir = path.join(root, WORKFLOWS_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /\.ya?ml$/.test(f))
    .map((f) => path.join(WORKFLOWS_DIR, f));
}

export function readWorkflow(file, root = process.cwd()) {
  const full = path.join(root, file);
  if (!existsSync(full)) return null;
  const doc = parse(readFileSync(full, 'utf8'));
  return doc && typeof doc === 'object' ? doc : null;
}

// `on` can be a string, a list or a map. Return a map of event name -> config object.
export function triggers(doc) {
  const on = doc?.on;
  if (typeof on === 'string') return { [on]: {} };
  if (Array.isArray(on)) return Object.fromEntries(on.map((e) => [e, {}]));
  if (on && typeof on === 'object') {
    return Object.fromEntries(Object.entries(on).map(([k, v]) => [k, v ?? {}]));
  }
  return {};
}

export function jobs(doc) {
  return Object.entries(doc?.jobs ?? {}).map(([id, job]) => ({ id, ...(job ?? {}) }));
}

export function steps(job) {
  return Array.isArray(job?.steps) ? job.steps : [];
}

export function asList(value) {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

// Text of every `run:` script in a job, joined. Handy for "does it call X" checks.
export function runScripts(job) {
  return steps(job)
    .map((s) => s.run)
    .filter((r) => typeof r === 'string')
    .join('\n');
}
