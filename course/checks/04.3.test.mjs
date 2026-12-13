// Checks for task 04.3 "node:test with a coverage gate".
// 1) your tests must pass and cover src/bump.mjs well;
// 2) your tests must FAIL against broken copies of src/bump.mjs ("mutants").
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { jobs, runScripts, steps } from '../lib/workflows.mjs';
import { assertWorkflowSucceeded, loadWorkflow, runtime } from './helpers.mjs';

const PG = path.resolve('modules/04-node-in-ci/playground');
const FILE = '.github/workflows/m04-test.yml';

const MUTANTS = [
  ['major bump keeps the minor', '`${v.major + 1}.0.0`', '`${v.major + 1}.${v.minor}.0`'],
  ['minor bump keeps the patch', '`${v.major}.${v.minor + 1}.0`', '`${v.major}.${v.minor + 1}.${v.patch}`'],
  ['patch of a prerelease bumps the number', 'v.pre ? `${v.major}.${v.minor}.${v.patch}` :', 'v.pre ? `${v.major}.${v.minor}.${v.patch + 1}` :'],
  ['unknown bump type is accepted', 'throw new RangeError(`Unknown bump type: ${type}`);', 'return version;'],
  ['invalid versions are accepted', 'if (!m) throw new TypeError(`Invalid version: ${version}`);', 'if (!m) return { major: 0, minor: 0, patch: 0, pre: null };'],
  ['prerelease sorts after its release', 'if (x.pre === null) return 1;', 'if (x.pre === null) return -1;'],
  ['patch is ignored by compare', "['major', 'minor', 'patch']", "['major', 'minor']"],
];

function testFiles(dir) {
  const t = path.join(dir, 'test');
  return existsSync(t) ? readdirSync(t).filter((f) => f.endsWith('.test.mjs')).map((f) => path.join('test', f)) : [];
}

function runTests(dir, extra = []) {
  return spawnSync(process.execPath, ['--test', ...extra, ...testFiles(dir)], { cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH } });
}

function copyPlayground() {
  const dir = mkdtempSync(path.join(tmpdir(), 'm04-'));
  cpSync(PG, dir, { recursive: true });
  if (!existsSync(path.join(dir, 'node_modules'))) {
    spawnSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: dir, encoding: 'utf8', shell: process.platform === 'win32' });
  }
  return dir;
}

test('tests exist in playground/test/ and use node:test', () => {
  const files = testFiles(PG);
  assert.ok(files.length > 0, 'add test files named *.test.mjs in modules/04-node-in-ci/playground/test/');
  const src = files.map((f) => readFileSync(path.join(PG, f), 'utf8')).join('\n');
  assert.match(src, /from ['"]node:test['"]/, 'import from "node:test"');
  assert.match(src, /from ['"]node:assert(\/strict)?['"]/, 'import assertions from "node:assert/strict"');
  assert.doesNotMatch(src, /from ['"](jest|mocha|vitest|chai)['"]/, 'no external test libraries');
});

test('tests pass with at least 90% line and 80% branch coverage of src/bump.mjs', () => {
  const dir = copyPlayground();
  const r = runTests(dir, [
    '--experimental-test-coverage',
    '--test-coverage-include=src/bump.mjs',
    '--test-coverage-lines=90',
    '--test-coverage-branches=80',
  ]);
  assert.equal(r.status, 0, `tests failed or coverage is too low:\n${r.stdout.slice(-3000)}\n${r.stderr.slice(-1000)}`);
});

for (const [name, from, to] of MUTANTS) {
  test(`your tests catch the bug: ${name}`, () => {
    const dir = copyPlayground();
    const file = path.join(dir, 'src/bump.mjs');
    const src = readFileSync(file, 'utf8');
    assert.ok(src.includes(from), 'src/bump.mjs was changed; restore it (it is not yours to edit)');
    writeFileSync(file, src.replace(from, to));
    const r = runTests(dir);
    assert.notEqual(r.status, 0, `with this bug injected, all your tests still pass. Add a test that would catch it.`);
  });
}

test('m04-test.yml enforces coverage and keeps a JUnit report', () => {
  const job = jobs(loadWorkflow(FILE)).find((j) => j.id === 'test');
  assert.ok(job, `add a job with the id \`test\` in ${FILE}`);
  const scripts = runScripts(job);
  assert.match(scripts, /--experimental-test-coverage/, 'collect coverage');
  const lines = /--test-coverage-lines[= ](\d+)/.exec(scripts);
  assert.ok(lines && Number(lines[1]) >= 90, 'fail below 90% line coverage (--test-coverage-lines=90)');
  assert.match(scripts, /--test-reporter[= ]junit/, 'add a junit reporter');
  assert.match(scripts, /--test-reporter[= ]spec/, 'keep a spec reporter for readable logs');
  const upload = steps(job).find((s) => String(s.uses ?? '').startsWith('actions/upload-artifact@'));
  assert.ok(upload, 'upload the JUnit file with actions/upload-artifact@v7');
  assert.match(String(upload.if ?? ''), /always\(\)|!\s*cancelled\(\)|failure\(\)/, 'upload the report even when tests fail (`if: ${{ !cancelled() }}`)');
});

test('the workflow ran and passed on this PR', runtime, async () => {
  await assertWorkflowSucceeded(FILE, 'Check the Actions tab.');
});
