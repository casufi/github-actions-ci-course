// Step 2 of course-check: make sure the PR does not change the course itself.
import { readFileSync } from 'node:fs';
import { annotate, summary } from '../lib/actions.mjs';
import { loadCourse } from '../lib/course.mjs';
import { githubClient } from '../lib/github.mjs';
import { checkIntegrity } from '../lib/integrity.mjs';
import { answersFile, checkSubmission, loadBank, scoreAnswers } from '../lib/quiz.mjs';
import { checkResetFiles, resetModules } from '../lib/reset.mjs';

const { KIND: kind, MODULE: module, PR_NUMBER: prNumber } = process.env;
const course = loadCourse();
const files = await githubClient().pullFiles(prNumber);

const problems = checkIntegrity({ kind, module }, files, course);
const notes = [];
if (kind === 'reset') problems.push(...checkResetFiles(course, resetModules(course, module), files));
if (kind === 'quiz') {
	const file = answersFile(module);
	const bank = loadBank(module);
	let data;
	try {
		data = JSON.parse(readFileSync(file, 'utf8'));
	} catch (err) {
		problems.push(`${file} is missing or not valid JSON: ${err.message}`);
	}
	if (!bank) problems.push(`Module ${module} has no quiz yet.`);
	else if (data !== undefined) {
		const found = checkSubmission(bank, data, module);
		problems.push(...found);
		if (!found.length) {
			const s = scoreAnswers(bank, data.answers, course.quizMaxScore);
			notes.push(
				`Quiz score: **${s.score}/${course.quizMaxScore}** (${s.got} of ${s.max} answer points). After the merge, the best score of this module counts.`,
			);
		}
	}
}

for (const p of problems) annotate('error', p, { title: 'Integrity' });
summary(
	problems.length
		? `### ❌ Integrity\n\n${problems.map((p) => `- ${p}`).join('\n')}`
		: [
				`### ✅ Integrity\n\n${files.length} changed file(s), ${kind === 'reset' ? `all of them files of module ${module}` : 'none of them course files'}.`,
				...notes,
			].join('\n\n'),
);
process.exit(problems.length ? 1 : 0);
