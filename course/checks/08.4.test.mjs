// Checks for task 08.4 "Release". The release itself is proven after the merge, when you
// run the workflow: see 08.4.post.mjs.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { jobs, runScripts, steps, triggers } from '../lib/workflows.mjs';
import { PG, REL_PG, SAMPLE } from './08.common.mjs';
import { ensureInstalled, loadWorkflow } from './helpers.mjs';

const CLI = path.join(PG, 'scripts/release.mjs');
const FILE = '.github/workflows/m08-release.yml';
const WITH_ENTRIES = SAMPLE.replace('## [Unreleased]\n', '## [Unreleased]\n\n### Added\n\n- Dark mode (#12)\n');

function run(args, text = WITH_ENTRIES) {
  const dir = mkdtempSync(path.join(tmpdir(), 'release-'));
  const changelog = path.join(dir, 'CHANGELOG.md');
  writeFileSync(changelog, text);
  const r = spawnSync(process.execPath, [CLI, ...args.map((a) => a.replace('$DIR', dir))], { encoding: 'utf8', env: { PATH: process.env.PATH, CHANGELOG_PATH: changelog } });
  const notes = path.join(dir, 'notes.md');
  return { ...r, text: readFileSync(changelog, 'utf8'), notes: existsSync(notes) ? readFileSync(notes, 'utf8') : null };
}

test('release.mjs releases Unreleased as a version and writes the notes', () => {
  assert.ok(existsSync(CLI), `create ${REL_PG}/scripts/release.mjs`);
  ensureInstalled(PG);
  const r = run(['--version', '1.3.0', '--date', '2026-12-13', '--notes', '$DIR/notes.md']);
  assert.equal(r.status, 0, `exit ${r.status}: ${r.stderr}`);
  assert.ok(r.text.includes('## [1.3.0] - 2026-12-13\n\n### Added\n\n- Dark mode (#12)'), 'the new version section');
  assert.equal(r.notes?.trim(), '### Added\n\n- Dark mode (#12)', 'the notes file holds the released section');
});

test('the date defaults to today in UTC', () => {
  const r = run(['--version', '1.3.0']);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.text.includes(`## [1.3.0] - ${new Date().toISOString().slice(0, 10)}`));
});

test('errors leave the changelog alone', () => {
  for (const args of [['--version', 'v1.3.0'], ['--version', '1.0.0'], ['--version', '1.3.0', '--date', '2026-02-30']]) {
    const r = run(args);
    assert.equal(r.status, 1, `${args.join(' ')}: expected exit 1, got ${r.status}`);
    assert.equal(r.text, WITH_ENTRIES, `${args.join(' ')}: file unchanged`);
  }
  const empty = run(['--version', '1.3.0'], SAMPLE);
  assert.equal(empty.status, 1, 'nothing to release: exit 1');
  assert.equal(run([]).status, 2, 'no --version: exit 2');
});

test('m08-release.yml: a manual, serialised release as the App', () => {
  const doc = loadWorkflow(FILE);
  const on = triggers(doc).workflow_dispatch;
  assert.ok(on, 'trigger on `workflow_dispatch`');
  assert.equal(on.inputs?.version?.type, 'string', 'input `version` (`type: string`)');
  assert.equal(on.inputs?.version?.required, true, '`version` is required');
  const job = jobs(doc).find((j) => j.id === 'release');
  assert.ok(job, 'a job with the id `release`');
  const c = job.concurrency ?? doc.concurrency;
  assert.ok(c?.group, 'a concurrency group: one release at a time');
  assert.equal(c['cancel-in-progress'], false, 'never cancel a release halfway');
  const all = steps(job);
  const app = all.find((s) => String(s.uses ?? '').startsWith('actions/create-github-app-token@'));
  assert.ok(app?.id, 'an App token step with an `id`');
  const checkout = all.find((s) => String(s.uses ?? '').startsWith('actions/checkout@'));
  assert.match(String(checkout?.with?.ref ?? ''), /results/, 'release from `results`');
  assert.match(String(checkout?.with?.token ?? ''), new RegExp(`steps\\.${app.id}\\.outputs\\.token`), 'checkout with the App token');
  const scripts = runScripts(job);
  assert.match(scripts, /release\.mjs/, 'run release.mjs');
  assert.match(scripts, /--notes/, 'write the release notes to a file');
  assert.match(scripts, /push-with-retry\.mjs/, 'push the release commit with your 06.3 script');
  assert.match(scripts, /git tag/, 'create the tag');
  assert.match(scripts, /gh release create[^\n]*--notes-file/, '`gh release create ... --notes-file`');
  assert.match(scripts, /--verify-tag/, '`--verify-tag`: fail if the tag was not pushed');
  assert.match(JSON.stringify(all.map((s) => s.env ?? {})), /inputs\.version/, 'pass the version through env');
  assert.match(JSON.stringify(all.map((s) => s.env ?? {})), new RegExp(`steps\\.${app.id}\\.outputs\\.token`), 'gh uses the App token (GH_TOKEN)');
  assert.notEqual(job.permissions?.contents, 'write', 'GITHUB_TOKEN needs no write scope; the App does the writing');
});
