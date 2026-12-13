// Shared helpers for module 08 checks.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ensureInstalled } from './helpers.mjs';

export const PG = path.resolve('modules/08-capstone-changelog/playground');
export const LIB = path.join(PG, 'src/changelog.mjs');
export const REL_PG = 'modules/08-capstone-changelog/playground';

export async function changelogLib() {
  assert.ok(existsSync(LIB), `create ${REL_PG}/src/changelog.mjs`);
  ensureInstalled(PG);
  const m = await import(pathToFileURL(LIB).href);
  for (const name of ['addEntries', 'releaseVersion', 'latestVersion', 'unreleasedEntries']) {
    assert.equal(typeof m[name], 'function', `export ${name}`);
  }
  return m;
}

export const SAMPLE = `# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

## [1.2.0] - 2026-11-20

### Added

- Exports (#3)

## [1.1.0] - 2026-10-01

### Fixed

- A bug (#1)

[unreleased]: https://github.com/o/r/compare/v1.2.0...HEAD
[1.2.0]: https://github.com/o/r/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/o/r/releases/tag/v1.1.0
`;
