import assert from 'node:assert/strict';
import { test } from 'node:test';
import { slugify } from './slug.mjs';

test('lowercases and joins words with dashes', () => {
  assert.equal(slugify('Add CI Workflow'), 'add-ci-workflow');
});

test('drops accents and symbols', () => {
  assert.equal(slugify('Café: "quoted" $(rm -rf ~)'), 'cafe-quoted-rm-rf');
});
