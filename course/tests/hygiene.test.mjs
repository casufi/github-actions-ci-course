import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { activeRules, checkHygiene, moduleReached } from '../lib/hygiene.mjs';
import { TASK_ACTIONS } from '../lib/task-actions.mjs';
import { listWorkflowFiles } from '../lib/workflows.mjs';

function repoWith(files) {
	const root = mkdtempSync(path.join(tmpdir(), 'hygiene-'));
	mkdirSync(path.join(root, '.github/workflows'), { recursive: true });
	for (const [name, body] of Object.entries(files)) writeFileSync(path.join(root, '.github/workflows', name), body);
	return root;
}

test('flags a missing name and a missing timeout', () => {
	const root = repoWith({ 'a.yml': 'on: push\njobs:\n  build:\n    runs-on: ubuntu-latest\n    steps: [{ run: echo }]\n' });
	const rules = checkHygiene(listWorkflowFiles(root), '01', { root }).map((f) => f.rule);
	assert.deepEqual(rules.sort(), ['job-timeout', 'workflow-name']);
});

test('accepts a tidy workflow and skips course workflows', () => {
	const root = repoWith({
		'a.yml': 'name: A\non: push\njobs:\n  build:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps: [{ run: echo }]\n',
		'course-x.yml': 'on: push\njobs:\n  x:\n    runs-on: ubuntu-latest\n',
	});
	assert.deepEqual(checkHygiene(listWorkflowFiles(root), '01', { root }), []);
});

test('the course workflows follow the rules they enforce', () => {
	const files = listWorkflowFiles().filter((f) => path.basename(f).startsWith('course-'));
	assert.ok(files.length >= 3);
	assert.deepEqual(checkHygiene(files, '99', { includeCourse: true }), []);
});

// The extra actions the rule finds in a workflow `name` with these jobs: { id: [uses, ...] }.
function extraIn(name, jobs) {
	const body = Object.entries(jobs).map(
		([id, uses]) =>
			`  ${id}:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - run: echo\n${uses.map((u) => `      - uses: ${u}\n`).join('')}`,
	);
	const root = repoWith({ [name]: `name: A\non: push\njobs:\n${body.join('')}` });
	const findings = checkHygiene(listWorkflowFiles(root), '01', { root });
	assert.ok(findings.every((f) => f.rule === 'no-extra-actions'), JSON.stringify(findings));
	return findings.map((f) => /^job "(.+?)" uses `(.+?)`/.exec(f.message).slice(1).join(' '));
}

test('module 01: an action the task does not need is flagged, job by job', () => {
	const checkout = 'actions/checkout@v7';
	assert.deepEqual(extraIn('m01-hello.yml', { hello: [checkout] }), [`hello ${checkout}`]);
	assert.deepEqual(extraIn('m02-outputs.yml', { prepare: [checkout], report: [checkout] }), [`report ${checkout}`]);
	assert.deepEqual(extraIn('m04-node.yml', { build: [checkout, 'actions/setup-node@v7', 'actions/cache@v5'] }), ['build actions/cache@v5']);
	assert.deepEqual(extraIn('m01-pipeline.yml', { lint: ['some/action@v1'], extra: ['docker://alpine:3'] }), ['lint some/action@v1', 'extra docker://alpine:3']);
	assert.deepEqual(extraIn('m07-lock.yml', { verify: [checkout, 'github/gh-actions-lock@verify/v1.2.3'] }), []);
});

test("module 01: the learner's own actions and workflows outside the tasks are not judged", () => {
	assert.deepEqual(extraIn('m07-composite.yml', { test: ['actions/checkout@v7', '$/.github/actions/node-project', './.github/actions/x'] }), []);
	assert.deepEqual(extraIn('my-own.yml', { a: ['some/action@v1'] }), []);
});

test('the list of task actions matches the module READMEs', () => {
	const modules = new URL('../../modules/', import.meta.url);
	const named = new Set();
	for (const dir of readdirSync(modules)) {
		const tasks = readFileSync(new URL(`${dir}/README.md`, modules), 'utf8').split('\n## Tasks')[1];
		const nn = dir.slice(0, 2);
		for (const [file] of tasks.matchAll(new RegExp(`\\bm${nn}-[a-z-]+\\.yml`, 'g'))) named.add(file);
		assert.match(tasks, /#9-ci-hygiene-enforced-from-this-module-on/, `modules/${dir}: the tasks must state the rule and link to it`);
		for (const [file, byJob] of Object.entries(TASK_ACTIONS)) {
			if (!file.startsWith(`m${nn}-`)) continue;
			for (const action of Object.values(byJob).flat()) {
				// setup-node is allowed by the rule itself; a checkout may be called just that.
				if (action === 'actions/setup-node') continue;
				const pattern = action === 'actions/checkout' ? /checkout|checks? out/ : new RegExp(action);
				assert.match(tasks, pattern, `modules/${dir}: no task names ${action}, which ${file} may use`);
			}
		}
	}
	assert.deepEqual([...named].sort(), Object.keys(TASK_ACTIONS).sort());
});

const tidy = (extra) =>
	`name: A\non: pull_request\npermissions:\n  contents: read\njobs:\n  a:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n${extra}`;

test('module 03: permissions are required, and write scopes belong on jobs', () => {
	const root = repoWith({
		'none.yml': 'name: A\non: push\njobs:\n  a:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps: [{ run: echo }]\n',
		'write.yml': 'name: A\non: push\npermissions:\n  contents: write\njobs:\n  a:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps: [{ run: echo }]\n',
		'ok.yml': tidy('    steps: [{ run: echo }]\n'),
	});
	const files = listWorkflowFiles(root);
	assert.deepEqual(checkHygiene(files, '02', { root }), []);
	const found = checkHygiene(files, '03', { root }).map((f) => `${path.basename(f.file)}:${f.rule}`);
	assert.deepEqual(found.sort(), ['none.yml:explicit-permissions', 'write.yml:explicit-permissions']);
});

test('module 03: untrusted expressions in scripts are flagged, env is fine', () => {
	const root = repoWith({
		'bad.yml': tidy('    steps:\n      - run: echo "${{ github.event.pull_request.title }}"\n'),
		'bad-script.yml': tidy('    steps:\n      - uses: actions/github-script@v9\n        with:\n          script: console.log("${{ github.head_ref }}")\n'),
		'good.yml': tidy(
			'    steps:\n      - env:\n          TITLE: ${{ github.event.pull_request.title }}\n        run: echo "$TITLE ${{ github.event.pull_request.number }}"\n',
		),
	});
	const found = checkHygiene(listWorkflowFiles(root), '03', { root }).map((f) => `${path.basename(f.file)}:${f.rule}`);
	assert.deepEqual(found.sort(), ['bad-script.yml:no-untrusted-in-run', 'bad.yml:no-untrusted-in-run']);
});

test('module 03: privileged workflows may not check out PR code', () => {
	const pwn = (on, ref) =>
		`name: A\non: ${on}\npermissions: {}\njobs:\n  a:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - uses: actions/checkout@v7\n        with:\n          ref: ${ref}\n`;
	const root = repoWith({
		'target.yml': pwn('pull_request_target', '${{ github.event.pull_request.head.sha }}'),
		'run.yml': pwn('workflow_run', '${{ github.event.workflow_run.head_sha }}'),
		'fine.yml': pwn('pull_request', '${{ github.event.pull_request.head.sha }}'),
	});
	const found = checkHygiene(listWorkflowFiles(root), '03', { root }).map((f) => `${path.basename(f.file)}:${f.rule}`);
	assert.deepEqual(found.sort(), ['run.yml:no-pwn-request', 'target.yml:no-pwn-request']);
});

test('module 04: npm ci and an explicit Node.js version', () => {
	const root = repoWith({
		'install.yml': tidy('    steps:\n      - uses: actions/setup-node@v7\n        with:\n          node-version: 26\n      - run: npm install\n      - run: npm install -g npm\n'),
		'noversion.yml': tidy('    steps:\n      - uses: actions/setup-node@v7\n      - run: npm ci\n'),
		'good.yml': tidy('    steps:\n      - uses: actions/setup-node@v7\n        with:\n          node-version-file: .nvmrc\n      - run: npm ci\n'),
	});
	const files = listWorkflowFiles(root);
	assert.deepEqual(checkHygiene(files, '03', { root }), []);
	const found = checkHygiene(files, '04', { root }).map((f) => `${path.basename(f.file)}:${f.rule}`);
	assert.deepEqual(found.sort(), ['install.yml:npm-ci', 'noversion.yml:setup-node-version']);
});

test('module 06: pushing jobs need concurrency', () => {
	const root = repoWith({
		'push.yml': tidy('    steps:\n      - run: git push\n'),
		'ok.yml': tidy('    concurrency: bot\n    steps:\n      - run: git push\n'),
	});
	const files = listWorkflowFiles(root);
	assert.deepEqual(checkHygiene(files, '05', { root }), []);
	assert.deepEqual(checkHygiene(files, '06', { root }).map((f) => path.basename(f.file)), ['push.yml']);
});

test('module 08: workflows that use actions are in the lockfile', () => {
	const wf = tidy('    steps:\n      - uses: actions/checkout@v7.0.1\n      - uses: $/.github/actions/local\n');
	const lock = (deps) =>
		`version: 'v0.0.3'\nworkflows:\n  '.github/workflows/a.yml':\n    - 'actions/checkout@v7.0.1'\ndependencies:\n${deps}`;
	const missing = repoWith({ 'a.yml': wf, 'b.yml': tidy('    steps: [{ run: echo }]\n') });
	assert.deepEqual(checkHygiene(listWorkflowFiles(missing), '08', { root: missing }).map((f) => f.file), ['.github/workflows/a.yml', '.github/workflows/b.yml']);
	const ok = repoWith({ 'a.yml': wf, 'actions.lock': lock("  'actions/checkout@v7.0.1':\n    ref: 'v7.0.1'\n    commit: 'sha1-de0fac2e4500dabe0009e67214ff5f5447ce83dd'\n") });
	assert.deepEqual(checkHygiene(listWorkflowFiles(ok), '08', { root: ok }), []);
	const stale = repoWith({ 'a.yml': wf.replace('v7.0.1', 'v7.1.0'), 'actions.lock': lock('  {}\n') });
	assert.equal(checkHygiene(listWorkflowFiles(stale), '08', { root: stale }).length, 1);
	assert.deepEqual(checkHygiene(listWorkflowFiles(stale), '07', { root: stale }), [], 'not active before module 08');
});

test('rules follow the module order in course.json, so a replacement module gets its place', () => {
	const order = ['01', '02', '09', '03', '04', '05', '06', '07', '08'];
	assert.ok(moduleReached('09', '01', order));
	assert.ok(!moduleReached('09', '03', order));
	assert.ok(!moduleReached('09', '08', order));
	assert.deepEqual(activeRules('09', order).map((r) => r.since).filter((s) => s > '02'), []);
	assert.ok(moduleReached('99', '08', order), 'ids outside the course compare as text');
	assert.deepEqual(activeRules('03').map((r) => r.id), activeRules('03', ['01', '02', '03']).map((r) => r.id));
});
