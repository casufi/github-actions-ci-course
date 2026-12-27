# Changing the course without breaking anyone's progress

This page is for whoever maintains the course template. Learners do not need it, except to know what the version in their `PROGRESS.md` means.

## Why there are rules

The progress bot rebuilds every learner's `PROGRESS.md` from scratch on each run, using the **current** `course/course.json` in that learner's copy. So when a learner brings a course update into their copy, their old merged PRs are scored again against the new registry:

- rename or remove task `03.2`, and every learner who merged a `[03.2]` PR loses those points;
- change its points from 35 to 30, and they all lose 5;
- make its check stricter, and nothing changes for them: a task check runs once, on the PR, and its result is kept in the PR's check run. Only new PRs meet the stricter check.

The rule that follows: **never change what was published; retire it and add something new.** The engine CI enforces it, so it does not depend on anyone remembering.

## What you may change freely

Raise the **patch** version (`1.0.0` → `1.0.1`) and add a line under it in [`CHANGELOG.md`](../CHANGELOG.md):

- wording of a module README, task text, hints, explanations, links;
- a task or module title in `course.json`;
- a fix to a task check that does not change what the task asks for;
- engine fixes that do not change scoring.

Raise the **minor** version (`1.0.0` → `1.1.0`) for:

- a new task in a module that has fewer than 4 active tasks, or a new module, with ids never used before;
- retiring a task or a module (below);
- a new or stricter CI hygiene rule. Hygiene runs over all of a learner's workflows, so it can stop their next PR even though the old ones passed: the CHANGELOG entry says which workflows it may report and what to do. Make sure that no task asks for what the rule forbids.

## Writing a task and its check

A learner may start a task a day after reading the module, so a task must make sense on its own:

- **Every requirement the check enforces is in the task text.** If the check looks for a key, a flag, a file path, an expression or a job id, the task names it. A hint may explain how, but never be the only place a requirement appears.
- **The check's messages use the task's words.** If the task says `$GITHUB_STEP_SUMMARY`, the message says `$GITHUB_STEP_SUMMARY` too, not only "the job summary".
- **Name what comes from earlier and link back.** When a task relies on something taught before (the job summary, step outputs, `GH_TOKEN`, an App token), name it in the task and link to the section that explains it, for example `([module 01, section 8](../01-workflow-basics/README.md#8-reading-logs-and-debugging))`. Do not explain it again.
- **List the actions.** `course/lib/task-actions.mjs` says which actions each job of a task's workflow may use (hygiene rule `no-extra-actions`). Name each of them in the task text, alternatives included, and add a new workflow to the list; `npm test` compares the two.
- **Accept equivalent forms.** Where a value may sit in a step's or the job's `env:`, the check accepts both.

## Changing a task in substance: retire and replace

A task "changes in substance" when a learner who completed the old version would not pass the new one, or when its points or difficulty change. Then:

1. Leave the old task in `course.json` and add `"status": "retired"` to it. Keep its id, points and difficulty as they are.
2. Add a new task with a **new id** in the same module, for example `03.5`, with `"replaces": "03.2"`.
3. Add `course/checks/03.5.test.mjs`. Keep `03.2.test.mjs` (old runs reference it; deleting it changes nothing for scoring, but keep the history readable).
4. In the module README, describe `03.5` and add a one-line note that `03.2` was retired and why.
5. If a level in `course.json` lists `03.2` under `tasks`, point it at `03.5`.

```json
{ "id": "03.2", "title": "Fix a script injection", "difficulty": "hard", "points": 35, "status": "retired" },
{ "id": "03.5", "title": "Fix a script injection in a composite action", "difficulty": "hard", "points": 35, "replaces": "03.2" }
```

What learners then see:

| Learner | In `PROGRESS.md` | course-check |
| --- | --- | --- |
| Merged `[03.2]` before the update | `03.5 ✅ Done as 03.2 (retired)`, with the points of 03.2. The module stays complete. | — |
| Has not done it yet | `03.5 ⬜ To do`; `03.2` is not listed | A new `[03.2]` PR fails: "Task 03.2 is retired … Do 03.5 instead." |
| Did both | Points counted once, from `03.5` | — |

A task retired **without** a replacement keeps the points of those who completed it and shows as `Done (retired task)`; it no longer counts towards the course maximum.

## Retiring a whole module

Add `"status": "retired"` to the module (its tasks become retired with it) and, if a new module takes its place, `"replacedBy": "09"`. Give the new module's tasks `replaces` where a new task takes over an old one. Levels must not require a retired module.

List the new module in `course.json` right after the module it replaces, not at the end. The order of `modules` is the learning order: `PROGRESS.md` follows it, and the CI hygiene rules a learner must meet are those of every module up to the current one in that order. A module `09` placed after `02` gets the rules of modules 01–02, not those of 01–08.

## Quiz questions

Quiz scores are recomputed from the bank (`course/quiz/NN.json`) every time, so the same rule applies to questions:

- you may fix a question's `text`, `explain`, `section` and `docs` freely (patch version);
- its `id`, `options` and `correct` keys never change. To change them, add `"status": "retired"` to the question (it stays in the bank, so old answers still score, but nobody gets it any more) and add a new question with a new id (minor version);
- new questions can be added at any time; keep at least `pick` active questions.

To compute the `correct` key of an option: `node -e "import('./course/lib/quiz.mjs').then(q => console.log(q.optionKey('03-fork-token', 'read-only')))"`.

## What the engine CI checks

The **Course engine** workflow runs `npm run compat` on every pull request into `main`. It compares `course.json` with the version on `main` and fails when:

- a task or module disappeared, moved to another module, or changed points or difficulty;
- a retired task or module became active again, or a `replaces` changed;
- `quizMaxScore` changed;
- a quiz question disappeared, or its options or correct keys changed, or a retired question became active again;
- `course.json` or a quiz bank changed but `version` did not go up, or went down;
- a task, module or quiz question was added or retired with only a patch version (it needs at least a minor one);
- `CHANGELOG.md` has no `## [x.y.z]` section for the current version;
- the registry is inconsistent: duplicate ids, `replaces` pointing at an active task, a module with fewer than 2 or more than 4 active tasks, a level that requires something retired;
- a file violates the single-branch ownership rules in `course.json` (`ownership` and `seedUpdates`, below).

The workflow has no `paths:` filter, so it runs on every PR and push to `main`.

`npm test` also checks that facts kept in several files agree (`course/tests/consistency.test.mjs`): module and task titles, points and stars in `course.json`, the module READMEs, the README table and the check files, and the module and task numbers in the course workflows' comments.

Run both locally before opening the PR: `npm test && npm run compat`. To compare with `main` as CI does:

```bash
git fetch origin main
BASE_REF=origin/main npm run compat
```

## File ownership: one branch per path

A sync merge (`main` → `results`) conflicts only when both branches edited the same path. Every tracked path in `course.json` (`ownership`) therefore belongs to one side:

| Class | Owner | Paths (summary) | Rule |
| --- | --- | --- | --- |
| `course` | `main` only | `README.md`, `CHANGELOG.md`, `docs/**`, `course/**`, `.github/workflows/course-*.yml`, `modules/*/README.md`, `modules/*/vulnerable/**`, `modules/*/playground/README.md`, root config files | May be changed freely on `main`; blocked in task PRs (`integrity.mjs`) and excluded from `npm run reset`. |
| `generated` | `results` bot / scripts | `PROGRESS.md`, `progress/**` | Frozen stubs on `main` (never modified or deleted after 1.6.0). `PROGRESS.md` is a fact-free stub; `npm run progress` prints a preview to stdout instead of overwriting it. |
| `seed` | frozen after publish | `.github/actionlint.yaml`, `modules/*/playground/**` (except `README.md`) | Learners edit these on `results` (e.g. `NOTES.md`, `actionlint.yaml`). Do not edit or delete them on `main`; add a new file instead, or use `seedUpdates` below. |
| `student` | `results` only | `.github/workflows/m*.yml`, `.github/workflows/actions.lock`, `.github/actions/**`, `.github/dependabot.yml`, `.github/CODEOWNERS`, `CODEOWNERS`, `.github/pull_request_template.md` | Must never appear in `main`. |

Classification checks classes in order (`course`, `generated`, `seed`, `student`), so `modules/*/playground/README.md` is `course` while the rest of `playground/` is `seed`.

course-check reads the same list: `integrity.mjs` blocks every `course` and `generated` path in a task PR, and `course/tests/integrity.test.mjs` checks that the two agree for every tracked file. A published path keeps its class. `npm run compat` checks each change against the base branch's `ownership` as well as the PR's, so a PR can't loosen a rule and use it at once, and it reports a tracked path or an `ownership` pattern that the PR moves out of `generated`, `seed` or `student` (`student` files are never in main, so each pattern is checked with an example path). To give a file a new owner, add a new path instead.

**Exception for a real seed bug (`seedUpdates`).** If an existing `seed` file truly must be patched on `main`, add an entry to `seedUpdates` in `course/course.json` and mention the exact path in `CHANGELOG.md` under the same version:

```json
"seedUpdates": [
  { "path": "modules/01-workflow-basics/playground/lint.mjs", "version": "1.6.1", "reason": "Fix path handling on Windows" }
]
```

`npm run compat` allows modifying or deleting a `seed` file only when `seedUpdates` has an entry matching the current `course.json` version **and** that version's `CHANGELOG.md` section names the path.

## When you change a fact

A fact usually lives in more than one place: a module README, the root README, `course.json` (titles, reset notes), a quiz question's options and `explain`, workflow comments, `REVIEW.md` and `AGENTS.md`, and the messages of `course/scripts`. Before you open the PR, search the whole repository for the old wording and its key terms (`git grep -n -i "<term>"`), and fix every hit or keep it on purpose. If a quiz option marked correct (or wrong) is no longer exactly true, the option cannot be edited: retire the question and add a new one.

## A deliberate breaking change

If a change that alters earned points is ever truly needed, it is a decision of the course author, not a side effect. Raise the **major** version (`2.0.0`): the check then reports the breaking changes instead of failing, and the CHANGELOG entry for that version must say what changes for learners and what they should do.
