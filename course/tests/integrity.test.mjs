import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkIntegrity } from '../lib/integrity.mjs';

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
	assert.equal(checkIntegrity({ kind: 'quiz', module: '03' }, ['progress/quiz/03.json', 'progress/quiz/04.json', 'README.md']).length, 2);
	assert.equal(checkIntegrity({ kind: 'quiz', module: '03' }, ['progress/selftests.json']).length, 1);
});
