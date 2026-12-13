import assert from 'node:assert/strict';
import { test } from 'node:test';
import { releaseTag } from '../src/tag.mjs';

test('prefixes a v', () => {
  assert.equal(releaseTag('1.2.3'), 'v1.2.3');
});

test('normalises a leading v', () => {
  assert.equal(releaseTag('v2.0.0'), 'v2.0.0');
});

test('rejects garbage', () => {
  assert.throws(() => releaseTag('latest'), /not a semantic version/);
});
