// Step 1 of course-check: work out which task (or self-test) this PR is for, from its title.
// The title arrives through an environment variable, never pasted into the script.
import { annotate, setOutput, summary } from '../lib/actions.mjs';
import { loadCourse, parsePrTitle, prTasks, retiredReason } from '../lib/course.mjs';

const course = loadCourse();
const parsed = parsePrTitle(process.env.PR_TITLE, course);

if (parsed.kind === 'invalid') {
  annotate('error', parsed.reason, { title: 'PR title' });
  summary(`### ❌ PR title\n\n${parsed.reason}`);
  process.exit(1);
}

if (parsed.retired) {
  const reason = retiredReason(parsed);
  annotate('error', reason, { title: 'Retired task' });
  summary(`### ❌ Retired\n\n${reason}`);
  process.exit(1);
}

setOutput('kind', parsed.kind);
setOutput('module', parsed.module ?? '');
const tasks = prTasks(parsed);
setOutput('task', parsed.task ?? '');
// Space-separated: the task checks run for each one, and the bot credits each one.
setOutput('tasks', tasks.join(' '));
const label = tasks.length ? tasks.join(', ') : ['quiz', 'reset'].includes(parsed.kind) ? `${parsed.module}.${parsed.kind}` : parsed.kind;
summary(
  tasks.length > 1
    ? `### PR is for: \`${label}\`\n\nAll ${tasks.length} tasks must pass for course-check to be green. Once it is green and merged, each of them counts.`
    : `### PR is for: \`${label}\``,
);
