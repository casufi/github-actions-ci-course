// Engine CI: check that a course PR keeps earned points valid (docs/changing-the-course.md).
// BASE_REF is a commit of the branch the PR targets (the workflow fetches it). Without it
// (a push to main, or a local run) only the registry, the quiz banks and the changelog of
// this commit are checked.
import { existsSync, readFileSync } from 'node:fs';
import { annotate, summary } from '../lib/actions.mjs';
import { changelogHasVersion, compareCourses, validateCourse } from '../lib/compat.mjs';
import { loadCourse } from '../lib/course.mjs';
import { git, showFile } from '../lib/git.mjs';
import { checkOwnership } from '../lib/ownership.mjs';
import { loadBank, validateBank } from '../lib/quiz.mjs';

const head = loadCourse();
const errors = validateCourse(head);
const notes = [];

const changelogFile = 'CHANGELOG.md';
const changelog = existsSync(changelogFile) ? readFileSync(changelogFile, 'utf8') : '';
if (head.version && !changelogHasVersion(changelog, head.version)) {
	errors.push(`${changelogFile} has no "## [${head.version}]" section for the current version.`);
}

for (const m of head.modules) {
	const bank = loadBank(m.id);
	if (bank) errors.push(...validateBank(bank, m.id));
}

const headPaths = git(['ls-files']).split('\n').filter(Boolean);
const baseRef = process.env.BASE_REF;
const baseText = baseRef ? showFile(baseRef, 'course/course.json') : null;
if (baseText) {
	const base = JSON.parse(baseText);
	base.version ??= '0.0.0'; // registries from before versioning
	const banks = (course, read) =>
		Object.fromEntries(course.modules.map((m) => [m.id, read(m.id)]).filter(([, b]) => b));
	const baseBanks = banks(base, (id) => {
		const text = showFile(baseRef, `course/quiz/${id}.json`);
		return text ? JSON.parse(text) : null;
	});
	const result = compareCourses(base, head, { baseBanks, headBanks: banks(head, loadBank) });
	errors.push(...result.errors);
	const diffOut = git(['diff', '--name-status', '--no-renames', baseRef]);
	const changes = diffOut
		.split('\n')
		.filter(Boolean)
		.map((line) => {
			const tab = line.indexOf('\t');
			return { status: line[0], path: line.slice(tab + 1) };
		});
	errors.push(...checkOwnership({ baseCourse: base, headCourse: head, headPaths, changes, changelog }).errors);
	if (result.majorBump && result.breaking.length) {
		notes.push(
			`Major version ${head.version}: these breaking changes are allowed, list them in the CHANGELOG with a migration note:`,
		);
		notes.push(...result.breaking.map((b) => `- ${b}`));
	}
} else {
	errors.push(...checkOwnership({ headCourse: head, headPaths, changelog }).errors);
	notes.push('No base commit given: compared nothing, checked this commit only.');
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
