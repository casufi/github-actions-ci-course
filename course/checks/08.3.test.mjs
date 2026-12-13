// Checks for task 08.3 "The Unreleased bot". The behaviour is proven after the merge:
// see 08.3.post.mjs, which the progress bot runs.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { jobs, runScripts, steps, triggers } from '../lib/workflows.mjs';
import { PG, REL_PG, SAMPLE } from './08.common.mjs';
import { ensureInstalled, includes, loadWorkflow } from './helpers.mjs';

const CLI = path.join(PG, 'scripts/update-changelog.mjs');
const FILE = '.github/workflows/m08-changelog.yml';
const GOOD = '## Summary\n\nx\n\n## Changelog\n\n- Added: Dark mode\n- fixed: Crash\n';

function run(env, file) {
  const dir = mkdtempSync(path.join(tmpdir(), 'bot-'));
  const changelog = file ?? path.join(dir, 'CHANGELOG.md');
  if (!file) writeFileSync(changelog, SAMPLE);
  const output = path.join(dir, 'output');
  writeFileSync(output, '');
  const r = spawnSync(process.execPath, [CLI], { encoding: 'utf8', env: { PATH: process.env.PATH, CHANGELOG_PATH: changelog, GITHUB_OUTPUT: output, ...env } });
  return { ...r, changelog, text: readFileSync(changelog, 'utf8'), output: readFileSync(output, 'utf8') };
}

test('update-changelog.mjs adds the PR entries to Unreleased', () => {
  assert.ok(existsSync(CLI), `create ${REL_PG}/scripts/update-changelog.mjs`);
  ensureInstalled(PG);
  const r = run({ PR_BODY: GOOD, PR_NUMBER: '12' });
  assert.equal(r.status, 0, `exit ${r.status}: ${r.stderr}`);
  assert.ok(r.text.includes('### Added\n\n- Dark mode (#12)'), 'Dark mode (#12) under Added');
  assert.ok(r.text.includes('### Fixed\n\n- Crash (#12)'), 'Crash (#12) under Fixed');
  assert.match(r.output, /^changed=true$/m, 'step output changed=true');
});

test('it is idempotent, and does nothing for "- none"', () => {
  const first = run({ PR_BODY: GOOD, PR_NUMBER: '12' });
  const again = run({ PR_BODY: GOOD, PR_NUMBER: '12' }, first.changelog);
  assert.equal(again.status, 0);
  assert.equal(again.text, first.text, 'a re-run must not duplicate entries');
  assert.match(again.output, /^changed=false$/m, 'changed=false on a re-run');
  const none = run({ PR_BODY: '## Summary\n\nx\n\n## Changelog\n\n- none\n', PR_NUMBER: '13' });
  assert.equal(none.status, 0);
  assert.equal(none.text, SAMPLE, 'no change for "- none"');
  assert.match(none.output, /^changed=false$/m);
});

test('invalid descriptions and bad usage', () => {
  const bad = run({ PR_BODY: '## Summary\n\nx\n', PR_NUMBER: '14' });
  assert.equal(bad.status, 1, 'exit 1 for an invalid description');
  assert.equal(bad.text, SAMPLE, 'leave the file alone');
  assert.equal(run({ PR_BODY: GOOD }).status, 2, 'exit 2 without PR_NUMBER');
  assert.equal(run({ PR_BODY: GOOD, PR_NUMBER: 'abc' }).status, 2, 'exit 2 for a non-numeric PR_NUMBER');
});

test('it reuses your 05.3 parser and your 08.2 library', () => {
  const src = readFileSync(CLI, 'utf8');
  assert.match(src, /pr-description\.mjs/, 'import validateDescription from module 05');
  assert.match(src, /changelog\.mjs/, 'import addEntries from src/changelog.mjs');
});

test('m08-changelog.yml runs after each merge, queued, as the App', () => {
  const doc = loadWorkflow(FILE);
  const on = triggers(doc).pull_request;
  assert.ok(on && includes(on.types, 'closed') && includes(on.branches, 'results'), '`pull_request` `closed` for `results`');
  const job = jobs(doc).find((j) => steps(j).some((s) => /update-changelog\.mjs/.test(String(s.run ?? ''))));
  assert.ok(job, 'a job that runs update-changelog.mjs');
  assert.match(String(job.if ?? ''), /pull_request\.merged/, 'only for merged PRs');
  const c = job.concurrency ?? doc.concurrency;
  assert.ok(c?.group && !/github\.(event\.pull_request\.number|head_ref)/.test(String(c.group)), 'one fixed concurrency group');
  assert.equal(c['cancel-in-progress'], false, '`cancel-in-progress: false`');
  const all = steps(job);
  const app = all.find((s) => String(s.uses ?? '').startsWith('actions/create-github-app-token@'));
  assert.ok(app?.id, 'an App token step with an `id`');
  const checkout = all.find((s) => String(s.uses ?? '').startsWith('actions/checkout@'));
  assert.match(String(checkout?.with?.ref ?? ''), /results/, 'check out `results`');
  assert.match(String(checkout?.with?.token ?? ''), new RegExp(`steps\\.${app.id}\\.outputs\\.token`), 'checkout with the App token');
  const update = all.find((s) => /update-changelog\.mjs/.test(String(s.run ?? '')));
  assert.ok(update.id, 'give the update step an `id`');
  assert.match(JSON.stringify(update.env ?? {}), /pull_request\.body/, 'pass the body through env');
  const commit = all.find((s) => /git commit/.test(String(s.run ?? '')));
  assert.match(String(commit?.if ?? ''), new RegExp(`steps\\.${update.id}\\.outputs\\.changed`), "commit only `if: steps.<id>.outputs.changed == 'true'`");
  const scripts = runScripts(job);
  assert.match(scripts, /\[skip ci\]/i, '[skip ci]: the commit only changes the changelog');
  assert.match(scripts, /push-with-retry\.mjs/, 'push with your 06.3 script');
  assert.notEqual(job.permissions?.contents, 'write', 'GITHUB_TOKEN needs no write scope');
});
