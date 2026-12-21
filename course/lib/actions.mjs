// Minimal helpers for talking to the Actions runner from Node.js, without @actions/core.
// Docs: https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands
import { appendFileSync } from 'node:fs';

// Step output: later steps read it as steps.<id>.outputs.<name>.
export function setOutput(name, value) {
	if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
	else console.log(`[output] ${name}=${value}`);
}

// Markdown shown on the run's summary page.
export function summary(markdown) {
	if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
	else console.log(markdown);
}

// Annotation: shows up on the run page and, with `file`, next to the line in the PR diff.
export function annotate(level, message, { file, line, title } = {}) {
	const props = [file && `file=${file}`, line && `line=${line}`, title && `title=${escapeProperty(title)}`]
		.filter(Boolean)
		.join(',');
	console.log(`::${level}${props ? ` ${props}` : ''}::${escapeData(message)}`);
}

export const escapeData = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
export const escapeProperty = (s) => escapeData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');
