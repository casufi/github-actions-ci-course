// Course updates in a learner's copy: what is new in the template, and which step comes next.
// The command around it is course/scripts/update.mjs (npm run update:check, npm run update).
// Everything here is pure, so the decisions can be tested without git or GitHub.

export const TEMPLATE_REPO = 'casufi/github-actions-ci-course';
export const UPDATE_BRANCH = 'course-update'; // step 1: upstream/main -> PR into your main
export const SYNC_BRANCH = 'course-sync'; // step 2: your main -> PR into your results

// "owner/name" from a GitHub remote URL (https or ssh), or null.
export function repoFromUrl(url) {
  const m = String(url ?? '')
    .trim()
    .match(/github\.com[:/]+([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i);
  return m ? `${m[1]}/${m[2]}` : null;
}

// -1, 0 or 1 for two "x.y.z" versions; anything unparsable sorts first.
export function compareVersions(a, b) {
  const parse = (v) => (/^\d+\.\d+\.\d+$/.test(String(v)) ? String(v).split('.').map(Number) : [-1, -1, -1]);
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}

// The CHANGELOG.md sections of versions newer than `since`, newest first, as Markdown.
export function changelogSince(text, since) {
  const sections = [];
  let current = null;
  for (const line of String(text ?? '').replace(/\r\n/g, '\n').split('\n')) {
    const h = line.match(/^## \[(\d+\.\d+\.\d+)\]/);
    if (h) {
      current = { version: h[1], lines: [line] };
      sections.push(current);
    } else if (/^## /.test(line)) {
      current = null; // [Unreleased] and anything else that is not a version
    } else if (current) {
      current.lines.push(line);
    }
  }
  return sections
    .filter((s) => compareVersions(s.version, since) > 0)
    .map((s) => s.lines.join('\n').trimEnd())
    .join('\n\n');
}

// Which step comes next.
//   notInMain:    commits of the template's main that your main does not have yet
//   notInResults: commits of your main that your results does not have yet
//   pr1, pr2:     the URL of the open course-update / course-sync PR, or null
export function nextStep({ notInMain, notInResults, pr1 = null, pr2 = null }) {
  if (notInMain > 0) return pr1 ? { step: 1, action: 'wait', url: pr1 } : { step: 1, action: 'open' };
  if (notInResults > 0) return pr2 ? { step: 2, action: 'wait', url: pr2 } : { step: 2, action: 'open' };
  return { step: 0, action: 'done' };
}

// The PR bodies have "## Summary" and "## Changelog" so the module 05/08 description checks pass.
export function prBody(summary) {
  return ['## Summary', '', summary, '', '## Changelog', '', '- none'].join('\n');
}
