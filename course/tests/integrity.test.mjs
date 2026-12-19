import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadCourse } from '../lib/course.mjs';
import { git } from '../lib/git.mjs';
import { checkIntegrity } from '../lib/integrity.mjs';
import { classifyPath } from '../lib/ownership.mjs';

const course = loadCourse();

test('task PRs may touch their own workflows and playgrounds', () => {
	const files = ['.github/workflows/m01-hello.yml', 'modules/01-workflow-basics/playground/NOTES.md'];
	assert.deepEqual(checkIntegrity({ kind: 'task' }, files), []);
});

test('task PRs may not touch the course', () => {
	const files = [
		'course/lib/progress.mjs',
		'.github/workflows/course-check.yml',
		'PROGRESS.md',
		'progress/selftests.json',
		'modules/01-workflow-basics/README.md',
		'modules/08-capstone-changelog/playground/README.md',
		'AGENTS.md',
		'REVIEW.md',
		'docs/ai-mentor.md',
	];
	assert.equal(checkIntegrity({ kind: 'task' }, files).length, files.length);
});

test('quiz PRs may only touch their own answers file', () => {
	assert.deepEqual(checkIntegrity({ kind: 'quiz', module: '03' }, ['progress/quiz/03.json']), []);
	assert.equal(
		checkIntegrity({ kind: 'quiz', module: '03' }, ['progress/quiz/03.json', 'progress/quiz/04.json', 'README.md'])
			.length,
		2,
	);
	assert.equal(checkIntegrity({ kind: 'quiz', module: '03' }, ['progress/selftests.json']).length, 1);
});

test('task PRs may not touch course root config files from ownership', () => {
	const files = ['.gitignore', '.editorconfig', '.git-blame-ignore-revs', '.vscode/settings.json', 'biome.json'];
	assert.equal(checkIntegrity({ kind: 'task' }, files, course).length, files.length);
	const own = [
		'.github/actionlint.yaml',
		'modules/01-workflow-basics/playground/NOTES.md',
		'.github/workflows/m01-hello.yml',
	];
	assert.deepEqual(checkIntegrity({ kind: 'task' }, own, course), []);
});

test('integrity agrees with ownership for every tracked file', () => {
	const files = git(['ls-files']).split('\n').filter(Boolean);
	for (const f of files) {
		const cls = classifyPath(f, course.ownership);
		const blocked = checkIntegrity({ kind: 'task' }, [f], course).length > 0;
		assert.equal(
			blocked,
			cls === 'course' || cls === 'generated',
			`${f} (${cls}) ${blocked ? 'is' : 'is not'} blocked in task PRs`,
		);
	}
});
