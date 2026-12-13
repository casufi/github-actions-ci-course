import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describePlatform, joinPosix } from './platform.mjs';

test('describes the platform', () => {
  console.log(describePlatform());
  assert.match(describePlatform(), /node \d+\./);
});

test('joins with forward slashes on every OS', () => {
  assert.equal(joinPosix('a', 'b', 'c.txt'), 'a/b/c.txt');
});

test('runs on Node.js 22 or newer', () => {
  assert.ok(Number(process.versions.node.split('.')[0]) >= 22);
});
