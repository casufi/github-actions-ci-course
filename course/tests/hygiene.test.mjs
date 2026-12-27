import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { parse } from 'yaml';
import { activeRules, checkHygiene, moduleReached } from '../lib/hygiene.mjs';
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

// Which actions of a job with these steps does the rule call unused?
function unusedIn(steps, { job = '', module = '01' } = {}) {
	const body = steps.map((s) => `      - ${s.trim().replaceAll('\n', '\n        ')}\n`).join('');
	const root = repoWith({
		'a.yml': `name: A\non: push\njobs:\n  a:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n${job}    steps:\n${body}`,
	});
	const findings = checkHygiene(listWorkflowFiles(root), module, { root });
	assert.ok(!findings.some((f) => f.rule === 'yaml'), `the test's own YAML is broken: ${findings[0]?.message}`);
	return findings
		.filter((f) => f.rule === 'no-unused-actions')
		.map((f) => /`actions\/([\w-]+)@/.exec(f.message)[1]);
}
const CHECKOUT = 'uses: actions/checkout@v7';
const NODE = 'uses: actions/setup-node@v7\nwith:\n  node-version: 24';

test('module 01: a checkout that no later step uses is flagged', () => {
	for (const script of [
		'echo "Hello"',
		'node --version',
		'echo "### Done" >> "$GITHUB_STEP_SUMMARY"',
		'|\n  # README.md is not read here\n  echo "Deploying to $ENVIRONMENT (${{ github.ref_name }}), dry run: $DRY_RUN"',
		'|\n  if [[ "$DRY_RUN" == "true" ]]; then\n    echo "dry"\n  else\n    echo "real" | tee -a "$GITHUB_STEP_SUMMARY"\n  fi',
		'|\n  {\n    echo "### Report"\n    echo "Node.js $(node --version), $(date -u)"\n  } >> "$GITHUB_STEP_SUMMARY"',
		'|\n  cat >> "$GITHUB_STEP_SUMMARY" <<EOF\n  ### Report\n  Run by $GITHUB_ACTOR, see package.json\n  EOF',
		'gh pr comment "$PR" --repo "$GITHUB_REPOSITORY" --edit-last --create-if-none --body "Hi"',
		'exit 1',
	]) {
		assert.deepEqual(unusedIn([CHECKOUT, `run: ${script}`]), ['checkout'], script);
	}
	assert.deepEqual(unusedIn([CHECKOUT]), ['checkout'], 'nothing after it');
	assert.deepEqual(unusedIn(['run: cat README.md', CHECKOUT]), ['checkout'], 'only earlier steps read files');
	assert.deepEqual(unusedIn([CHECKOUT, NODE, 'run: node --version']), ['checkout'], 'setup-node with a plain version reads no file');
});

test('module 01: a checkout that a later step uses, or might use, is not flagged', () => {
	for (const step of [
		'run: node scripts/x.mjs',
		'run: npm test',
		'run: cat README.md',
		'run: cat < README.md',
		'run: cat "$FILE"',
		'run: echo "$(cat .nvmrc)"',
		'run: echo "$(( $(wc -l < a.txt) + 1 ))"',
		'run: echo `cat .nvmrc`',
		'run: echo *.md',
		'run: |\n  for f in docs/*; do echo "$f"; done',
		'run: "[ -f package.json ] && echo yes"',
		'run: git log -1',
		'run: ./build.sh',
		'run: some-tool --check',
		'run: $CMD',
		'run: echo hi > docs/new.md',
		'run: source ./env.sh',
		'run: |\n  cat <<EOF\n  $(cat README.md)\n  EOF',
		'run: echo "unclosed',
		'run: gh pr view 1',
		'run: gh pr comment 1 --repo o/r --body-file notes.md',
		'run: Get-Content README.md\nshell: pwsh',
		'run: echo hi\nworking-directory: docs',
		'run: echo "$HASH"\nenv:\n  HASH: ${{ hashFiles(\'package.json\') }}',
		'uses: ./.github/actions/local',
		'uses: some/action@v1',
		'uses: actions/setup-node@v7\nwith:\n  node-version-file: .nvmrc',
		'uses: actions/upload-artifact@v7\nwith:\n  path: docs',
	]) {
		assert.ok(!unusedIn([CHECKOUT, step]).includes('checkout'), step);
	}
	assert.deepEqual(unusedIn([`${CHECKOUT}\nid: code`, 'run: echo "$SHA"\nenv:\n  SHA: ${{ steps.code.outputs.commit }}']), [], 'its output is used');
	assert.deepEqual(unusedIn([CHECKOUT, 'run: echo hi'], { job: '    defaults:\n      run:\n        working-directory: docs\n' }), []);
});

test('module 01: setup-node is flagged when no later step can use Node.js', () => {
	assert.deepEqual(unusedIn([NODE, 'run: echo hi']), ['setup-node']);
	assert.deepEqual(unusedIn([CHECKOUT, NODE, 'run: echo hi']), ['checkout', 'setup-node']);
	for (const run of ['node --version', 'npm ci', 'npx eslint .', './build.sh', 'echo "$(node -p 1+1)"']) {
		assert.ok(!unusedIn([NODE, `run: ${run}`]).includes('setup-node'), run);
	}
});

test('the workflow examples in the course have no unused actions', () => {
	const modules = new URL('../../modules/', import.meta.url);
	let seen = 0;
	for (const dir of readdirSync(modules)) {
		const readme = readFileSync(new URL(`${dir}/README.md`, modules), 'utf8');
		for (const [, yaml] of readme.matchAll(/^```yaml\n(.*?)^```/gms)) {
			if (!/uses: actions\/(checkout|setup-node)@/.test(yaml)) continue;
			let doc;
			try {
				doc = parse(yaml);
			} catch {
				continue; // examples of broken YAML
			}
			// A whole workflow, or only its `steps:`, or only a list of steps.
			const steps = Array.isArray(doc) ? doc : doc.steps;
			if (!doc.jobs && !steps?.some((step) => step.run)) continue; // only the start of a job
			const wf = doc.jobs ? doc : { jobs: { example: { steps } } };
			const rule = activeRules('01').find((r) => r.id === 'no-unused-actions');
			assert.deepEqual(rule.check(wf, {}), [], `modules/${dir}/README.md:\n${yaml}`);
			seen += 1;
		}
	}
	assert.ok(seen >= 5, `found only ${seen} examples`);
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
		`name: A\non: ${on}\npermissions: {}\njobs:\n  a:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - uses: actions/checkout@v7\n        with:\n          ref: ${ref}\n      - run: npm test\n`;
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
