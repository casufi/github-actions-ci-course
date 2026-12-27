// A small, deliberately cautious reader of `run:` scripts. It answers one question for the
// `no-unused-actions` hygiene rule: can this script need the repository's files or the
// Node.js that setup-node installs? It knows a short list of commands that need neither.
// Everything else (a program it does not know, a glob, a file argument, syntax it does not
// read) counts as "may need both", so the rule never asks to delete an action on a guess.

const MAY_NEED_BOTH = { files: true, node: true };
const NEEDS_NOTHING = { files: false, node: false };

// The runner's own files, and places outside the repository.
const RUNNER_PATH =
	/^(\$\{?(GITHUB_(OUTPUT|ENV|PATH|STEP_SUMMARY|EVENT_PATH)|RUNNER_TEMP)\}?(\/|$)|\/dev\/(null|stdout|stderr)$|\/tmp\/)/;

const KEYWORDS = new Set(['if', 'then', 'elif', 'else', 'fi', 'while', 'until', 'do', 'done', '!', '{', '}', 'time']);

// Commands whose arguments are only text, never files.
const TEXT_ONLY = new Set(
	`: true false echo printf exit export unset set local declare readonly shift return break continue
	 sleep date whoami hostname uname pwd printenv tr seq`.split(/\s+/),
);
// Commands that read stdin unless they get a file.
const FILTERS = new Set(['cat', 'wc', 'sort', 'uniq', 'head', 'tail', 'tee', 'base64', 'sha256sum']);
// `[` operators that compare values. `-f`, `-e`, `-d` and friends look at files.
const VALUE_TESTS = new Set(['-z', '-n', '-v', '-a', '-o', '-eq', '-ne', '-lt', '-le', '-gt', '-ge']);
// gh commands that work on GitHub's side once they know the repository.
const GH_REMOTE = /^(pr (comment|view|edit|list|checks)|issue (comment|view|edit|list|create)|run (list|view|watch))$/;
const GH_FILE_FLAG = /^(-F|--body-file|--input|--template|-T)(=|$)/;

class Unreadable extends Error {}

// Split a bash script into simple commands: { words: [{ text, glob }], redirects: [{ op, target }] }.
// Commands inside `$(...)` are listed too. Throws Unreadable for syntax it does not handle.
function parse(script) {
	const commands = [];
	const heredocs = [];
	let current = { words: [], redirects: [] };
	let word = null;
	let i = 0;

	const endWord = () => {
		if (!word) return;
		const redirect = current.redirects.at(-1);
		if (redirect && redirect.target === null) {
			redirect.target = word.text;
			if (redirect.op === '<<') heredocs.push({ delimiter: word.text, quoted: word.quoted });
		} else current.words.push(word);
		word = null;
	};
	const endCommand = () => {
		endWord();
		if (current.redirects.some((r) => r.target === null)) throw new Unreadable('redirect without a target');
		if (current.words.length || current.redirects.length) commands.push(current);
		current = { words: [], redirects: [] };
	};
	const add = (text, flags = {}) => {
		word = { glob: false, quoted: false, ...word, ...flags, text: (word?.text ?? '') + text };
	};
	// At `$`: a substitution, an arithmetic expression or a variable.
	const dollar = () => {
		if (script.startsWith('$((', i)) {
			const end = script.indexOf('))', i);
			if (end < 0 || /[$][(]|`/.test(script.slice(i + 3, end))) throw new Unreadable('arithmetic');
			add('$((…))');
			i = end + 2;
		} else if (script[i + 1] === '(') {
			const end = closingParen(script, i + 2);
			commands.push(...parse(script.slice(i + 2, end)));
			add('$(…)');
			i = end + 1;
		} else if (script[i + 1] === '{') {
			const end = script.indexOf('}', i);
			const text = script.slice(i, end + 1);
			if (end < 0 || /[$][({]|`/.test(text.slice(2))) throw new Unreadable('nested expansion');
			add(text);
			i = end + 1;
		} else {
			const text = /^\$(\w+|[?#@*!$-])?/.exec(script.slice(i))[0];
			add(text);
			i += text.length;
		}
	};

	while (i < script.length) {
		const c = script[i];
		if (c === '`') throw new Unreadable('backticks');
		if (c === '\\') {
			if (script[i + 1] !== '\n') add(script[i + 1] ?? '');
			i += 2;
		} else if (c === "'") {
			const end = script.indexOf("'", i + 1);
			if (end < 0) throw new Unreadable('quote');
			add(script.slice(i + 1, end), { quoted: true });
			i = end + 1;
		} else if (c === '"') {
			add('', { quoted: true });
			i += 1;
			while (script[i] !== '"') {
				if (i >= script.length || script[i] === '`') throw new Unreadable('quote');
				if (script[i] === '$') dollar();
				else {
					if (script[i] === '\\') i += 1;
					add(script[i] ?? '');
					i += 1;
				}
			}
			i += 1;
		} else if (c === '$') dollar();
		else if (c === '#' && !word) {
			while (i < script.length && script[i] !== '\n') i += 1;
		} else if (c === '\n') {
			endCommand();
			i += 1;
			while (heredocs.length) i = skipHeredoc(script, i, heredocs.shift());
		} else if (/\s/.test(c)) {
			endWord();
			i += 1;
		} else if (c === '<' || c === '>') {
			if (word && /^\d$/.test(word.text)) word = null; // the 2 of `2>`
			endWord();
			const op = /^(<<<|<<|<|>>|>&|>\||>)/.exec(script.slice(i))[0];
			i += op.length;
			if (script[i] === '(' || script[i] === '-') throw new Unreadable('process substitution or <<-');
			current.redirects.push({ op, target: null });
		} else if (c === '&' && script[i + 1] === '>') {
			i += 1; // `&>file` is a redirect like any other
		} else if (';&|()'.includes(c)) {
			endCommand();
			i += 1;
		} else {
			add(c, '*?['.includes(c) ? { glob: true } : {});
			i += 1;
		}
	}
	endCommand();
	if (heredocs.length) throw new Unreadable('heredoc');
	return commands;
}

// The index of the `)` that closes a `$(` whose content starts at `from`.
function closingParen(script, from) {
	let depth = 1;
	let quote = '';
	for (let i = from; i < script.length; i += 1) {
		const c = script[i];
		if (c === '\\') i += 1;
		else if (quote) {
			// Quotes inside `$(...)` inside quotes: leave them alone.
			if (quote === '"' && c === '$' && script[i + 1] === '(') throw new Unreadable('nested substitution');
			if (c === quote) quote = '';
		} else if (c === '"' || c === "'") quote = c;
		else if (c === '(') depth += 1;
		else if (c === ')') {
			depth -= 1;
			if (depth === 0) return i;
		}
	}
	throw new Unreadable('substitution');
}

function skipHeredoc(script, from, { delimiter, quoted }) {
	const lines = script.slice(from).split('\n');
	const end = lines.indexOf(delimiter);
	if (end < 0) throw new Unreadable('heredoc');
	const body = lines.slice(0, end).join('\n');
	if (!quoted && /\$\(|`/.test(body)) throw new Unreadable('substitution in a heredoc');
	return from + lines.slice(0, end + 1).join('\n').length;
}

function commandNeeds({ words, redirects }, { ghKnowsRepo }) {
	for (const { op, target } of redirects) {
		if (op === '<<' || op === '<<<' || RUNNER_PATH.test(target)) continue;
		if (op === '>&' && /^\d$/.test(target)) continue;
		// A new file next to nothing is fine; a folder may exist only in the repository.
		if (op.startsWith('>') && /^[\w.-]+$/.test(target)) continue;
		return MAY_NEED_BOTH;
	}
	let rest = words;
	while (rest.length && !rest[0].quoted && (KEYWORDS.has(rest[0].text) || /^\w+=/.test(rest[0].text))) {
		rest = rest.slice(1);
	}
	if (rest.length === 0) return NEEDS_NOTHING;
	const name = rest[0].text;
	const args = rest.slice(1).map((w) => w.text);
	const nothingIf = (ok) => (ok ? NEEDS_NOTHING : MAY_NEED_BOTH);

	if (name === '[[' || name === '[' || name === 'test') {
		return nothingIf(args.every((a) => !/^-[a-zA-Z]/.test(a) || VALUE_TESTS.has(a)));
	}
	if (rest.some((w) => w.glob)) return MAY_NEED_BOTH;
	if (name === 'for') return nothingIf(args[1] === 'in');
	if (TEXT_ONLY.has(name)) return NEEDS_NOTHING;
	if (FILTERS.has(name)) return nothingIf(args.every((a) => /^(-[\w-]*|\d+)$/.test(a) || RUNNER_PATH.test(a)));
	if (/^(node|npm|npx)$/.test(name) && args.length === 1 && /^(-v|--version)$/.test(args[0])) {
		return { files: false, node: true };
	}
	if (name === 'gh') {
		const command = args.slice(0, 2).join(' ');
		const repo = ghKnowsRepo || args.some((a) => /^(-R|--repo)(=|$)/.test(a));
		if (args.length === 1 && args[0] === '--version') return NEEDS_NOTHING;
		return nothingIf(repo && GH_REMOTE.test(command) && !args.some((a) => GH_FILE_FLAG.test(a)));
	}
	return MAY_NEED_BOTH;
}

// What a `run:` script may need: { files: the repository's files, node: Node.js on the PATH }.
export function scriptNeeds(script, { ghKnowsRepo = false } = {}) {
	try {
		// GitHub replaces expressions before bash runs. Here they are values with unknown text.
		const commands = parse(script.replace(/\$\{\{.*?\}\}/gs, '$EXPRESSION'));
		const needs = commands.map((c) => commandNeeds(c, { ghKnowsRepo }));
		return { files: needs.some((n) => n.files), node: needs.some((n) => n.node) };
	} catch (err) {
		if (err instanceof Unreadable) return MAY_NEED_BOTH;
		throw err;
	}
}
