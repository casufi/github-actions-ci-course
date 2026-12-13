// Checks for task 06.3 "Queues and push-race retries".
// Your script is tested against real git repositories on disk, racing each other.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { githubClient } from '../lib/github.mjs';
import { jobs, runScripts, steps } from '../lib/workflows.mjs';
import { assertWorkflowSucceeded, loadWorkflow, pr, runtime } from './helpers.mjs';

const SCRIPT = path.resolve('modules/06-committing-bots/playground/scripts/push-with-retry.mjs');
const FILE = '.github/workflows/m06-race.yml';
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function setup() {
  const root = mkdtempSync(path.join(tmpdir(), 'race-'));
  const remote = path.join(root, 'remote.git');
  git(root, 'init', '--bare', '-b', 'main', remote);
  const clone = (name) => {
    const dir = path.join(root, name);
    git(root, 'clone', '-q', remote, dir);
    git(dir, 'config', 'user.name', name);
    git(dir, 'config', 'user.email', `${name}@example.com`);
    git(dir, 'config', 'commit.gpgsign', 'false');
    return dir;
  };
  const seed = clone('seed');
  writeFileSync(path.join(seed, 'shared.txt'), 'base\n');
  git(seed, 'add', '.');
  git(seed, 'commit', '-qm', 'base');
  git(seed, 'push', '-q', 'origin', 'HEAD:main');
  return { root, remote, a: clone('a'), b: clone('b') };
}

const commit = (dir, file, text) => {
  writeFileSync(path.join(dir, file), text);
  git(dir, 'add', '.');
  git(dir, 'commit', '-qm', `edit ${file}`);
};
const run = (cwd, args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: process.env.HOME ?? cwd } });

test('the script exists, uses execFile/spawn and never forces', () => {
  assert.ok(existsSync(SCRIPT), 'create modules/06-committing-bots/playground/scripts/push-with-retry.mjs');
  const src = readFileSync(SCRIPT, 'utf8');
  assert.doesNotMatch(src, /\bexec(Sync)?\(/, 'run git with execFileSync/spawnSync and an argument array, not exec() with a command string');
  assert.doesNotMatch(src, /--force|['"]-f['"]|force-with-lease/, 'never force-push from a bot');
});

test('no race: pushes on the first try', () => {
  const { a, remote } = setup();
  commit(a, 'a.txt', 'a\n');
  const r = run(a, ['--branch', 'main']);
  assert.equal(r.status, 0, `exit ${r.status}: ${r.stderr}`);
  assert.equal(git(remote, 'log', '-1', '--format=%s', 'main'), 'edit a.txt');
});

test('lost the race: rebases on the new remote commit and retries', () => {
  const { a, b, remote } = setup();
  commit(b, 'b.txt', 'b\n');
  git(b, 'push', '-q', 'origin', 'HEAD:main');
  commit(a, 'a.txt', 'a\n');
  const r = run(a, ['--branch', 'main', '--attempts', '3']);
  assert.equal(r.status, 0, `exit ${r.status}: ${r.stdout}${r.stderr}`);
  const log = git(remote, 'log', '--format=%s|%P', 'main').split('\n');
  assert.deepEqual(log.map((l) => l.split('|')[0]), ['edit a.txt', 'edit b.txt', 'base'], 'both commits on the remote, yours on top');
  assert.ok(log.every((l) => l.split('|')[1].split(' ').filter(Boolean).length <= 1), 'linear history: rebase, do not merge');
});

test('a real conflict: gives up with exit 1 and leaves the repo clean', () => {
  const { a, b, remote } = setup();
  commit(b, 'shared.txt', 'from b\n');
  git(b, 'push', '-q', 'origin', 'HEAD:main');
  commit(a, 'shared.txt', 'from a\n');
  const r = run(a, ['--branch', 'main']);
  assert.equal(r.status, 1, `expected exit 1 on a conflict, got ${r.status}`);
  assert.equal(git(remote, 'log', '-1', '--format=%s', 'main'), 'edit shared.txt');
  assert.ok(!existsSync(path.join(a, '.git', 'rebase-merge')) && !existsSync(path.join(a, '.git', 'rebase-apply')), 'abort the rebase before exiting');
});

test('respects --attempts and then gives up', () => {
  const { a, remote, root } = setup();
  const counter = path.join(root, 'attempts');
  writeFileSync(counter, '');
  const hook = path.join(remote, 'hooks', 'pre-receive');
  writeFileSync(hook, `#!/bin/sh\necho x >> "${counter}"\nexit 1\n`);
  chmodSync(hook, 0o755);
  commit(a, 'a.txt', 'a\n');
  const r = run(a, ['--branch', 'main', '--attempts', '4']);
  assert.equal(r.status, 1, `expected exit 1, got ${r.status}`);
  assert.equal(readFileSync(counter, 'utf8').trim().split('\n').length, 4, 'exactly 4 push attempts');
});

test('usage errors exit 2', () => {
  const { a } = setup();
  assert.equal(run(a, []).status, 2, 'no --branch: exit 2');
  assert.equal(run(a, ['--branch', 'main', '--attempts', 'zero']).status, 2, 'bad --attempts: exit 2');
});

test('m06-race.yml races three jobs into one branch', () => {
  const all = jobs(loadWorkflow(FILE));
  const racer = all.find((j) => j.strategy?.matrix);
  assert.ok(racer, 'add a matrix job with three cells that push in parallel');
  assert.ok(racer.needs, 'the racers need a setup job that prepares the branch');
  assert.match(runScripts(racer), /push-with-retry\.mjs/, 'push with your script');
  assert.equal(racer.strategy['fail-fast'], false, 'fail-fast: false, so one lost race does not cancel the others');
  assert.ok(steps(racer).some((s) => String(s.uses ?? '').startsWith('actions/checkout@')), 'check out the race branch');
});

test('all three racers landed their commit', runtime, async () => {
  await assertWorkflowSucceeded(FILE, 'Check the Actions tab.');
  const branch = `bot/race-${process.env.PR_NUMBER}`;
  const dir = await githubClient().request(`/{repo}/contents/modules/06-committing-bots/playground/race?ref=${encodeURIComponent(branch)}`);
  assert.ok(Array.isArray(dir) && dir.length >= 3, `expected 3 files in playground/race/ on ${branch}`);
  assert.ok((await pr.get()).number);
});
