// Integrity rules: a task PR may not change the course itself.
// This keeps grading honest and keeps `results` easy to sync with `main`.
import { classifyPath } from './ownership.mjs';

const PROTECTED = [
	{ test: (f) => f.startsWith('course/'), why: 'the course engine' },
	{ test: (f) => /^\.github\/workflows\/course-[^/]+$/.test(f), why: 'a course workflow' },
	{
		test: (f) => f.startsWith('progress/'),
		why: 'progress data (only a [NN.quiz] PR may add its progress/quiz/NN.json)',
	},
	{
		test: (f) =>
			['PROGRESS.md', 'CHANGELOG.md', 'LICENSE', 'README.md', 'package.json', 'package-lock.json', '.nvmrc'].includes(
				f,
			),
		why: 'a course file',
	},
	{
		test: (f) => ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'REVIEW.md'].includes(f) || f.startsWith('docs/'),
		why: 'the course guide or the AI review rules',
	},
	{
		// Module and playground READMEs are course content; the rest of playground/ is yours to edit.
		test: (f) =>
			f.startsWith('modules/') &&
			(!/^modules\/[^/]+\/playground\//.test(f) || /^modules\/[^/]+\/playground\/README\.md$/.test(f)),
		why: 'module content (only modules/*/playground/ is editable, except playground/README.md)',
	},
];

// Self-assessed scores from before the quizzes. Still read for copies that have them; a
// reset clears a module's entry. New scores come from [NN.quiz] PRs (course/lib/quiz.mjs).
export const SELFTESTS_FILE = 'progress/selftests.json';

// `course` (course.json) adds its `ownership` rules: a task PR may not change a `course`
// or `generated` path either, so every path keeps one owner (docs/changing-the-course.md).
export function checkIntegrity(parsed, changedFiles, course = null) {
	if (parsed.kind === 'course') return [];
	// Reset PRs have their own rules: course/lib/reset.mjs (checkResetFiles).
	if (parsed.kind === 'reset') return [];
	if (parsed.kind === 'quiz') {
		const own = `progress/quiz/${parsed.module}.json`;
		return changedFiles.filter((f) => f !== own).map((f) => `${f}: a quiz PR may only change ${own}`);
	}
	const problems = [];
	for (const file of changedFiles) {
		const rule = PROTECTED.find((r) => r.test(file));
		if (rule) {
			problems.push(`${file}: do not change ${rule.why} in a task PR`);
			continue;
		}
		const cls = classifyPath(file, course?.ownership);
		if (cls === 'course')
			problems.push(`${file}: do not change a course file (ownership in course/course.json) in a task PR`);
		else if (cls === 'generated') problems.push(`${file}: do not change generated progress data in a task PR`);
	}
	return problems;
}
