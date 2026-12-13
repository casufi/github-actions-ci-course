// Checks for task 08.2 "A changelog library". Hidden cases run against YOUR module.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { PG, SAMPLE, changelogLib } from './08.common.mjs';

const section = (text, heading) => {
  const lines = text.split('\n');
  const i = lines.findIndex((l) => l.startsWith(heading));
  assert.ok(i !== -1, `missing "${heading}"`);
  const j = lines.findIndex((l, k) => k > i && (/^## /.test(l) || /^\[[^\]]+\]:\s/.test(l)));
  return lines.slice(i + 1, j === -1 ? undefined : j).join('\n').trim();
};
const tail = (text) => text.slice(text.indexOf('## [1.2.0]'));

test('addEntries: creates sections in Keep a Changelog order', async () => {
  const { addEntries } = await changelogLib();
  const r = addEntries(SAMPLE, [{ type: 'Fixed', text: 'Crash' }, { type: 'Added', text: 'Bot' }], 7);
  assert.equal(r.added, 2);
  assert.equal(section(r.text, '## [Unreleased]'), '### Added\n\n- Bot (#7)\n\n### Fixed\n\n- Crash (#7)');
});

test('addEntries: appends to an existing section, keeps the rest byte for byte', async () => {
  const { addEntries } = await changelogLib();
  const first = addEntries(SAMPLE, [{ type: 'Added', text: 'One' }], 7).text;
  const second = addEntries(first, [{ type: 'Added', text: 'Two' }], 8).text;
  assert.equal(section(second, '## [Unreleased]'), '### Added\n\n- One (#7)\n- Two (#8)');
  assert.equal(tail(second), tail(SAMPLE), 'everything after Unreleased is unchanged');
  assert.equal(second.slice(0, second.indexOf('## [Unreleased]')), SAMPLE.slice(0, SAMPLE.indexOf('## [Unreleased]')), 'everything before Unreleased is unchanged');
});

test('addEntries: idempotent for the same PR (a re-run adds nothing)', async () => {
  const { addEntries } = await changelogLib();
  const once = addEntries(SAMPLE, [{ type: 'Added', text: 'Bot' }], 7).text;
  const twice = addEntries(once, [{ type: 'Added', text: 'Bot' }], 7);
  assert.equal(twice.added, 0);
  assert.equal(twice.text, once);
});

test('addEntries: normalises the type, trims text, rejects unknown types and bad PR numbers', async () => {
  const { addEntries } = await changelogLib();
  assert.equal(section(addEntries(SAMPLE, [{ type: 'security', text: '  Patch  ' }], 2).text, '## [Unreleased]'), '### Security\n\n- Patch (#2)');
  assert.throws(() => addEntries(SAMPLE, [{ type: 'Improved', text: 'x' }], 2), /Improved/);
  assert.throws(() => addEntries(SAMPLE, [{ type: 'Added', text: 'x' }], 0));
  assert.throws(() => addEntries(SAMPLE, [{ type: 'Added', text: 'x' }], '5'));
});

test('addEntries: creates Unreleased when it is missing', async () => {
  const { addEntries } = await changelogLib();
  const without = SAMPLE.replace('## [Unreleased]\n\n', '');
  const r = addEntries(without, [{ type: 'Added', text: 'Bot' }], 9).text;
  assert.ok(r.indexOf('## [Unreleased]') < r.indexOf('## [1.2.0]'), 'Unreleased goes above the newest version');
  assert.equal(section(r, '## [Unreleased]'), '### Added\n\n- Bot (#9)');
  const bare = addEntries('# Changelog\n', [{ type: 'Fixed', text: 'x' }], 1).text;
  assert.equal(section(bare, '## [Unreleased]'), '### Fixed\n\n- x (#1)');
});

test('addEntries: CRLF input works', async () => {
  const { addEntries } = await changelogLib();
  const r = addEntries(SAMPLE.replace(/\n/g, '\r\n'), [{ type: 'Added', text: 'Bot' }], 7).text.replace(/\r\n/g, '\n');
  assert.equal(section(r, '## [Unreleased]'), '### Added\n\n- Bot (#7)');
});

test('addEntries: refuses unknown sections under Unreleased', async () => {
  const { addEntries } = await changelogLib();
  assert.throws(() => addEntries(SAMPLE.replace('## [Unreleased]\n', '## [Unreleased]\n\n### Notes\n\n- hi\n'), [{ type: 'Added', text: 'x' }], 1), /Notes/);
});

test('latestVersion and unreleasedEntries', async () => {
  const { addEntries, latestVersion, unreleasedEntries } = await changelogLib();
  assert.equal(latestVersion(SAMPLE), '1.2.0');
  assert.equal(latestVersion('# Changelog\n\n## [Unreleased]\n'), null);
  assert.deepEqual(unreleasedEntries(SAMPLE), []);
  const t = addEntries(SAMPLE, [{ type: 'Fixed', text: 'B' }, { type: 'Added', text: 'A' }], 4).text;
  assert.deepEqual(unreleasedEntries(t), [{ type: 'Added', text: 'A (#4)' }, { type: 'Fixed', text: 'B (#4)' }]);
});

test('releaseVersion: moves Unreleased into a dated version and leaves Unreleased empty', async () => {
  const { addEntries, releaseVersion } = await changelogLib();
  const t = addEntries(SAMPLE, [{ type: 'Added', text: 'Bot' }, { type: 'Fixed', text: 'Crash' }], 7).text;
  const r = releaseVersion(t, '1.3.0', '2026-12-13');
  assert.equal(section(r.text, '## [Unreleased]'), '', 'Unreleased is empty after a release');
  assert.equal(section(r.text, '## [1.3.0] - 2026-12-13'), '### Added\n\n- Bot (#7)\n\n### Fixed\n\n- Crash (#7)');
  assert.equal(r.notes.trim(), '### Added\n\n- Bot (#7)\n\n### Fixed\n\n- Crash (#7)', '`notes` is the released section without its heading');
  assert.ok(r.text.indexOf('## [1.3.0]') < r.text.indexOf('## [1.2.0]'), 'newest version first');
  assert.ok(r.text.includes(tail(SAMPLE).split('\n[unreleased]')[0]), 'older versions unchanged');
});

test('releaseVersion: updates the link references', async () => {
  const { addEntries, releaseVersion } = await changelogLib();
  const r = releaseVersion(addEntries(SAMPLE, [{ type: 'Added', text: 'x' }], 1).text, '2.0.0', '2027-01-02').text;
  const links = r.split('\n').filter((l) => /^\[[^\]]+\]:\s/.test(l));
  assert.deepEqual(links.slice(0, 3), [
    '[unreleased]: https://github.com/o/r/compare/v2.0.0...HEAD',
    '[2.0.0]: https://github.com/o/r/compare/v1.2.0...v2.0.0',
    '[1.2.0]: https://github.com/o/r/compare/v1.1.0...v1.2.0',
  ]);
});

test('releaseVersion: first release links to the tag; no links means none are added', async () => {
  const { addEntries, releaseVersion } = await changelogLib();
  const first = '# Changelog\n\n## [Unreleased]\n\n[unreleased]: https://github.com/o/r/commits/HEAD\n';
  const r = releaseVersion(addEntries(first, [{ type: 'Added', text: 'x' }], 1).text, '0.1.0', '2026-12-13').text;
  assert.ok(r.includes('[0.1.0]: https://github.com/o/r/releases/tag/v0.1.0'), 'first release: link to the tag');
  assert.ok(r.includes('[unreleased]: https://github.com/o/r/compare/v0.1.0...HEAD'));
  const plain = releaseVersion(addEntries('# Changelog\n', [{ type: 'Added', text: 'x' }], 1).text, '0.1.0', '2026-12-13').text;
  assert.ok(!/^\[[^\]]+\]:\s/m.test(plain), 'do not invent links');
});

test('releaseVersion: refuses bad input', async () => {
  const { addEntries, releaseVersion } = await changelogLib();
  const t = addEntries(SAMPLE, [{ type: 'Added', text: 'x' }], 1).text;
  assert.throws(() => releaseVersion(SAMPLE, '1.3.0', '2026-12-13'), /empty|nothing/i, 'nothing to release');
  for (const v of ['v1.3.0', '1.3', 'latest', '']) assert.throws(() => releaseVersion(t, v, '2026-12-13'), undefined, `version "${v}"`);
  for (const d of ['2026-13-01', '2026-02-30', '13.12.2026', '']) assert.throws(() => releaseVersion(t, '1.3.0', d), undefined, `date "${d}"`);
  assert.throws(() => releaseVersion(t, '1.2.0', '2026-12-13'), undefined, 'existing version');
  assert.throws(() => releaseVersion(t, '1.1.5', '2026-12-13'), undefined, 'older than the latest');
});

test('round trip: add, release, add again', async () => {
  const { addEntries, releaseVersion, unreleasedEntries } = await changelogLib();
  let t = addEntries(SAMPLE, [{ type: 'Added', text: 'a' }], 1).text;
  t = releaseVersion(t, '1.3.0', '2026-12-13').text;
  t = addEntries(t, [{ type: 'Fixed', text: 'b' }], 2).text;
  assert.deepEqual(unreleasedEntries(t), [{ type: 'Fixed', text: 'b (#2)' }]);
  assert.equal(section(t, '## [1.3.0] - 2026-12-13'), '### Added\n\n- a (#1)');
});

test('your own tests: at least 8, all passing, with node:test', () => {
  const dir = path.join(PG, 'test');
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.test.mjs')) : [];
  assert.ok(files.length, 'add tests in modules/08-capstone-changelog/playground/test/');
  const src = files.map((f) => readFileSync(path.join(dir, f), 'utf8')).join('\n');
  assert.ok((src.match(/\b(test|it)\(/g) ?? []).length >= 8, 'write at least 8 test cases');
  assert.match(src, /changelog\.mjs/, 'test src/changelog.mjs');
  const r = spawnSync(process.execPath, ['--test', ...files.map((f) => path.join('test', f))], { cwd: PG, encoding: 'utf8', env: { PATH: process.env.PATH } });
  assert.equal(r.status, 0, `your tests fail:\n${r.stdout.slice(-2000)}`);
});
