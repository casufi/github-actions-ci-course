import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkIntegrity, checkQuizFile } from '../lib/integrity.mjs';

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
    'AGENTS.md',
    'REVIEW.md',
    'docs/ai-mentor.md',
  ];
  assert.equal(checkIntegrity({ kind: 'task' }, files).length, files.length);
});

test('quiz PRs may only touch the self-test file', () => {
  assert.deepEqual(checkIntegrity({ kind: 'quiz' }, ['progress/selftests.json']), []);
  assert.equal(checkIntegrity({ kind: 'quiz' }, ['progress/selftests.json', 'README.md']).length, 1);
});

test('quiz file validation', () => {
  assert.deepEqual(checkQuizFile({ '01': 7, '02': null }, '01', 8), []);
  assert.equal(checkQuizFile({ '01': null }, '01', 8).length, 1);
  assert.equal(checkQuizFile({ '01': 9 }, '01', 8).length, 1);
  assert.equal(checkQuizFile([], '01', 8).length, 1);
});
