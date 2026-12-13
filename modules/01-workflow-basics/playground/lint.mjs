// A deliberately simple "linter" for the 01.3 pipeline.
// Fails (exit code 1) if any playground file has trailing spaces or no final newline.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const dir = path.dirname(new URL(import.meta.url).pathname);
let problems = 0;

for (const name of readdirSync(dir)) {
  const text = readFileSync(path.join(dir, name), 'utf8');
  if (!text.endsWith('\n')) {
    console.log(`::error file=${path.relative(process.cwd(), path.join(dir, name))}::missing final newline`);
    problems++;
  }
  text.split('\n').forEach((line, i) => {
    if (/[ \t]+$/.test(line)) {
      console.log(`::error file=${path.relative(process.cwd(), path.join(dir, name))},line=${i + 1}::trailing whitespace`);
      problems++;
    }
  });
}

console.log(problems ? `${problems} problem(s) found` : 'Playground is clean.');
process.exit(problems ? 1 : 0);
