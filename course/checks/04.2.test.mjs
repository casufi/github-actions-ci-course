// Checks for task 04.2 "A CI script: exit codes and annotations".
// We run YOUR script against small fixture projects and check what it prints and returns.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { jobs, steps } from '../lib/workflows.mjs';
import { assertWorkflowSucceeded, loadWorkflow, runtime } from './helpers.mjs';

const SCRIPT = path.resolve('modules/04-node-in-ci/playground/scripts/check-todos.mjs');
const FILE = '.github/workflows/m04-todos.yml';

function fixture(files) {
  const dir = mkdtempSync(path.join(tmpdir(), 'todos-'));
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), body);
  }
  return dir;
}

function run(dir, args = ['src']) {
  const out = path.join(dir, '.out');
  writeFileSync(`${out}.output`, '');
  writeFileSync(`${out}.summary`, '');
  const res = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: dir,
    encoding: 'utf8',
    env: { PATH: process.env.PATH, GITHUB_OUTPUT: `${out}.output`, GITHUB_STEP_SUMMARY: `${out}.summary` },
  });
  return { ...res, output: readFileSync(`${out}.output`, 'utf8'), summary: readFileSync(`${out}.summary`, 'utf8') };
}

test('the script exists and uses only Node.js built-ins', () => {
  assert.ok(existsSync(SCRIPT), 'create modules/04-node-in-ci/playground/scripts/check-todos.mjs');
  const src = readFileSync(SCRIPT, 'utf8');
  for (const m of src.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
    assert.match(m[1], /^(node:|\.)/, `import "${m[1]}": use node: built-ins only (write "node:fs", not "fs")`);
  }
});

test('clean project: exit 0, count=0', () => {
  const r = run(fixture({ 'src/a.mjs': 'export const a = 1;\n// TODO(#7): fine, has an issue\n' }));
  assert.equal(r.status, 0, `expected exit code 0, got ${r.status}. stderr: ${r.stderr}`);
  assert.match(r.output, /^count=0$/m, 'write count=0 to $GITHUB_OUTPUT');
});

test('TODO without an issue: a warning annotation with file and line, exit 0', () => {
  const r = run(fixture({ 'src/deep/b.ts': 'const x = 1;\n\n  // TODO: tidy up\n' }));
  assert.equal(r.status, 0, 'warnings alone must not fail the build');
  assert.match(r.stdout, /^::warning file=src\/deep\/b\.ts,line=3::/m, 'print `::warning file=src/deep/b.ts,line=3::<message>`');
  assert.match(r.output, /^count=1$/m, 'count=1');
});

test('FIXME: an error annotation and exit code 1', () => {
  const r = run(fixture({ 'src/c.js': '// FIXME broken\n// TODO later\n', 'src/ok.mjs': 'export {};\n' }));
  assert.equal(r.status, 1, `expected exit code 1, got ${r.status}`);
  assert.match(r.stdout, /^::error file=src\/c\.js,line=1::/m, 'print `::error file=src/c.js,line=1::<message>`');
  assert.match(r.stdout, /^::warning file=src\/c\.js,line=2::/m, 'TODO on line 2 is still a warning');
  assert.match(r.output, /^count=2$/m, 'count=2');
});

test('only .js, .mjs and .ts files are scanned, node_modules is skipped', () => {
  const r = run(fixture({ 'src/notes.md': 'FIXME in docs is fine\n', 'src/node_modules/x/i.js': '// FIXME vendor\n', 'src/a.mjs': '\n' }));
  assert.equal(r.status, 0, 'markdown and node_modules must be ignored');
});

test('a summary table is written', () => {
  const r = run(fixture({ 'src/a.mjs': '// TODO: x\n' }));
  assert.match(r.summary, /\|.*\|/, 'write a Markdown table to $GITHUB_STEP_SUMMARY');
});

test('missing directory: exit code 2 and a message on stderr', () => {
  const r = run(fixture({ 'other/a.mjs': '\n' }), ['src']);
  assert.equal(r.status, 2, `expected exit code 2 for a missing directory, got ${r.status}`);
  assert.ok(r.stderr.trim().length > 0, 'explain the problem on stderr');
});

test('m04-todos.yml runs the script and passes its count to the next step', () => {
  const job = jobs(loadWorkflow(FILE))[0];
  assert.ok(job, `create ${FILE} with one job`);
  const all = steps(job);
  const scan = all.find((s) => /check-todos\.mjs/.test(String(s.run ?? '')));
  assert.ok(scan?.id, 'the step that runs check-todos.mjs needs an `id`');
  const later = all.slice(all.indexOf(scan) + 1);
  assert.ok(
    later.some((s) => JSON.stringify(s.env ?? {}).includes(`steps.${scan.id}.outputs.count`)),
    `a later step reads steps.${scan.id}.outputs.count through env`,
  );
});

test('the workflow ran and passed on this PR', runtime, async () => {
  await assertWorkflowSucceeded(FILE, 'Check the Actions tab.');
});
