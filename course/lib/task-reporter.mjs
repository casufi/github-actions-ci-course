// A node:test reporter for course-check. course-check runs it next to the spec reporter, once per
// task, with the task id in TASK. For each failed check it prints an error annotation titled
// "Task NN.N: <check>", and at the end it writes the task's result to the job summary, listing
// the failed checks with a link to the task's text in the module README.
// Reporter API: https://nodejs.org/api/test.html#custom-reporters
import { appendFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { escapeData, escapeProperty } from './actions.mjs';
import { findModule, loadCourse } from './course.mjs';

// The anchor GitHub gives a Markdown heading: lowercase, punctuation and emoji removed, spaces to `-`.
export const headingAnchor = (text) =>
	text
		.trim()
		.toLowerCase()
		.replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '')
		.replace(/ /g, '-');

// Where the task's text is: the module README, at the task's heading. A URL on GitHub, else a path.
export function taskLink(task, { root = process.cwd(), env = process.env, course = loadCourse() } = {}) {
	const mod = findModule(course, String(task).split('.')[0]);
	if (!mod) return null;
	const readme = `modules/${mod.slug}/README.md`;
	let heading;
	try {
		heading = readFileSync(path.join(root, readme), 'utf8')
			.split('\n')
			.find((line) => line.startsWith(`### ${task} `));
	} catch {
		// No README: link to the file name only.
	}
	const anchor = heading ? `#${headingAnchor(heading.slice(4))}` : '';
	const base =
		env.GITHUB_SERVER_URL && env.GITHUB_REPOSITORY
			? `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/blob/${env.HEAD_SHA || 'HEAD'}/`
			: '';
	return `${base}${readme}${anchor}`;
}

// The message a check gave: the assertion's message, without the runner's wrapper.
export function failureMessage(error) {
	const cause = error?.cause ?? error;
	return String(cause?.message ?? cause ?? 'failed').trim() || 'failed';
}

const htmlEscape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function summaryMarkdown(task, { passed, failures, link }) {
	const where = link ? ` ([task text](${link}))` : '';
	if (!failures.length) return `- ✅ ${task}: ${passed} checks passed\n`;
	const lines = [`- ❌ ${task}: ${failures.length} of ${passed + failures.length} checks failed${where}`];
	for (const { name, message } of failures) {
		const [first, ...rest] = message.split('\n');
		let line = `  - **${name}**: ${first}`;
		const more = rest.join('\n').trim();
		if (more)
			line += ` <details><summary>Details</summary><pre>${htmlEscape(more).replace(/\n/g, '&#10;')}</pre></details>`;
		lines.push(line);
	}
	return `${lines.join('\n')}\n`;
}

export default async function* taskReporter(source) {
	const task = process.env.TASK || 'task';
	let link = null;
	try {
		link = taskLink(task);
	} catch {
		// Without course.json the annotations still work, only without the link.
	}
	let passed = 0;
	const failures = [];
	for await (const event of source) {
		// Top-level tests only: a failing subtest also fails its parent.
		if (event.data?.nesting !== 0) continue;
		if (event.type === 'test:pass' && !event.data.skip && !event.data.todo) passed += 1;
		if (event.type !== 'test:fail') continue;
		const name = event.data.name;
		const message = failureMessage(event.data.details?.error);
		failures.push({ name, message });
		const text = link ? `${message}\nTask text: ${link}` : message;
		yield `::error title=${escapeProperty(`Task ${task}: ${name}`)}::${escapeData(text)}\n`;
	}
	if (process.env.GITHUB_STEP_SUMMARY) {
		appendFileSync(process.env.GITHUB_STEP_SUMMARY, summaryMarkdown(task, { passed, failures, link }));
	}
}
