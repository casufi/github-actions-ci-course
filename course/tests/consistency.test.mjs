// Facts that live in more than one file must agree, so a fix in one place cannot leave
// an old copy behind: module and task titles, points and difficulty, and the module and
// task numbers that the course workflows' comments point to.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadCourse } from '../lib/course.mjs';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const course = loadCourse();
const modules = course.modules.filter((m) => m.status !== 'retired');
const active = (m) => m.tasks.filter((t) => t.status !== 'retired');

test('module titles in course.json match the module READMEs and the README table', () => {
	const root = read('README.md');
	for (const m of modules) {
		const heading = read(`modules/${m.slug}/README.md`).split('\n')[0];
		assert.equal(heading, `# Module ${m.id}: ${m.title}`, `modules/${m.slug}/README.md`);
		const tasks = active(m);
		const points = tasks.reduce((sum, t) => sum + t.points, 0);
		const row = `| ${m.id} | [${m.title}](modules/${m.slug}/README.md) | ${tasks.length} | ${points} |`;
		assert.ok(root.includes(row), `README.md needs the row: ${row}`);
	}
});

test('task titles, stars and points in course.json match the task headings and check files', () => {
	for (const m of modules) {
		const readme = read(`modules/${m.slug}/README.md`);
		for (const t of active(m)) {
			const stars = course.difficulties[t.difficulty].stars;
			const heading = `### ${t.id} ${stars} ${t.title} (${t.points} points)`;
			assert.match(
				readme,
				new RegExp(`^${escapeRegExp(heading)}$`, 'm'),
				`modules/${m.slug}/README.md needs: ${heading}`,
			);
			const check = read(`course/checks/${t.id}.test.mjs`).split('\n')[0];
			assert.ok(
				check.startsWith(`// Checks for task ${t.id} "${t.title}"`),
				`course/checks/${t.id}.test.mjs: ${check}`,
			);
		}
	}
});

test('module and task numbers in the course workflows point to what exists', () => {
	const ids = new Set(course.modules.flatMap((m) => m.tasks.map((t) => t.id)));
	const files = readdirSync(new URL('../../.github/workflows/', import.meta.url)).filter((f) =>
		f.startsWith('course-'),
	);
	for (const file of files) {
		const comments = read(`.github/workflows/${file}`)
			.split('\n')
			.filter((line) => line.trim().startsWith('#'))
			.join('\n');
		for (const [, n] of comments.matchAll(/\bmodule (\d+)/gi)) {
			assert.match(n, /^\d\d$/, `${file}: write "module ${n.padStart(2, '0')}"`);
			const m = course.modules.find((mod) => mod.id === n);
			assert.ok(m, `${file}: there is no module ${n}`);
		}
		for (const [, n] of comments.matchAll(/take this file apart in module (\d+)/gi)) {
			const m = course.modules.find((mod) => mod.id === n);
			assert.ok(
				m && read(`modules/${m.slug}/README.md`).includes(file),
				`${file}: module ${n} does not take this file apart`,
			);
		}
		for (const [, id] of comments.matchAll(/\btask (\d\d\.\d+)/gi))
			assert.ok(ids.has(id), `${file}: there is no task ${id}`);
	}
});

// gh secret and gh variable ignore `gh repo set-default`: with an `upstream` remote they would
// act on the original course instead of the learner's copy.
test('gh secret and gh variable commands in the course name the repository', () => {
	const files = ['README.md', ...modules.map((m) => `modules/${m.slug}/README.md`)];
	for (const file of files) {
		for (const [command] of read(file).matchAll(/\bgh (?:secret|variable) (?:set|delete|list|get)\b[^`\n]*/g)) {
			// A command name alone in running text (`gh variable set`) is not a command to copy.
			if (/^gh \w+ \w+$/.test(command)) continue;
			assert.match(command, / --repo /, `${file}: add --repo <your-user>/my-ci-course to: ${command}`);
		}
	}
});

test('PROGRESS.md on main is the frozen fact-free stub', () => {
	const progress = read('PROGRESS.md');
	assert.match(progress, /Course progress/);
	assert.doesNotMatch(progress, /\*\*Course version:\*\*/);
	assert.doesNotMatch(progress, /^## (Tasks|Quizzes|Self-tests)\b/m);
});
