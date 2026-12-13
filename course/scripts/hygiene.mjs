// Step 4 of course-check: apply the CI hygiene rules that are active for this module.
import { annotate, summary } from '../lib/actions.mjs';
import { activeRules, checkHygiene } from '../lib/hygiene.mjs';
import { listWorkflowFiles } from '../lib/workflows.mjs';

const moduleId = process.env.MODULE;
const findings = checkHygiene(listWorkflowFiles(), moduleId);

for (const f of findings) annotate('error', f.message, { file: f.file, title: `Hygiene: ${f.rule}` });

const rules = activeRules(moduleId)
  .map((r) => `- \`${r.id}\`: ${r.description} ([docs](${r.docs}))`)
  .join('\n');
summary(
  findings.length
    ? `### ❌ CI hygiene\n\n${findings.map((f) => `- \`${f.file}\`: ${f.message}`).join('\n')}\n\nActive rules:\n${rules}`
    : `### ✅ CI hygiene\n\nActive rules:\n${rules}`,
);
process.exit(findings.length ? 1 : 0);
