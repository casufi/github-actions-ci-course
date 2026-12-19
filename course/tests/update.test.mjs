import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
	changelogSince,
	compareVersions,
	nextStep,
	parseMergeTreeConflicts,
	prBody,
	repoFromUrl,
	supportsMergeTree,
} from '../lib/update.mjs';

const SCRIPT = path.resolve(import.meta.dirname, '../scripts/update.mjs');

test('repoFromUrl reads https and ssh GitHub remotes', () => {
	assert.equal(repoFromUrl('https://github.com/octo/my-ci-course.git'), 'octo/my-ci-course');
	assert.equal(repoFromUrl('https://github.com/octo/my-ci-course'), 'octo/my-ci-course');
	assert.equal(repoFromUrl('git@github.com:octo/my-ci-course.git'), 'octo/my-ci-course');
	assert.equal(repoFromUrl('ssh://git@github.com/octo/my.ci.course.git'), 'octo/my.ci.course');
	assert.equal(repoFromUrl('/tmp/repo.git'), null);
	assert.equal(repoFromUrl(null), null);
});

test('compareVersions orders x.y.z versions', () => {
	assert.equal(compareVersions('1.3.2', '1.4.0'), -1);
	assert.equal(compareVersions('1.10.0', '1.9.9'), 1);
	assert.equal(compareVersions('2.0.0', '2.0.0'), 0);
	assert.equal(compareVersions('unknown', '0.0.1'), -1);
});

test('changelogSince returns only the newer versions, newest first', () => {
	const text =
		'# Course changelog\r\n\r\n## [Unreleased]\r\n\r\n## [1.4.0] - d\r\n\r\n- four\r\n\r\n## [1.3.2] - d\r\n\r\n- three two\r\n\r\n## [1.3.1] - d\r\n\r\n- three one\r\n';
	assert.equal(changelogSince(text, '1.3.1'), '## [1.4.0] - d\n\n- four\n\n## [1.3.2] - d\n\n- three two');
	assert.equal(changelogSince(text, '1.4.0'), '');
	assert.equal(changelogSince(null, '1.0.0'), '');
});

test('nextStep: step 1 before step 2, an open PR is waited for, not opened twice', () => {
	assert.deepEqual(nextStep({ notInMain: 3, notInResults: 0 }), { step: 1, action: 'open' });
	assert.deepEqual(nextStep({ notInMain: 3, notInResults: 5, pr1: 'u1' }), { step: 1, action: 'wait', url: 'u1' });
	assert.deepEqual(nextStep({ notInMain: 0, notInResults: 2 }), { step: 2, action: 'open' });
	assert.deepEqual(nextStep({ notInMain: 0, notInResults: 2, pr2: 'u2' }), { step: 2, action: 'wait', url: 'u2' });
	assert.deepEqual(nextStep({ notInMain: 0, notInResults: 0 }), { step: 0, action: 'done' });
});

test('prBody passes the module 05/08 description check', () => {
	assert.match(prBody('x'), /^## Summary\n\nx\n\n## Changelog\n\n- none$/);
	const withConflicts = prBody('Sync.', { conflicts: ['PROGRESS.md'] });
	assert.match(withConflicts, /^## Summary\n\nSync\./);
	assert.match(withConflicts, /PROGRESS\.md/);
	assert.match(withConflicts, /git checkout origin\/results -- "PROGRESS\.md"/);
	assert.match(withConflicts, /Resolve conflicts/);
	assert.match(withConflicts, /\n\n## Changelog\n\n- none$/);
});

test('supportsMergeTree and parseMergeTreeConflicts handle git versions and NUL output', () => {
	assert.equal(supportsMergeTree('git version 2.37.9'), false);
	assert.equal(supportsMergeTree('git version 2.38.0'), true);
	assert.equal(supportsMergeTree('git version 2.43.0.windows.1'), true);
	assert.equal(supportsMergeTree(''), false);

	const out =
		'deadbeef\0' +
		'100644 aaa 1\tPROGRESS.md\0' +
		'100644 bbb 2\tPROGRESS.md\0' +
		'100644 ccc 3\tPROGRESS.md\0' +
		'100644 ddd 2\tdir/a file.txt\0\0' +
		'CONFLICT (content): Merge conflict in PROGRESS.md\0';
	assert.deepEqual(parseMergeTreeConflicts(out), ['PROGRESS.md', 'dir/a file.txt']);
	assert.deepEqual(parseMergeTreeConflicts('deadbeef\0'), []);
});

// End to end with real git repositories on disk and a fake `gh` that records its calls.
function setup() {
	const root = mkdtempSync(path.join(tmpdir(), 'course-update-'));
	const g = (cwd, ...args) =>
		execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
	const id = ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false'];
	const commit = (cwd, file, text, msg) => {
		mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
		writeFileSync(path.join(cwd, file), text);
		g(cwd, 'add', '-A');
		g(cwd, ...id, 'commit', '-q', '-m', msg);
	};
	const course = (v) => `${JSON.stringify({ version: v, resultsBranch: 'results' })}\n`;
	g(root, 'init', '-q', '--bare', '-b', 'main', 'template.git');
	g(root, 'init', '-q', '--bare', '-b', 'main', 'copy.git');
	const author = path.join(root, 'author');
	g(root, 'clone', '-q', 'template.git', 'author');
	commit(author, 'course/course.json', course('1.0.0'), 'start');
	writeFileSync(path.join(author, 'CHANGELOG.md'), '# Changelog\n\n## [1.0.0] - d\n\n- first\n');
	commit(author, 'README.md', 'v1\n', 'readme');
	g(author, 'push', '-q', 'origin', 'main');
	// The learner's copy: clone of the template, upstream = template, origin = their repository.
	const me = path.join(root, 'me');
	g(root, 'clone', '-q', 'template.git', 'me');
	g(me, 'remote', 'rename', 'origin', 'upstream');
	g(me, 'remote', 'add', 'origin', 'https://github.com/octo/my-copy.git');
	g(me, 'config', `url.${path.join(root, 'copy.git')}.insteadOf`, 'https://github.com/octo/my-copy.git');
	g(
		me,
		'config',
		`url.${path.join(root, 'template.git')}.insteadOf`,
		'https://github.com/casufi/github-actions-ci-course.git',
	);
	g(me, 'push', '-q', 'origin', 'main', 'main:results');
	g(me, 'switch', '-q', '-c', 'task/01.1-hello');
	commit(me, 'work.txt', 'wip\n', 'my work');
	// Fake gh: logs every call; `pr list` finds the PRs listed in open.txt.
	const bin = path.join(root, 'bin');
	mkdirSync(bin);
	const log = path.join(root, 'gh.log');
	writeFileSync(
		path.join(bin, 'gh'),
		`#!/bin/sh\necho "$*" >> "${log}"\ncase "$1 $2" in\n  "pr list") grep -s -- "$8" "${root}/open.txt" | cut -d' ' -f2 ;;\n  "pr create") echo "https://github.com/octo/my-copy/pull/9" ;;\nesac\nexit 0\n`,
	);
	chmodSync(path.join(bin, 'gh'), 0o755);
	const run = (...args) =>
		spawnSync(process.execPath, [SCRIPT, ...args], {
			cwd: me,
			encoding: 'utf8',
			env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
		});
	const ghLog = () => readFileSync(log, { encoding: 'utf8', flag: 'a+' });
	return { root, author, me, g, commit, course, run, ghLog };
}

test('update:check and update, step by step, from a task branch', { skip: process.platform === 'win32' }, () => {
	const { root, author, me, g, commit, course, run, ghLog } = setup();

	let r = run('--check');
	assert.equal(r.status, 0, r.stderr);
	assert.match(r.stdout, /Your main has every course change/);

	// The template publishes 1.1.0.
	commit(author, 'README.md', 'v2\n', 'Merge pull request #40 from casufi/docs');
	writeFileSync(
		path.join(author, 'CHANGELOG.md'),
		'# Changelog\n\n## [1.1.0] - d\n\n- second\n\n## [1.0.0] - d\n\n- first\n',
	);
	commit(author, 'course/course.json', course('1.1.0'), 'version');
	g(author, 'push', '-q', 'origin', 'main');

	r = run('--check');
	assert.equal(r.status, 0, r.stderr);
	assert.match(r.stdout, /course 1\.0\.0 \(your main\)\.\s+Template: course 1\.1\.0/);
	assert.match(r.stdout, /2 new commit\(s\)/);
	assert.match(r.stdout, /## \[1\.1\.0\] - d\n\n- second/);
	assert.doesNotMatch(r.stdout, /- first/);
	assert.match(r.stdout, /README\.md/);
	r = run('--check', 'README.md');
	assert.equal(r.status, 0, r.stderr);
	assert.match(r.stdout, /-v1\n\+v2/);

	// Step 1: opens PR 1 from course-update.
	r = run();
	assert.equal(r.status, 0, r.stderr);
	assert.match(r.stdout, /Step 1 of 2[\s\S]*Opened: https:\/\/github\.com\/octo\/my-copy\/pull\/9/);
	assert.equal(g(me, 'rev-parse', 'origin/course-update'), g(me, 'rev-parse', 'upstream/main'));
	assert.match(
		ghLog(),
		/pr create --repo octo\/my-copy --base main --head course-update --title \[course\] Course update/,
	);

	// Running it again while PR 1 is open does not open a second one.
	writeFileSync(path.join(root, 'open.txt'), 'course-update https://github.com/octo/my-copy/pull/9\n');
	r = run();
	assert.equal(r.status, 0, r.stderr);
	assert.match(r.stdout, /Already open/);
	assert.equal(ghLog().match(/pr create/g).length, 1);

	// "Merge" PR 1, then step 2 opens PR 2 from course-sync into results.
	g(me, 'push', '-q', 'origin', 'upstream/main:main');
	writeFileSync(path.join(root, 'open.txt'), '');
	r = run();
	assert.equal(r.status, 0, r.stderr);
	assert.match(r.stdout, /Step 2 of 2/);
	assert.match(
		ghLog(),
		/pr create --repo octo\/my-copy --base results --head course-sync --title \[course\] Sync course updates/,
	);

	// "Merge" PR 2: up to date, with a hint for the task branch.
	g(me, 'push', '-q', 'origin', 'origin/course-sync:results');
	r = run();
	assert.equal(r.status, 0, r.stderr);
	assert.match(r.stdout, /up to date: course 1\.1\.0/);
	assert.match(r.stdout, /You are on task\/01\.1-hello\. To bring the update into it too: git merge origin\/results/);

	// The working tree and the task branch were never touched.
	assert.equal(g(me, 'branch', '--show-current'), 'task/01.1-hello');
	assert.equal(g(me, 'status', '--porcelain'), '');
	assert.equal(g(me, 'log', '-1', '--format=%s'), 'my work');
});

test('update refuses the template itself and a copy without upstream', { skip: process.platform === 'win32' }, () => {
	const { me, g, run } = setup();
	g(me, 'remote', 'remove', 'upstream');
	let r = run('--check');
	assert.equal(r.status, 1);
	assert.match(
		r.stderr,
		/no remote "upstream"[\s\S]*git remote add upstream https:\/\/github\.com\/casufi\/github-actions-ci-course\.git/,
	);
	g(me, 'remote', 'set-url', 'origin', 'git@github.com:casufi/github-actions-ci-course.git');
	r = run('--check');
	assert.equal(r.status, 1);
	assert.match(r.stderr, /is the course template/);
});

test('update detects sync conflicts, puts instructions in PR 2 and recovers on next update', {
	skip: process.platform === 'win32',
}, () => {
	const { root, author, me, g, commit, course, run, ghLog } = setup();
	// Seed PROGRESS.md on both branches with different edits to force a content conflict.
	commit(author, 'PROGRESS.md', '# Progress\n\nOld table.\n', 'initial progress');
	g(author, 'push', '-q', 'origin', 'main');
	g(me, 'fetch', '-q', 'upstream', 'main');
	g(me, 'push', '-q', 'origin', 'upstream/main:main', 'upstream/main:results');

	// Learner bot updates PROGRESS.md on results.
	const botDir = path.join(root, 'bot');
	g(root, 'clone', '-q', '-b', 'results', 'copy.git', 'bot');
	commit(botDir, 'PROGRESS.md', '# Progress\n\nLearner points: 40.\n', 'chore(progress): update');
	g(botDir, 'push', '-q', 'origin', 'results');

	// Template replaces PROGRESS.md with the frozen stub in 1.1.0.
	commit(author, 'PROGRESS.md', '# Progress\n\nFrozen stub.\n', 'stub');
	commit(author, 'course/course.json', course('1.1.0'), 'version 1.1.0');
	g(author, 'push', '-q', 'origin', 'main');

	let r = run('--check');
	assert.equal(r.status, 0, r.stderr);
	assert.match(r.stdout, /Step 2 \(course-sync -> results\) will conflict in:\n {2}- PROGRESS\.md/);

	// Simulate merging PR 1 into main, then run step 2.
	g(me, 'fetch', '-q', 'upstream', 'main');
	g(me, 'push', '-q', 'origin', 'upstream/main:main');
	r = run();
	assert.equal(r.status, 0, r.stderr);
	assert.match(r.stdout, /Conflict predicted/);
	assert.match(r.stdout, /PROGRESS\.md/);
	assert.match(r.stdout, /git checkout origin\/results -- "PROGRESS\.md"/);
	assert.match(ghLog(), /Resolve conflicts/);
	assert.match(ghLog(), /git checkout origin\/results -- "PROGRESS\.md"/);

	// Learner resolves conflict on course-sync keeping results PROGRESS.md, re-runs update while PR 2 is open, then merges PR 2.
	const resolve = path.join(root, 'resolve');
	g(root, 'clone', '-q', '-b', 'course-sync', 'copy.git', 'resolve');
	const id = ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false'];
	try {
		g(resolve, ...id, 'merge', '--no-edit', 'origin/results');
		assert.fail('expected merge conflict in PROGRESS.md');
	} catch (err) {
		assert.match(err.stdout ?? '', /PROGRESS\.md/);
	}
	g(resolve, 'checkout', 'origin/results', '--', 'PROGRESS.md');
	g(resolve, 'add', 'PROGRESS.md');
	g(resolve, ...id, 'commit', '-q', '--no-edit');
	g(resolve, 'push', '-q', 'origin', 'course-sync');

	writeFileSync(path.join(root, 'open.txt'), 'course-sync https://github.com/octo/my-copy/pull/9\n');
	r = run();
	assert.equal(r.status, 0, r.stderr);
	assert.match(r.stdout, /Already open/);
	// The conflict is resolved on course-sync, so neither command predicts it again.
	assert.doesNotMatch(r.stdout, /Conflict predicted/);
	r = run('--check');
	assert.equal(r.status, 0, r.stderr);
	assert.doesNotMatch(r.stdout, /will conflict/);

	g(me, 'fetch', '-q', 'origin', 'course-sync');
	g(me, 'push', '-q', 'origin', 'origin/course-sync:results');

	// Next update (1.2.0) touches only README.md: force-updating course-sync works with no conflict.
	commit(author, 'README.md', 'v2\n', 'docs');
	commit(author, 'course/course.json', course('1.2.0'), 'version 1.2.0');
	g(author, 'push', '-q', 'origin', 'main');
	g(me, 'fetch', '-q', 'upstream', 'main');
	g(me, 'push', '-q', 'origin', 'upstream/main:main');
	writeFileSync(path.join(root, 'open.txt'), '');
	r = run();
	assert.equal(r.status, 0, r.stderr);
	assert.doesNotMatch(r.stdout, /Conflict predicted/);
});
