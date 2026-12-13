// Checks for task 05.2 "Query pull requests with gh and REST".
// Your script talks to a fake GitHub API on localhost, so we can check its requests.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { jobs, runScripts, steps } from '../lib/workflows.mjs';
import { assertWorkflowSucceeded, loadWorkflow, runtime } from './helpers.mjs';

const SCRIPT = path.resolve('modules/05-reading-pr-data/playground/scripts/pr-files.mjs');
const FILE = '.github/workflows/m05-files.yml';

const FILES = [
  ...Array.from({ length: 120 }, (_, i) => `modules/02-contexts-and-expressions/playground/f${i}.mjs`),
  'modules/01-workflow-basics/playground/NOTES.md',
  '.github/workflows/m05-files.yml',
  ...Array.from({ length: 29 }, (_, i) => `docs/page${i}.md`),
];

async function fakeApi(handler) {
  const requests = [];
  const server = createServer((req, res) => {
    requests.push({ url: req.url, headers: req.headers });
    handler(req, res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, requests, close: () => server.close() };
}

function paged(req, res) {
  const u = new URL(req.url, 'http://x');
  if (u.pathname !== '/repos/octo/course/pulls/7/files') {
    res.writeHead(404, { 'content-type': 'application/json' });
    return res.end('{"message":"Not Found"}');
  }
  const perPage = Number(u.searchParams.get('per_page') ?? 30);
  const page = Number(u.searchParams.get('page') ?? 1);
  const slice = FILES.slice((page - 1) * perPage, page * perPage);
  const last = Math.ceil(FILES.length / perPage);
  const headers = { 'content-type': 'application/json' };
  if (page < last) headers.link = `<http://127.0.0.1/repos/octo/course/pulls/7/files?per_page=${perPage}&page=${page + 1}>; rel="next"`;
  res.writeHead(200, headers);
  res.end(JSON.stringify(slice.map((filename) => ({ filename, status: 'modified' }))));
}

function run(api, env = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'files-'));
  const out = path.join(dir, 'out');
  writeFileSync(out, '');
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [SCRIPT], {
      env: { PATH: process.env.PATH, GITHUB_API_URL: api, GITHUB_REPOSITORY: 'octo/course', GITHUB_TOKEN: 'test-token', PR_NUMBER: '7', GITHUB_OUTPUT: out, ...env },
    });
    let stderr = '';
    child.stderr.on('data', (d) => (stderr += d));
    child.stdout.resume();
    const timer = setTimeout(() => child.kill(), 20_000);
    child.on('close', (status) => {
      clearTimeout(timer);
      resolve({ status, stderr, output: readFileSync(out, 'utf8') });
    });
  });
}
const out = (r, key) => new RegExp(`^${key}=(.*)$`, 'm').exec(r.output)?.[1];

test('the script exists and uses only built-ins (fetch is global)', () => {
  assert.ok(existsSync(SCRIPT), 'create modules/05-reading-pr-data/playground/scripts/pr-files.mjs');
  for (const m of readFileSync(SCRIPT, 'utf8').matchAll(/from\s+['"]([^'"]+)['"]/g)) {
    assert.match(m[1], /^(node:|\.)/, `import "${m[1]}": built-ins only`);
  }
});

test('follows pagination and summarises the changed files', async () => {
  const api = await fakeApi(paged);
  try {
    const r = await run(api.url);
    assert.equal(r.status, 0, `exit code ${r.status}: ${r.stderr}`);
    assert.equal(out(r, 'count'), String(FILES.length), `count=${FILES.length}: did you fetch every page?`);
    assert.deepEqual(JSON.parse(out(r, 'changed_modules') ?? 'null'), ['01-workflow-basics', '02-contexts-and-expressions'], 'changed_modules: sorted, unique folder names under modules/');
    assert.equal(out(r, 'workflows_changed'), 'true', 'workflows_changed=true when a file under .github/workflows/ changed');
    assert.ok(api.requests.length >= 2, 'more than one page should be requested');
  } finally {
    api.close();
  }
});

test('sends the headers GitHub recommends', async () => {
  const api = await fakeApi(paged);
  try {
    await run(api.url);
    const h = api.requests[0]?.headers ?? {};
    assert.equal(h.authorization, 'Bearer test-token', 'Authorization: Bearer <GITHUB_TOKEN>');
    assert.match(String(h.accept), /application\/vnd\.github\+json/, 'Accept: application/vnd.github+json');
    assert.ok(h['x-github-api-version'], 'pin X-GitHub-Api-Version');
  } finally {
    api.close();
  }
});

test('an API error fails the script (exit 1) with the status on stderr', async () => {
  const api = await fakeApi(paged);
  try {
    const r = await run(api.url, { PR_NUMBER: '999' });
    assert.equal(r.status, 1, `expected exit code 1, got ${r.status}`);
    assert.match(r.stderr, /404/, 'mention the HTTP status on stderr');
  } finally {
    api.close();
  }
});

test('missing configuration is a usage error (exit 2)', async () => {
  const r = await run('http://127.0.0.1:9', { PR_NUMBER: '' });
  assert.equal(r.status, 2, `expected exit code 2 without PR_NUMBER, got ${r.status}`);
});

test('m05-files.yml uses both gh and your script, with read-only scopes', () => {
  const doc = loadWorkflow(FILE);
  const all = jobs(doc);
  const scripts = all.map(runScripts).join('\n');
  assert.match(scripts, /\bgh (pr view|api)\b/, 'add a step that uses `gh pr view --json ...` or `gh api`');
  assert.match(scripts, /pr-files\.mjs/, 'run your script');
  const envs = JSON.stringify(all.flatMap((j) => [j.env, ...steps(j).map((s) => s.env)]));
  assert.match(envs, /GH_TOKEN/, 'gh needs GH_TOKEN');
  const perms = all.map((j) => j.permissions ?? doc.permissions);
  assert.ok(perms.some((p) => p?.['pull-requests'] === 'read'), 'listing PR files needs `pull-requests: read`');
});

test('the workflow ran and passed on this PR', runtime, async () => {
  await assertWorkflowSucceeded(FILE, 'Check the Actions tab.');
});
