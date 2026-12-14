// Checks for task 08.1 "PR template and description check".
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { jobs, steps, triggers } from '../lib/workflows.mjs';
import { REL_PG } from './08.common.mjs';
import { assertWorkflowSucceeded, includes, loadWorkflow, pr, runtime } from './helpers.mjs';

const TEMPLATE = '.github/pull_request_template.md';
const FILE = '.github/workflows/m08-description.yml';
const PREVIEW = path.resolve(REL_PG, 'scripts/changelog-preview.mjs');
const VALIDATOR = path.resolve('modules/05-reading-pr-data/playground/src/pr-description.mjs');
const MARKER = '<!-- changelog-preview -->';

const validate = async (body) => (await import(pathToFileURL(VALIDATOR).href)).validateDescription(body);
const preview = (env) => {
  const out = path.join(mkdtempSync(path.join(tmpdir(), 'preview-')), 'comment.md');
  const r = spawnSync(process.execPath, [PREVIEW, out], { encoding: 'utf8', env: { PATH: process.env.PATH, ...env } });
  return { ...r, body: existsSync(out) ? readFileSync(out, 'utf8') : '' };
};

test('the PR template guides the author, and an untouched template does not pass', async () => {
  assert.ok(existsSync(TEMPLATE), `create ${TEMPLATE}`);
  const t = readFileSync(TEMPLATE, 'utf8');
  assert.match(t, /^## Summary\s*$/m, 'a `## Summary` heading');
  assert.match(t, /^## Changelog\s*$/m, 'a `## Changelog` heading');
  assert.match(t, /<!--[\s\S]*Added[\s\S]*Security[\s\S]*-->/, 'explain the allowed change types in an HTML comment');
  assert.match(t, /<!--[\s\S]*none[\s\S]*-->/i, 'explain `- none` in an HTML comment');
  assert.equal((await validate(t)).ok, false, 'an unfilled template must fail the check, or people will merge it unfilled');
  const filled = t.replace(/^## Summary\s*$/m, '## Summary\n\nFills the template.').replace(/^## Changelog\s*$/m, '## Changelog\n\n- Added: a template');
  assert.deepEqual((await validate(filled)).errors, [], 'a filled-in template passes');
});

test('changelog-preview.mjs writes a preview comment, or the errors', () => {
  assert.ok(existsSync(PREVIEW), `create ${REL_PG}/scripts/changelog-preview.mjs`);
  const ok = preview({ PR_NUMBER: '42', PR_BODY: '## Summary\n\nx\n\n## Changelog\n\n- fixed: Crash on start\n- Added: Dark mode\n' });
  assert.equal(ok.status, 0, `exit 0 for a valid description: ${ok.stderr}`);
  assert.ok(ok.body.startsWith(MARKER), `the comment starts with the marker ${MARKER}`);
  for (const s of ['Added', 'Dark mode', 'Fixed', 'Crash on start', '#42']) assert.ok(ok.body.includes(s), `preview mentions "${s}"`);
  const none = preview({ PR_NUMBER: '42', PR_BODY: '## Summary\n\nx\n\n## Changelog\n\n- none\n' });
  assert.equal(none.status, 0);
  assert.match(none.body, /no (user-visible )?change|nothing/i, 'say that this PR adds no changelog entry');
  const bad = preview({ PR_NUMBER: '42', PR_BODY: '## Summary\n\nx\n\n## Changelog\n\n- Improved: speed\n' });
  assert.equal(bad.status, 1, 'exit 1 for an invalid description');
  assert.ok(bad.body.startsWith(MARKER) && bad.body.includes('Improved'), 'the comment lists the errors');
  assert.equal(preview({ PR_BODY: 'x' }).status, 2, 'exit 2 without PR_NUMBER');
});

test('m08-description.yml keeps one sticky comment and fails on a bad description', () => {
  const doc = loadWorkflow(FILE);
  const on = triggers(doc).pull_request;
  assert.ok(on && includes(on.branches, 'results'), '`pull_request` for `results`');
  for (const t of ['opened', 'edited', 'synchronize', 'reopened']) assert.ok(includes(on.types, t), `types include ${t}`);
  const job = jobs(doc).find((j) => steps(j).some((s) => /changelog-preview\.mjs/.test(String(s.run ?? ''))));
  assert.ok(job, 'a job that runs changelog-preview.mjs');
  assert.equal(job.permissions?.['pull-requests'], 'write', 'the job needs `pull-requests: write` to comment');
  const all = steps(job);
  const run = all.find((s) => /changelog-preview\.mjs/.test(String(s.run ?? '')));
  assert.match(JSON.stringify(run.env ?? {}), /pull_request\.body/, 'pass the body through env');
  assert.ok(run.id && run['continue-on-error'] === true, 'give the preview step an `id` and `continue-on-error: true`, so the comment is posted even when it fails');
  const comment = all.find((s) => /gh (pr|issue) comment|gh api|createComment|updateComment/.test(String(s.run ?? '') + String(s.with?.script ?? '')));
  assert.ok(comment, 'a step that creates or updates the comment');
  assert.match(String(comment.run ?? '') + String(comment.with?.script ?? ''), /--edit-last|updateComment|PATCH|<!-- changelog-preview -->/, 'update the existing comment instead of adding a new one each time');
  const fail = all.find((s) => new RegExp(`steps\\.${run.id}\\.outcome`).test(String(s.if ?? '')));
  assert.ok(fail, `a last step that fails the job when \`steps.${run.id}.outcome == 'failure'\``);
  assert.ok(!existsSync('.github/workflows/m05-description.yml'), 'm08-description.yml replaces m05-description.yml: delete the old one');
  assert.ok(!existsSync('.github/workflows/m03-token.yml'), 'delete m03-token.yml, so its `--edit-last` cannot overwrite the changelog preview');
});

test('the check ran green, and the preview comment is on this PR', runtime, async () => {
  await assertWorkflowSucceeded(FILE, 'Check the Actions tab.');
  const comments = (await pr.comments()).filter((c) => c.body?.startsWith(MARKER));
  assert.equal(comments.length, 1, `exactly one comment starting with ${MARKER}`);
  assert.equal(comments[0].user.type, 'Bot', 'posted by the workflow');
});
