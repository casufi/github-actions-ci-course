// Checks for task 07.3 "Lockfile, Dependabot and CODEOWNERS".
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { githubClient } from '../lib/github.mjs';
import { LOCKFILE, RULES, readLockfile, remoteUses } from '../lib/hygiene.mjs';
import { isCourseWorkflow, jobs, listWorkflowFiles, readWorkflow, steps, triggers } from '../lib/workflows.mjs';
import { loadYaml } from './07.common.mjs';
import { assertWorkflowSucceeded, includes, loadWorkflow, runtime } from './helpers.mjs';

const VERIFY = '.github/workflows/m07-lock.yml';
const locked = RULES.find((r) => r.id === 'workflow-locked');

test('your workflows are onboarded to the lockfile, the course workflows are not', () => {
  assert.ok(existsSync(LOCKFILE), `generate ${LOCKFILE} with \`gh actions-lock .github/workflows/m*.yml\``);
  const lock = readLockfile();
  assert.ok(lock.workflows && lock.dependencies, 'the lockfile has `workflows` and `dependencies`: generate it, never write it by hand');
  const mine = listWorkflowFiles().filter((f) => !isCourseWorkflow(f));
  for (const f of ['.github/workflows/m07-composite.yml', '.github/workflows/m07-node-test.yml', VERIFY]) {
    assert.ok(mine.includes(f), `${f} not found`);
  }
  const problems = mine.flatMap((file) => locked.check(readWorkflow(file), { file, root: process.cwd() }).map((m) => `${file}: ${m}`));
  assert.deepEqual(problems, [], 'every workflow of yours that uses actions is onboarded, with all its uses');
  for (const [ref, dep] of Object.entries(lock.dependencies)) {
    assert.match(String(dep?.commit ?? ''), /[0-9a-f]{40}/, `${ref}: no commit SHA`);
    assert.ok(dep.repo_id, `${ref}: no repo_id`);
  }
  const course = Object.keys(lock.workflows).filter((f) => isCourseWorkflow(f));
  assert.deepEqual(course, [], 'do not onboard course-*.yml: they belong to the course (and a course update would break your lockfile)');
});

test('m07-lock.yml verifies the lockfile on every PR', () => {
  const doc = loadWorkflow(VERIFY);
  const on = triggers(doc).pull_request;
  assert.ok(on && includes(on.branches, 'results') && !on.paths, '`pull_request` for `results`, with no `paths` filter: every PR is verified');
  const all = jobs(doc).flatMap((j) => steps(j));
  const checkout = all.find((s) => String(s.uses ?? '').startsWith('actions/checkout@'));
  assert.equal(checkout?.with?.['persist-credentials'], false, 'checkout with `persist-credentials: false`: this job never pushes');
  const verify = all.find((s) => String(s.uses ?? '').startsWith('github/gh-actions-lock@verify/v'));
  assert.ok(verify, 'use github/gh-actions-lock@verify/v<version> (a `verify/` tag, not a plain release tag)');
  const args = String(verify.with?.args ?? '');
  assert.match(args, /--verify(\s|$)/, 'run `--verify` (the online check), not only `--verify-local`');
  assert.match(args, /\.github\/workflows\/|steps\.[\w-]+\.outputs\./, 'pass your workflow files in `args`; a full-directory verify would fail on the course workflows');
});

test('Dependabot keeps your actions up to date', () => {
  const cfg = loadYaml('.github/dependabot.yml', '.github/dependabot.yml');
  assert.equal(cfg.version, 2, '`version: 2`');
  const u = (cfg.updates ?? []).find((x) => x['package-ecosystem'] === 'github-actions');
  assert.ok(u, 'an update entry for `package-ecosystem: github-actions`');
  assert.ok(u.directory === '/' || includes(u.directories, '/'), '`directory: /`');
  assert.ok(u.schedule?.interval, 'a `schedule.interval`');
  assert.match(String(u['commit-message']?.prefix ?? ''), /^\[deps\]/, 'commit-message prefix `[deps]`, so course-check knows what the PR is');
  assert.ok((u['exclude-paths'] ?? []).some((p) => String(p).includes('course-')), 'exclude the course workflows (`exclude-paths`)');
  assert.ok(u.groups && Object.keys(u.groups).length, 'group the updates into one PR (`groups`)');
  assert.ok(Number(u.cooldown?.['default-days']) >= 3, 'a `cooldown` of at least 3 days (`default-days`)');
  assert.ok(!(cfg.updates ?? []).some((x) => x['package-ecosystem'] === 'npm' && [x.directory, ...(x.directories ?? [])].includes('/')), 'no npm updates for the root package.json: it belongs to the course');
});

test('CODEOWNERS owns the CI configuration', () => {
  const file = '.github/CODEOWNERS';
  assert.ok(existsSync(file), `create ${file}`);
  const lines = readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  assert.ok(lines.some((l) => /^\/?\.github\/(\*\*)?\s+@\S+/.test(l)), 'a rule like `/.github/ @your-login`');
});

test('GitHub accepts your CODEOWNERS', runtime, async () => {
  const { errors } = await githubClient().request(`/{repo}/codeowners/errors?ref=${process.env.HEAD_SHA}`);
  assert.deepEqual(errors.map((e) => `line ${e.line}: ${e.message}`), [], 'fix the CODEOWNERS errors');
});

test('the lockfile verification ran green', runtime, () => assertWorkflowSucceeded(VERIFY, 'Check the Actions tab.'));
