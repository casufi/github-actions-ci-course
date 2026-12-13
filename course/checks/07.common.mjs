// Shared helpers for module 07 checks.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { parse } from 'yaml';

export const ACTION = '.github/actions/node-project/action.yml';
export const PG = 'modules/07-organizing-ci/playground';
export const PACKAGES = [`${PG}/packages/versions`, `${PG}/packages/tags`];

export function loadYaml(file, what = file) {
  assert.ok(existsSync(file), `${what} not found. Create it in this PR.`);
  let doc;
  try {
    doc = parse(readFileSync(file, 'utf8'));
  } catch (err) {
    assert.fail(`${file} is not valid YAML: ${err.message}`);
  }
  assert.ok(doc && typeof doc === 'object', `${file} is empty`);
  return doc;
}

// The same-repository reference to a path, in either form, e.g. "$/.github/actions/x".
export const selfRef = (value, target) => {
  const v = String(value ?? '').trim().replace(/\/$/, '');
  return v === `$/${target}` || v === `./${target}`;
};
