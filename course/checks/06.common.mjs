// Shared checks for the 06.1 and 06.2 "autofix" bot.
import assert from 'node:assert/strict';
import { jobs, runScripts, steps, triggers } from '../lib/workflows.mjs';
import { includes, loadWorkflow } from './helpers.mjs';

export const FILE = '.github/workflows/m06-autofix.yml';
export const PG = 'modules/06-committing-bots/playground';
export const GENERATED = `${PG}/generated/contributors.md`;

export function autofixJob() {
  const doc = loadWorkflow(FILE);
  const on = triggers(doc).pull_request;
  assert.ok(on && includes(on.branches, 'results'), 'trigger on `pull_request` for `results`');
  for (const p of [`${PG}/data/**`, `${PG}/generate.mjs`]) assert.ok(includes(on.paths, p), `\`paths\` should include '${p}'`);
  const job = jobs(doc).find((j) => j.id === 'regenerate');
  assert.ok(job, 'add a job with the id `regenerate`');
  assert.equal(job.permissions?.contents, 'write', 'the job needs `contents: write` to push');
  assert.match(String(job.if ?? ''), /head\.repo\.full_name\s*==\s*github\.repository/, 'skip PRs from forks: `if: github.event.pull_request.head.repo.full_name == github.repository`');
  const checkout = steps(job).find((s) => String(s.uses ?? '').startsWith('actions/checkout@'));
  assert.ok(checkout, 'check out the code');
  assert.match(String(checkout.with?.ref ?? ''), /github\.head_ref|pull_request\.head\.ref/, 'check out the PR branch (`ref: ${{ github.head_ref }}`), not the merge commit');
  const scripts = runScripts(job);
  assert.match(scripts, /generate\.mjs/, 'run generate.mjs');
  assert.match(scripts, /git (diff --quiet|diff --exit-code|status --porcelain)/, 'commit only when something changed (git diff --quiet / git status --porcelain)');
  assert.match(scripts, /git config[^\n]*user\.name/, 'set git user.name');
  assert.match(scripts, /git config[^\n]*user\.email/, 'set git user.email');
  assert.match(scripts, /git push/, 'push the commit');
  return { doc, job, checkout, scripts };
}

export function assertRunsOk(runs) {
  assert.ok(runs.length, `no run of ${FILE} on this PR. Did the PR change a file in ${PG}/data/?`);
  const bad = runs.filter((r) => !['success', 'skipped'].includes(r.conclusion));
  assert.deepEqual(bad.map((r) => `${r.conclusion}: ${r.html_url}`), [], 'a run of the bot failed');
  assert.ok(runs.some((r) => r.conclusion === 'success'), 'no successful bot run yet');
}
