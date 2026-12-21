// Checks for task 05.3 "PR description validator".
// Hidden test cases run against YOUR module, then your CLI and your own tests are checked.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { jobs, steps, triggers } from '../lib/workflows.mjs';
import { assertWorkflowSucceeded, includes, loadWorkflow, runtime } from './helpers.mjs';

const PG = path.resolve('modules/05-reading-pr-data/playground');
const LIB = path.join(PG, 'src/pr-description.mjs');
const CLI = path.join(PG, 'scripts/check-pr-description.mjs');
const FILE = '.github/workflows/m05-description.yml';

const lib = async () => {
	assert.ok(existsSync(LIB), 'create modules/05-reading-pr-data/playground/src/pr-description.mjs');
	const m = await import(pathToFileURL(LIB).href);
	assert.equal(typeof m.parseSections, 'function', 'export parseSections');
	assert.equal(typeof m.validateDescription, 'function', 'export validateDescription');
	return m;
};

const GOOD = '## Summary\n\nAdds X.\n\n## Changelog\n\n- Added: thing one\n- Fixed: thing two\n';

test('parseSections: level-2 headings, lowercased keys, trimmed content', async () => {
	const { parseSections } = await lib();
	const s = parseSections('intro text\n## Summary\nA\n### Detail\nB\n\n##   Changelog  ##\n- x\n# Title\nignored?\n');
	assert.equal(s.summary, 'A\n### Detail\nB', 'a ### heading belongs to the section above it');
	assert.equal(s.changelog, '- x', 'closing #s and extra spaces in a heading are ignored; a # heading ends the section');
	assert.ok(!('intro text' in s));
});

test('parseSections: CRLF, HTML comments and code fences', async () => {
	const { parseSections } = await lib();
	const s = parseSections('## Summary\r\n<!-- hidden\r\nmultiline -->\r\nReal text\r\n```md\r\n## Changelog\r\n```\r\n');
	assert.equal(s.summary, 'Real text\n```md\n## Changelog\n```', 'normalise \\r\\n, drop HTML comments, keep fenced code as content');
	assert.ok(!('changelog' in s), 'a heading inside a code fence is not a heading');
});

const CASES = [
	['a valid description', GOOD, true, [{ type: 'Added', text: 'thing one' }, { type: 'Fixed', text: 'thing two' }]],
	['the same with CRLF line endings', GOOD.replaceAll('\n', '\r\n'), true, [{ type: 'Added', text: 'thing one' }, { type: 'Fixed', text: 'thing two' }]],
	['"- none" means no changelog entry', '## Summary\nRefactor.\n## Changelog\n- none\n', true, []],
	['"none" is case-insensitive', '## Summary\nRefactor.\n## Changelog\n* None\n', true, []],
	['types are case-insensitive and normalised', '## summary\nx\n## CHANGELOG\n- fixed: crash on start\n- SECURITY: bump dep\n', true, [{ type: 'Fixed', text: 'crash on start' }, { type: 'Security', text: 'bump dep' }]],
	['star bullets work', '## Summary\nx\n## Changelog\n* Changed: default port\n', true, [{ type: 'Changed', text: 'default port' }]],
	['missing Summary', '## Changelog\n- Added: x\n', false, /summary/i],
	['Summary with only a comment', '## Summary\n<!-- describe -->\n## Changelog\n- Added: x\n', false, /summary/i],
	['missing Changelog', '## Summary\nx\n', false, /changelog/i],
	['Changelog only in a code block', '## Summary\n```\n## Changelog\n- Added: x\n```\n', false, /changelog/i],
	['empty Changelog', '## Summary\nx\n## Changelog\n<!-- add bullets -->\n', false, /changelog/i],
	['unknown type', '## Summary\nx\n## Changelog\n- Improved: speed\n', false, /Improved/],
	['type without text', '## Summary\nx\n## Changelog\n- Added:   \n', false, /Added|empty|text/i],
	['a line that is not a bullet', '## Summary\nx\n## Changelog\nAdded: x\n', false, /bullet|line/i],
	['"none" mixed with entries', '## Summary\nx\n## Changelog\n- none\n- Added: y\n', false, /none/i],
];

for (const [name, body, ok, expected] of CASES) {
	test(`validateDescription: ${name}`, async () => {
		const { validateDescription } = await lib();
		const r = validateDescription(body);
		assert.equal(r.ok, ok, `ok should be ${ok}; errors: ${JSON.stringify(r.errors)}`);
		assert.ok(Array.isArray(r.errors), 'errors is an array of strings');
		if (ok) {
			assert.deepEqual(r.errors, []);
			assert.deepEqual(r.entries, expected);
		} else {
			assert.ok(r.errors.some((e) => expected.test(e)), `an error message should match ${expected}; got ${JSON.stringify(r.errors)}`);
		}
	});
}

test('validateDescription survives an empty or missing body', async () => {
	const { validateDescription } = await lib();
	for (const body of ['', null, undefined]) {
		const r = validateDescription(body);
		assert.equal(r.ok, false);
	}
});

const cli = (body) =>
	spawnSync(process.execPath, [CLI], { encoding: 'utf8', env: { PATH: process.env.PATH, ...(body === undefined ? {} : { PR_BODY: body }) } });

test('CLI: exit 0 for a good body, 1 with error annotations for a bad one', () => {
	assert.ok(existsSync(CLI), 'create modules/05-reading-pr-data/playground/scripts/check-pr-description.mjs');
	assert.equal(cli(GOOD).status, 0, 'a valid PR_BODY should exit 0');
	const bad = cli('## Summary\nx\n');
	assert.equal(bad.status, 1, 'an invalid PR_BODY should exit 1');
	assert.match(bad.stdout, /^::error\b.*::.*changelog/im, 'print each problem as an ::error annotation');
});

test('CLI: a body full of shell metacharacters is just text', () => {
	const r = cli('## Summary\n$(touch /tmp/pwned) `id` "; exit 0; "\n## Changelog\n- Fixed: $(whoami)\n');
	assert.equal(r.status, 0, `exit ${r.status}: ${r.stdout}${r.stderr}`);
});

test('your own tests: at least 5, all passing, with node:test', () => {
	const dir = path.join(PG, 'test');
	const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.test.mjs')) : [];
	assert.ok(files.length, 'add tests in modules/05-reading-pr-data/playground/test/');
	const src = files.map((f) => readFileSync(path.join(dir, f), 'utf8')).join('\n');
	assert.ok((src.match(/\b(test|it)\(/g) ?? []).length >= 5, 'write at least 5 test cases');
	const r = spawnSync(process.execPath, ['--test', ...files.map((f) => path.join('test', f))], { cwd: PG, encoding: 'utf8', env: { PATH: process.env.PATH } });
	assert.equal(r.status, 0, `your tests fail:\n${r.stdout.slice(-2000)}`);
});

test('m05-description.yml checks every PR description, safely', () => {
	const doc = loadWorkflow(FILE);
	const on = triggers(doc).pull_request;
	assert.ok(on, 'trigger on pull_request');
	for (const t of ['opened', 'edited', 'synchronize', 'reopened']) assert.ok(includes(on.types, t), `types should include ${t}`);
	const all = jobs(doc).flatMap(steps);
	const step = all.find((s) => /check-pr-description\.mjs/.test(String(s.run ?? '')));
	assert.ok(step, 'run check-pr-description.mjs');
	const job = jobs(doc).find((j) => steps(j).includes(step));
	assert.match(
		JSON.stringify([job.env ?? {}, step.env ?? {}]),
		/PR_BODY.*github\.event\.pull_request\.body/,
		'pass the body as env PR_BODY',
	);
});

test('the workflow ran and passed on this PR (your PR description must be valid)', runtime, async () => {
	await assertWorkflowSucceeded(FILE, 'Your own PR description must have ## Summary and ## Changelog.');
});
