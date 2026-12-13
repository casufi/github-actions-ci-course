import assert from 'node:assert/strict';
import { test } from 'node:test';
import { latestStable } from '../src/latest.mjs';

test('picks the highest stable version', () => {
  assert.equal(latestStable(['1.2.0', '1.10.0', '1.9.9']), '1.10.0');
});

test('ignores pre-releases and garbage', () => {
  assert.equal(latestStable(['2.0.0-rc.1', 'nope', '1.0.0']), '1.0.0');
});

test('returns null for an empty list', () => {
  assert.equal(latestStable([]), null);
});
