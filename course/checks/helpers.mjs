// Shared helpers for task checks. Each check file is a normal node:test suite.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { githubClient } from '../lib/github.mjs';
import { readWorkflow } from '../lib/workflows.mjs';

export function loadWorkflow(file) {
  let doc;
  try {
    doc = readWorkflow(file);
  } catch (err) {
    assert.fail(`${file} is not valid YAML: ${err.message}`);
  }
  assert.ok(doc, `${file} not found. Create it in this PR.`);
  return doc;
}

export const includes = (list, value) => (Array.isArray(list) ? list : [list]).includes(value);

// Does a workflow `paths:` filter (a list of glob patterns) match this file?
// Supports `**`, `*`, `?` and `!` negation, enough for the course's checks.
export function pathsCover(patterns, file) {
  const toRegex = (glob) => {
    let re = '';
    for (let i = 0; i < glob.length; i++) {
      const c = glob[i];
      if (c === '*' && glob[i + 1] === '*') {
        if (glob[i + 2] === '/') {
          re += '(?:.*/)?';
          i += 2;
        } else {
          re += '.*';
          i += 1;
        }
      } else if (c === '*') re += '[^/]*';
      else if (c === '?') re += '[^/]';
      else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
    return new RegExp(`^${re}$`);
  };
  let matched = false;
  for (const p of Array.isArray(patterns) ? patterns : []) {
    const s = String(p);
    if (s.startsWith('!')) {
      if (toRegex(s.slice(1)).test(file)) matched = false;
    } else if (toRegex(s).test(file)) matched = true;
  }
  return matched;
}

// Runtime checks need the GitHub API, so they only run inside course-check.
export const runtime = { skip: !process.env.GITHUB_TOKEN || !process.env.HEAD_SHA ? 'no GITHUB_TOKEN/HEAD_SHA (local run)' : false };

export async function assertWorkflowSucceeded(workflowPath, hint) {
  // No point waiting for runs of a workflow that is not in this PR.
  assert.ok(existsSync(workflowPath), `${workflowPath} not found, so it cannot have run.`);
  const run = await githubClient().waitForWorkflowRun(workflowPath, process.env.HEAD_SHA);
  assert.ok(run, `No finished run of ${workflowPath} for this commit. ${hint}`);
  assert.equal(run.conclusion, 'success', `${workflowPath} finished with "${run.conclusion}": ${run.html_url}`);
}

export const pr = {
  get: () => githubClient().request(`/{repo}/pulls/${process.env.PR_NUMBER}`),
  comments: () => githubClient().paginate(`/{repo}/issues/${process.env.PR_NUMBER}/comments`),
};

// All `permissions` blocks of a workflow (top level and per job) as [where, value] pairs.
export function permissionBlocks(doc, jobsList) {
  return [['top level', doc.permissions], ...jobsList.map((j) => [`job "${j.id}"`, j.permissions])].filter(
    ([, v]) => v !== undefined,
  );
}

export const writeScopes = (perm) =>
  perm === 'write-all' ? ['write-all'] : Object.entries(perm ?? {}).filter(([, v]) => v === 'write').map(([k]) => k);

// All runs of a workflow for this PR's branch, once none of them is still running.
export async function prWorkflowRuns(workflowPath, { timeoutMs = 8 * 60_000, intervalMs = 15_000 } = {}) {
  assert.ok(existsSync(workflowPath), `${workflowPath} not found, so it cannot have run.`);
  const gh = githubClient();
  const { head } = await pr.get();
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const data = await gh.request(`/{repo}/actions/runs?branch=${encodeURIComponent(head.ref)}&event=pull_request&per_page=100`);
    const runs = data.workflow_runs.filter((r) => r.path === workflowPath || r.path?.startsWith(`${workflowPath}@`));
    if (runs.length && runs.every((r) => r.status === 'completed')) return runs;
    if (Date.now() > deadline) return runs;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}

// Commits of this PR with their author login and changed files.
export async function prCommits() {
  const gh = githubClient();
  const list = await gh.paginate(`/{repo}/pulls/${process.env.PR_NUMBER}/commits`);
  return Promise.all(
    list.map(async (c) => {
      const full = await gh.request(`/{repo}/commits/${c.sha}`);
      return { sha: c.sha, login: c.author?.login ?? null, name: c.commit.author.name, message: c.commit.message, files: full.files.map((f) => f.filename) };
    }),
  );
}

// Install a playground's dependencies once (npm ci), so checks can import its code.
export function ensureInstalled(dir) {
  if (existsSync(path.join(dir, 'node_modules'))) return;
  const r = spawnSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: dir, encoding: 'utf8' });
  assert.equal(r.status, 0, `npm ci failed in ${dir}:\n${r.stderr}`);
}
