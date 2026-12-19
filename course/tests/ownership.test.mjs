import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadCourse } from '../lib/course.mjs';
import { git } from '../lib/git.mjs';
import { checkOwnership, classifyPath, samplePath, validateOwnership } from '../lib/ownership.mjs';

const course = loadCourse();
const { ownership } = course;
const clone = (x) => structuredClone(x);

test('classifyPath follows class priority: course before seed', () => {
	assert.equal(classifyPath('modules/08-capstone-changelog/playground/README.md', ownership), 'course');
	assert.equal(classifyPath('modules/05-reading-pr-data/playground/README.md', ownership), 'course');
	assert.equal(classifyPath('modules/01-workflow-basics/README.md', ownership), 'course');
	assert.equal(classifyPath('modules/03-permissions-and-security/vulnerable/pr-preview.yml', ownership), 'course');
	assert.equal(classifyPath('.github/workflows/course-check.yml', ownership), 'course');
	assert.equal(classifyPath('.vscode/settings.json', ownership), 'course');

	assert.equal(classifyPath('modules/01-workflow-basics/playground/NOTES.md', ownership), 'seed');
	assert.equal(classifyPath('modules/04-node-in-ci/playground/src/bump.mjs', ownership), 'seed');
	assert.equal(classifyPath('.github/actionlint.yaml', ownership), 'seed');

	assert.equal(classifyPath('PROGRESS.md', ownership), 'generated');
	assert.equal(classifyPath('progress/selftests.json', ownership), 'generated');
	assert.equal(classifyPath('progress/quiz/01.json', ownership), 'generated');

	assert.equal(classifyPath('.github/workflows/m01-hello.yml', ownership), 'student');
	assert.equal(classifyPath('.github/workflows/m02-matrix.yaml', ownership), 'student');
	assert.equal(classifyPath('.github/workflows/actions.lock', ownership), 'student');
	assert.equal(classifyPath('.github/actions/node-project/action.yml', ownership), 'student');
	assert.equal(classifyPath('.github/dependabot.yml', ownership), 'student');
	assert.equal(classifyPath('.github/CODEOWNERS', ownership), 'student');
	assert.equal(classifyPath('CODEOWNERS', ownership), 'student');
	assert.equal(classifyPath('.github/pull_request_template.md', ownership), 'student');

	assert.equal(classifyPath('random-unclassified.txt', ownership), null);
});

test('every tracked file in main classifies into course, generated or seed', () => {
	const files = git(['ls-files']).split('\n').filter(Boolean);
	assert.ok(files.length > 0);
	assert.deepEqual(validateOwnership(course), []);
	const { errors } = checkOwnership({ headCourse: course, headPaths: files });
	assert.deepEqual(errors, []);
	for (const f of files) {
		const cls = classifyPath(f, ownership);
		assert.ok(['course', 'generated', 'seed'].includes(cls), `${f} classified as ${cls}`);
	}
});

test('generated paths are frozen once baseCourse has ownership', () => {
	const baseWithout = clone(course);
	delete baseWithout.ownership;
	const changes = [
		{ status: 'M', path: 'PROGRESS.md' },
		{ status: 'D', path: 'progress/selftests.json' },
		{ status: 'A', path: 'progress/quiz/01.json' },
	];
	assert.deepEqual(checkOwnership({ baseCourse: baseWithout, headCourse: course, changes }).errors, []);

	const { errors } = checkOwnership({ baseCourse: course, headCourse: course, changes });
	assert.equal(errors.length, 3);
	assert.match(errors[0], /PROGRESS\.md: generated stub was modified/);
	assert.match(errors[1], /progress\/selftests\.json: generated stub was deleted/);
	assert.match(errors[2], /progress\/quiz\/01\.json: generated stub was added/);
});

test('seed files cannot be modified or deleted without seedUpdates and a CHANGELOG mention', () => {
	const bump = 'modules/04-node-in-ci/playground/src/bump.mjs';
	const actionlint = '.github/actionlint.yaml';
	const changes = [
		{ status: 'M', path: bump },
		{ status: 'D', path: actionlint },
	];

	// Adding a brand-new seed file is allowed.
	assert.deepEqual(
		checkOwnership({
			baseCourse: course,
			headCourse: course,
			changes: [{ status: 'A', path: 'modules/04-node-in-ci/playground/extra.mjs' }],
		}).errors,
		[],
	);

	// Missing seedUpdates entry fails.
	const missing = checkOwnership({ baseCourse: course, headCourse: course, changes }).errors;
	assert.equal(missing.length, 2);
	assert.match(missing[0], /bump\.mjs: seed file was modified/);
	assert.match(missing[1], /actionlint\.yaml: seed file was deleted/);

	// seedUpdates for an older version still fails.
	const head = clone(course);
	head.version = '1.6.1';
	head.seedUpdates = [{ path: bump, version: '1.6.0', reason: 'old' }];
	const oldVer = checkOwnership({
		baseCourse: course,
		headCourse: head,
		changes: [{ status: 'M', path: bump }],
		changelog: `## [1.6.1] - 2026-12-20\n\n- Fixed ${bump}\n`,
	}).errors;
	assert.match(oldVer.join('\n'), /seed file was modified/);

	// Current version in seedUpdates without CHANGELOG path mention fails.
	head.seedUpdates = [{ path: bump, version: '1.6.1', reason: 'Bug fix' }];
	const noChangelog = checkOwnership({
		baseCourse: course,
		headCourse: head,
		changes: [{ status: 'M', path: bump }],
		changelog: '## [1.6.1] - 2026-12-20\n\n- Fixed a helper.\n',
	}).errors;
	assert.match(noChangelog.join('\n'), /must mention "modules\/04-node-in-ci\/playground\/src\/bump\.mjs"/);

	// Matching seedUpdates + CHANGELOG mention passes.
	const ok = checkOwnership({
		baseCourse: course,
		headCourse: head,
		changes: [{ status: 'M', path: bump }],
		changelog: `## [1.6.1] - 2026-12-20\n\n- Fixed ${bump}.\n`,
	}).errors;
	assert.deepEqual(ok, []);
});

test('student paths and unclassified paths are rejected in main', () => {
	const { errors } = checkOwnership({
		baseCourse: course,
		headCourse: course,
		headPaths: ['.github/CODEOWNERS', 'mystery.txt'],
		changes: [{ status: 'A', path: '.github/workflows/m01-hello.yml' }],
	});
	assert.equal(errors.length, 3);
	assert.match(errors[0], /\.github\/CODEOWNERS: student-owned/);
	assert.match(errors[1], /mystery\.txt: does not match any ownership class/);
	assert.match(errors[2], /m01-hello\.yml: student-owned/);
});

test('a PR cannot loosen ownership and use the looser rule at the same time', () => {
	const bump = 'modules/04-node-in-ci/playground/src/bump.mjs';
	const head = clone(course);
	head.version = '1.6.1';
	head.ownership.generated = ['progress/**'];
	head.ownership.course.push('PROGRESS.md', bump);
	const { errors } = checkOwnership({
		baseCourse: course,
		headCourse: head,
		headPaths: ['PROGRESS.md', bump],
		changes: [
			{ status: 'M', path: 'PROGRESS.md' },
			{ status: 'M', path: bump },
		],
		changelog: '## [1.6.1] - 2026-12-20\n\n- Reclassified files.\n',
	});
	const text = errors.join('\n');
	assert.match(text, /PROGRESS\.md: course\.json ownership moves it from "generated" to "course"/);
	assert.match(text, /bump\.mjs: course\.json ownership moves it from "seed" to "course"/);
	assert.match(text, /PROGRESS\.md: generated stub was modified/);
	assert.match(text, /bump\.mjs: seed file was modified/);
});

test('moving an unchanged published seed file to another class is reported', () => {
	const notes = 'modules/01-workflow-basics/playground/NOTES.md';
	const head = clone(course);
	head.ownership.course.push(notes);
	const { errors } = checkOwnership({ baseCourse: course, headCourse: head, headPaths: [notes] });
	assert.equal(errors.length, 1);
	assert.match(errors[0], /NOTES\.md: course\.json ownership moves it from "seed" to "course"/);
});

test('moving a student pattern to another class is reported without a file in main', () => {
	const template = '.github/pull_request_template.md';
	const head = clone(course);
	head.ownership.student = head.ownership.student.filter((p) => p !== template);
	head.ownership.course.push(template);
	const { errors } = checkOwnership({ baseCourse: course, headCourse: head });
	assert.equal(errors.length, 1);
	assert.match(
		errors[0],
		/ownership\.student: "\.github\/pull_request_template\.md" no longer classifies as "student"/,
	);

	const dropped = clone(course);
	dropped.ownership.student = dropped.ownership.student.filter((p) => p !== '.github/actions/**');
	const gone = checkOwnership({ baseCourse: course, headCourse: dropped }).errors;
	assert.match(
		gone.join('\n'),
		/"\.github\/actions\/\*\*" no longer classifies as "student" \(\.github\/actions\/x\/y is now "no class"\)/,
	);
});

test('every ownership pattern has a sample path that it matches', () => {
	for (const cls of ['course', 'generated', 'seed', 'student']) {
		for (const p of ownership[cls]) assert.equal(classifyPath(samplePath(p), ownership) !== null, true, p);
	}
	assert.deepEqual(checkOwnership({ baseCourse: course, headCourse: course }).errors, []);
});

test('validateOwnership rejects malformed seedUpdates entries', () => {
	const bad = clone(course);
	bad.seedUpdates = [
		{ path: 'README.md', version: '1.6.1', reason: 'not a seed file' },
		{ path: '.github/actionlint.yaml', version: 'bad', reason: 'bad version' },
		{ path: '.github/actionlint.yaml', version: '1.6.1', reason: '' },
	];
	const errors = validateOwnership(bad);
	assert.equal(errors.length, 3);
	assert.match(errors[0], /does not classify as "seed"/);
	assert.match(errors[1], /version must look like 1\.2\.3/);
	assert.match(errors[2], /reason must be a non-empty string/);
});
