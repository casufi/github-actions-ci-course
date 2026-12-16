// Engine CI: check that a course PR keeps earned points valid (docs/changing-the-course.md).
// BASE_COURSE_FILE is course.json from the branch the PR targets; without it (a push to
// main, or a local run) only the registry itself and the changelog are checked.
import { existsSync, readFileSync } from 'node:fs';
import { annotate, summary } from '../lib/actions.mjs';
import { changelogHasVersion, compareCourses, validateCourse } from '../lib/compat.mjs';
import { loadCourse } from '../lib/course.mjs';

const head = loadCourse();
const errors = validateCourse(head);
const notes = [];

const changelogFile = 'course/CHANGELOG.md';
const changelog = existsSync(changelogFile) ? readFileSync(changelogFile, 'utf8') : '';
if (head.version && !changelogHasVersion(changelog, head.version)) {
  errors.push(`${changelogFile} has no "## [${head.version}]" section for the current version.`);
}

const baseFile = process.env.BASE_COURSE_FILE;
if (baseFile && existsSync(baseFile)) {
  const base = JSON.parse(readFileSync(baseFile, 'utf8'));
  base.version ??= '0.0.0'; // registries from before versioning
  const result = compareCourses(base, head);
  errors.push(...result.errors);
  if (result.breaking.length && !result.errors.length) {
    notes.push(`Major version ${head.version}: these breaking changes are allowed, list them in the CHANGELOG with a migration note:`);
    notes.push(...result.breaking.map((b) => `- ${b}`));
  }
} else {
  notes.push('No base course.json given: compared nothing, checked the registry only.');
}

for (const e of errors) annotate('error', e, { title: 'Course compatibility', file: 'course/course.json' });
summary(
  [
    errors.length ? '### ❌ Course compatibility' : `### ✅ Course compatibility (version ${head.version})`,
    ...errors.map((e) => `- ${e}`),
    ...notes,
  ].join('\n'),
);
if (errors.length) process.exit(1);
