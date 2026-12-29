# Course changelog

Changes to the course itself: modules, tasks, points, levels and the grading engine. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the version is `version` in [`course/course.json`](course/course.json).

How to version a course change (details in [docs/changing-the-course.md](docs/changing-the-course.md)):

- **Patch** (1.0.**1**): wording, hints, explanations, typo and check fixes that do not change what a task asks for.
- **Minor** (1.**1**.0): new tasks, modules or quiz questions; retiring and replacing a task.
- **Major** (**2**.0.0): a change that can alter points learners already earned. Only by the author's decision, with a migration note here.

Your copy shows the version it is on in `PROGRESS.md`. To see what changed since then, read the entries above that version.

## [Unreleased]

## [1.8.0] - 2026-12-27

> **After the update:** the new rule checks the workflows of all tasks, so your next task or quiz PR may fail on a workflow that passed before. The message names the job and the action; delete that step. The likely one is the checkout in `m01-hello.yml`, which task 01.1 used to ask for. Points already earned stay.

### Added

- CI hygiene rule `no-extra-actions`, from module 01 on: in a task's workflow, each job uses only the actions the task names, plus `actions/setup-node` where the job runs `node` or `npm`. The list per workflow and job is in `course/lib/task-actions.mjs`. Module 01, section 9 explains the rule, and the tasks of every module link to it.

### Changed

- Task 01.1 no longer asks for a checkout: its job reads no file of the repository. Task 03.1 names the workflows that need no `contents: read`.
- Tasks 08.3 and 08.4 name `actions/create-github-app-token@v3`, and 08.4 says when to install the dependencies.
- Tasks 03.3 and 08.1 say that the comment may be posted with `gh` or with `actions/github-script`.
- Examples in module 01, section 2 and module 02, section 1 use what they check out or install.

## [1.7.0] - 2026-12-27

### Fixed

- Module 02 (task 02.1) and module 03 (task 03.4): `gh secret set` and `gh variable set` now name your copy with `--repo`. Both ignore `gh repo set-default`: with an `upstream` remote, `gh variable set` addressed the original course, and `gh secret set` asked for the repository or stopped with an error. README, step 1, explains it.
- Module 05, task 05.1: the optional experiment says to create the `ci` label first; `gh pr edit --add-label ci` fails when the label does not exist.
- README, step 1: the exact GitHub CLI version (2.107.0) that can create a SHA-256 repository.

### Changed

- Quiz 03: question `03-env-files` is retired and replaced by `03-env-injection`. Its correct answer named `NODE_OPTIONS`, which GitHub refuses in `$GITHUB_ENV`; the new one names `BASH_ENV`. Answers already given keep their points.

### Added

- README, steps 1, 2 and 4: how to create the repository, change the default branch and protect `main` in the web UI. Module 08, section 6: how to create the release by hand on GitHub.
- README, step 1: `setopt interactivecomments` for zsh, where a `# comment` after a command otherwise breaks it.

## [1.6.7] - 2026-12-27

### Added

- Module 03, section 2: a subsection "Which actions may run: Actions permissions": what each option of the repository setting allows, that it checks only `uses:` and does not stop a hostile pull request (and what does), and a recommended, ungraded choice for your copy of the course.
- Module 07, section 6: how that setting treats workflows in the lockfile (locked commits satisfy the SHA option; allowlist entries need `@*`, not a tag).
- Tasks 03.1 and 03.3: a recommended, ungraded step, `persist-credentials: false` on `actions/checkout` in your workflows from modules 01 and 02 and in `m03-pr-tests.yml`.
- Module 02, section 3: a subsection "Several lines in one output" introduces the `name<<MARKER` format, which module 03 and task 07.3 use.

### Changed

- Module 03, "Environment files are an injection point too": a complete example with the attacker's commit message, the resulting `$GITHUB_OUTPUT` file, the fix, simpler alternatives, and where the topic returns in the course.

### Fixed

- Module 03: the `$GITHUB_ENV` example used `NODE_OPTIONS`, which GitHub refuses there; it is now `BASH_ENV`. The explanation of quiz question `03-env-files` says so too.

## [1.6.6] - 2026-12-21

### Changed

- Module 02, section 1: what `github.ref` holds (`refs/heads/main`, `refs/tags/...`, `refs/pull/<N>/merge`) and `github.ref_name`; the context availability note now gives an example and the reason for each case (`secrets` in `if:`, `steps` in `runs-on:`).
- Module 02, "Operators and functions": an example of a case-insensitive comparison with `github.ref`. Section 2: `if: !cancelled()` is named as broken, and quoting is shown as the second way to fix it.
- Quiz 02: clearer text for `02-context-where` (what "steps in a job's runs-on:" means), `02-string-compare` (gives the value of `github.ref` on `main`) and `02-if-bang` (what "written correctly" means), with matching explanations. Options and answers are unchanged.
- Facts that quiz questions of other modules rely on, now stated where the question's section points: module 01, quotes and `toJSON` around `${{ }}` in `run:` do not prevent injection, and `github.run_id` in a concurrency group cancels nothing; module 03, the Workflow permissions setting does not decide secrets, and running only a linter over PR code is still a pwn request; module 05, why `exec` is dangerous and `execFile` is not; module 06, your own push gets a bot-blocked check running, re-running the old check does not; module 08, how SemVer resets the lower parts of a version.
- Links to the official documentation for each of these additions: the `github` context (`github.ref`, `github.run_id`), script injections, secrets, Node.js `exec` and `execFile`, re-running workflows, and the SemVer rules.

## [1.6.5] - 2026-12-21

### Added

- Module 01, section 2: a subsection "Actions: `uses` and `with`": a step is either `uses` or `run`, a job may have several `uses` steps in a row, `with:` passes inputs, and where to find an action's inputs and outputs (its README and `action.yml`).
- Module 04, section 1: what `actions/setup-node` does, a table of the inputs and outputs the course uses, and its `action.yml`. Task 02.3, the first task with setup-node, links to it.
- Module 02, section 1: a subsection "Expressions in `with:` and other keys": `${{ ... }}` as the value of an action's input, `name`, `runs-on`, `env:`, which contexts each key allows, and why `with:` is safe for event text while `run:` is not. Section 5 says each cell reads its values with `matrix.*`; task 02.3 names `with: node-version: ${{ matrix.node }}` and links to both.
- Module 01, "Actions: `uses` and `with`": setup-node's main inputs (`node-version`, `node-version-file`, `cache`) with a link to its README, and that an input's value can be an expression.
- course-check: each failed check of a task becomes an annotation titled with the task and the check, and the job summary lists the failed checks with a link to the task text.

### Changed

- All tasks, modules 01–08: every requirement a check enforces is now named in the task text, and a task names what it uses from an earlier module with a link back to that section instead of relying on memory. Examples: 02.2 says `$GITHUB_STEP_SUMMARY` and the full `package.json` path; 03.1 names `--edit-last`, `--create-if-none` and `GH_TOKEN`; 04.1 names `working-directory`; 04.2 the `node:` prefix; 05.2 the three API headers and `pull-requests: read`; 06.1 the fork `if`, `ref: ${{ github.head_ref }}` and the `git diff --quiet` test; 08.3 the commit step's `if:` on `steps.<id>.outputs.changed`.
- Task checks: messages use the task's words (02.2 and 05.1 name `$GITHUB_STEP_SUMMARY`; 01.2 and 03.4 assertions that had no message now say what is expected). Checks 05.3, 06.4, 08.1, 08.3 and 08.4 also accept the value in the job's `env:`, not only the step's. Nothing that passed before fails now.
- docs/changing-the-course.md: a section "Writing a task and its check" with these rules.

## [1.6.4] - 2026-12-20

### Changed

- Module 02, section 3: `$GITHUB_OUTPUT` and `$GITHUB_ENV` reach only later steps of the same job; an expression cannot read a shell variable (`${{ $VERSION }}` is an error); for a value, the only way between jobs is step output, job `outputs:`, `needs.<job>.outputs` (files go as artifacts).
- Task 02.2: `short_sha` is now the short SHA that git chooses (`git rev-parse --short HEAD`, the job has a checkout) instead of exactly 7 characters; Hint 2 explains both ways. The check never counted the characters.
- Task 02.2: the `$GITHUB_ENV` bullet says it is practice inside `prepare` only and that the values reach `report` as job outputs.

## [1.6.3] - 2026-12-20

### Added

- Module 01, section 2: a subsection "A step's `name` and `id`": both optional, what each is for, the default label without a name, the rules for an `id` (characters, unique within the job ignoring case), and when to add each.
- Module 06, section 3: a sidebar "Real-world pattern: one repository writes to another": an App token limited with `repositories:` and `permission-contents`, `actions/checkout` with `repository:` and `path:`, and what to think about (installing the App, workflows the push starts, a protected target branch, who owns the field). No new task.
- Module 02, section 3: a subsection "Reading a value from a file": `node -p` and `jq` on a checked-out file, paths relative to the working directory, assigning to a variable before writing `$GITHUB_OUTPUT` so that a failure stops the step, and `undefined`/`null` for a missing field. Task 02.2 Hint 1 points to it.
- Module 01, section 2: a subsection "When a job needs `actions/checkout`": every job starts with an empty working directory, checkout is needed only when a step reads or runs a repository file, contexts, secrets, variables, `echo`, the job summary and the preinstalled tools work without it, and checkout is per job.

### Changed

- Tasks say whether a job needs a checkout where it was not stated: 01.2 and 02.1 and the `report` job of 02.2 need none; both jobs of 01.3, and the workflows of 02.3, 03.3 (tests), 04.2, 04.3, 05.1, 05.2, 05.3 and 08.1 check out.

## [1.6.2] - 2026-12-20

### Added

- Module 01: a subsection "Testing what happens after the merge" after "How to submit a task". It lists what runs only after the merge or only from the default branch (`push` to `results`, `pull_request` `closed`, `workflow_run`, `workflow_dispatch`, `schedule`, Dependabot, CODEOWNERS), shows how to see the push path before the merge by adding `'task/**'` to the `push` filter for a while and how to find the push run in the Actions tab (the **Event** filter, `Commit ... pushed by` versus `Pull request #N`, `gh run list --event push`), and what to do when an after-merge run fails (Re-run jobs replays the same file, `gh workflow run --ref`, a pending task is checked again on the next PR that names it).
- Hints on testing before or right after the merge: 01.3 Hint 4 (the push run and the PR run share a concurrency group), 02.1 Hint 3 (the push path) and Hint 4 (make a step fail on purpose to see the `failure()` step run), 03.3 Hint 3 (finding `workflow_run` runs, re-running the tests workflow to try a fix), 03.4 Hint 4 (check the App token by running Course progress by hand), 06.4 Hint 3, 07.3 Hint 4 (Dependabot jobs, CODEOWNERS errors before the merge), 08.3 Hint 3 and 08.4 Hint 3 (run the scripts locally on a copy of the changelog; a release run that failed halfway).

### Changed

- Experiments that course-check does not grade are marked **Try it (optional ...)** in tasks 01.3, 02.1, 04.1, 04.2 and 05.1. In 02.1 it now says how to print the secret (`echo "$DEMO_TOKEN"` in the gated step, removed afterwards) and what to compare.
- Task 02.2: the second job is now called `report` instead of `use`, which reads like the `uses:` keyword, and the task names both job ids up front. The check accepts `report` and, for workflows written before 1.6.2, `use`. Section 3's example and practice question 4 use `report` too.
- Task 02.1: the `GREETING` bullet now says that the variable and its fallback go into `env`, which is where the check has always looked for them.
- Task 01.1 Hint 3 and task 01.2 point to the new subsection; README rule 5 of "How points are credited" says how a pending task gets credited after a fix.

## [1.6.1] - 2026-12-19

### Added

- Module 01, section 2: a subsection on reading the YAML of a workflow: maps and lists, what the `-` in `steps:` means (a new step), that all keys of one step start at the column of its first key and their order does not matter, the usual key order, four common indentation mistakes with the actionlint message for each, and how the editor's breadcrumb shows which step a key belongs to. The YAML traps box moved into it.

### Changed

- Quiz 01: the question `01-yaml-traps` links to the new subsection.

## [1.6.0] - 2026-12-19

> **Migration note (copies from 1.5.0 or older):** `PROGRESS.md` on `main` is now a short permanent stub, so if the progress bot already updated `PROGRESS.md` on your `results` branch, PR 2 (`course-sync` → `results`) will have a one-time conflict in `PROGRESS.md`. A copy older than 1.4.3 can also conflict in playground files you edited (`modules/*/playground/`), because 1.4.3 re-indented them with tabs. Keep the `results` version of every conflicted file: click **Resolve conflicts** on the PR on GitHub, or run `git fetch origin && git switch -C course-sync origin/course-sync && git merge origin/results`, then `git checkout origin/results -- <file>` for each file that `git status` lists as conflicted, then `git commit --no-edit && git push origin course-sync`. Never push directly to `results`.

### Added

- `course.json`: `ownership` defines four single-owner path classes (`course`, `generated`, `seed`, `student`) and `seedUpdates` records explicit exceptions for editing an existing seed file. `npm run compat` enforces these rules on every PR to `main` (and `course-engine.yml` no longer filters by `paths:`).
- `npm run update` and `npm run update:check` pre-check Step 2 (`course-sync` → `results`) with `git merge-tree` (Git 2.38+), print any predicted conflicting files and safe PR-based resolution steps, and put those instructions in the PR 2 description.
- `docs/changing-the-course.md`: documents the ownership classes, priority rules and `seedUpdates`.
- course-check (`integrity.mjs`) reads `ownership`: a task PR may not change any `course` or `generated` path, root config files such as `.gitignore` and `.editorconfig` included. A test keeps the two in agreement for every tracked file.
- `npm run compat` checks each change against the base branch's `ownership` as well as the PR's, and reports a tracked path or an `ownership` pattern that the PR moves out of `generated`, `seed` or `student`.
- `biome.json`: the course's Biome settings: single quotes, semicolons, trailing commas, parentheses around arrow parameters, a 120-character line width, and files ignored by `.gitignore` left alone. Indentation comes from `.editorconfig`.

### Changed

- `PROGRESS.md` on `main` is now a frozen fact-free stub (never rewritten on future course updates). `npm run progress` previews the table on stdout instead of overwriting `PROGRESS.md`.
- `modules/*/playground/README.md` is now a `course` file: blocked in task PRs (`integrity.mjs`) and excluded from `npm run reset` (`reset.mjs`), while `NOTES.md` and `.github/actionlint.yaml` stay `seed` files that learners can edit.
- `README.md`, `AGENTS.md` and `REVIEW.md` note the `PROGRESS.md` stub, conflict-resolution command and ownership rules.
- The manual update (README, Course updates) pushes `course-sync` with `--force`: after a resolved conflict that temporary branch holds a merge commit that `main` doesn't have.

## [1.5.0] - 2026-12-19

### Changed

- Quiz 07: the question `07-dependabot` is retired. Its option "Its PRs run with a read-only GITHUB_TOKEN and without repository secrets" became too absolute after 1.4.10. The new question `07-dependabot-prs` says "by default" and "only Dependabot secrets". Answers given to the old question keep their score.
- `course.json`: module and task titles now match the module READMEs, which is what `PROGRESS.md` shows: module 07 "Organizing CI", module 08 "Capstone, a changelog system", and tasks 03.3, 06.3, 06.4 and 08.1–08.4.
- Course engine tests now fail when a module or task title, points or stars differ between `course.json`, the module README, the README table and the check file, or when a course workflow comment points to the wrong module or a task that does not exist.
- `docs/changing-the-course.md`: a new section, "When you change a fact", says to search the whole repository for every copy of a fact and fix them all in the same PR.

### Fixed

- `course.json`, module 06 reset note: the GitHub App, its variable and its secret come from 03.4, not 06.4.
- `course-check.yml` comment: module 06 takes apart `course-progress.yml`, not this file; task 03.4 makes the check required.
- `course-engine.yml`: cancels outdated runs on pull requests only, so every push to `main` is tested, as module 01 teaches.
- `course-progress.yml` comment: a release you publish yourself also starts the progress bot, not only one made with an App token.
- Module 07: Dependabot adds a colon after a prefix that ends in a letter, a digit, `)` or `]`, not only a bracket.
- `REVIEW.md` and `AGENTS.md` list the `[NN.reset]` tag; `npm run reset` names the old `progress/selftests.json` file it clears.

## [1.4.10] - 2026-12-19

### Fixed

- Module 02: variables (`vars`) are empty in workflows triggered by a fork PR, like secrets (the table said "Available").
- Modules 03 and 06, quiz 03-persist-credentials: since `actions/checkout@v6` the persisted token is in a credentials file under `$RUNNER_TEMP` that the git config points to, not in `.git/config` itself.
- Module 07: workflows on Dependabot PRs can get more than a read-only `GITHUB_TOKEN` through `permissions:`, and they receive Dependabot secrets.
- Module 07: the ten-level limit for nested reusable workflows counts the top-level caller; one workflow file can use at most 50 unique reusable workflows.
- Module 03: the `GITHUB_TOKEN` 24-hour maximum, next to the 6-hour job limit on GitHub-hosted runners.

### Changed

- Module 06, section 7, and quiz 04-cache-poisoning: why the progress bot restores no cache, including the automatic npm cache.
- Quiz 01-schedule: schedules use UTC unless they set `timezone:`.

## [1.4.9] - 2026-12-19

### Fixed

- Module 01: `pull_request_target` runs on the default branch (workflow file and commit) since December 8, 2025, whatever branch the PR targets (1.4.7 said the base branch).
- Modules 01 and 03: `pull_request_target` is blocked by default in public repositories since December 2, 2026, unless an Actions event policy allows it.
- Module 01: `schedule` runs in UTC unless the new `timezone:` key names an IANA time zone (it said always UTC).
- Modules 04 and 08: `package-manager-cache: false` only switches off setup-node's automatic npm cache (when `package.json` names npm in `packageManager`); a job that must not restore a cache also sets no `cache:`.
- Module 01: **Re-run failed jobs** also reruns the jobs that depend on them; practice question 2 points to section 2 for `$GITHUB_ENV`.

### Changed

- Module 02 lists all comparison operators. Module 03: the checkout guard also applies to older major versions. Module 05 names the newest REST API version and how long `2022-11-28` is supported. README: the module 07 title and where the GitHub App comes from.

## [1.4.8] - 2026-12-19

### Added

- Module 01, section 2: a subsection on what the steps of a job share (the working directory and its files, not the shell) and how to pass variables, values and files on, with a table for steps and jobs; when to use one step or several; what YAML `|` and `>` do in `run:`; why a multi-line script needs no `&&` (`bash -e`); and the pipeline trap (`set -o pipefail`, `shell: bash`).

### Fixed

- Module 07, 07.2 Hint 1: a step with no `shell:` runs `bash -e`, without `pipefail` (it said runners always use `-eo pipefail`).
- Module 01, section 1: `needs` is in section 5 and artifacts are in module 04 (it pointed to module 02 for both).

## [1.4.7] - 2026-12-18

### Fixed

- Module 08: a release whose `gh release create` failed is finished by hand from the existing tag; re-running the workflow does not work (it said re-running was safe).
- Module 07: a reusable workflow that asks for more permissions than the calling job gives fails to start; it is not quietly reduced. Practice question 3 is corrected.
- Modules 03 and 06: a `GITHUB_TOKEN` push to a PR branch creates `pull_request` runs that wait for **Approve workflows to run**; they are not missing. 06.1 mentions both ways to start them. Quiz explanations in 03 and 06 match.
- Module 02: the draft experiment in 02.1 works (a draft plus a new commit), and the text warns that a workflow skipping drafts needs `ready_for_review` in its `types`, or a draft can be merged untested.
- Modules 07 and 08: after deleting a workflow, rebuild `actions.lock` (`rm` and run the tool again); a run with file paths does not prune deleted workflows.
- Module 03: 03.3 runs the tests in their own step and records the result with `if: ${{ !cancelled() }}`, so failing tests turn the run red and still get their comment.
- Module 08: the marker lookup keeps one id (`head -n 1`) when `--paginate` prints one per page.
- Progress bot: the tasks of the PR that started the run share one 4-minute wait (a whole `[08]` PR waited up to 8 minutes), and 08.4 is not waited for at all: its release is made after the merge, and publishing it starts the bot again.

### Changed

- Module 02: what `head.sha` is and what reaches the base branch for each merge method.
- Module 04: why a post-merge `pull_request` `closed` run may restore the PR's caches.
- Module 06: why `paths` does not stop a bot on `pull_request`; `git diff --quiet` and `commit -a` ignore new files; the concurrency table's timing and the `queue: max` limit of 100.
- Module 01: the runner is a virtual machine; `pull_request_target` checks out the base branch by default; the `concurrency` expressions are explained briefly.
- Module 05: `gh pr view --json files` stops at 100 files. README: the `LESS=-R` explanation and the token paragraph are corrected.

## [1.4.6] - 2026-12-17

### Fixed

- 06.4, 08.3 and 08.4 no longer stay pending in `PROGRESS.md` when the learner's bot finishes after the progress bot. For the PR that started the run, the progress bot now retries the post-merge check every 20 seconds for up to 4 minutes (`POST_MERGE_WAIT_SECONDS`), and `course-progress.yml` also runs when a release is published.

### Changed

- README rule 5, 06.4, 08.3 and 08.4 say how to run the progress bot by hand if a task is still pending. Module 06 explains the new `release` trigger.

## [1.4.5] - 2026-12-17

### Fixed

- Module 08 playground README: the import path of the module 05 validator is `../../../05-reading-pr-data/...` from `src/` and `scripts/` (it said `../../`), and the push helper is run from the repository root.
- Module 05 quiz section: removed the outdated note that you must make the quiz PR's description pass your validator; `npm run quiz` writes a valid one.
- Module 01 playground `lint.mjs` finds its folder with `import.meta.dirname`, so it also works in paths with spaces and on Windows.

### Changed

- 03.2 checks the PR title for `"` and `$(` in every PR that names it, `[03]` included; module 03 and README rule 7 now say so.
- 03.3: the comment workflow's `if` should check the event; checking only for a successful run would drop the "failed" comment. The tests workflow records `failed` instead of failing.
- 04.2 and 04.3 spell out their `paths:` filter instead of "as in 04.1"; 04.3 has a hint on coverage when tests import through `index.mjs`.
- 07: the two "Run it again" bullets are one. 08.1 Hint 2 covers both ways to post the comment.
- README: the quiz paragraph and the levels table have their own headings, "Quizzes" and "Levels".

## [1.4.4] - 2026-12-17

### Changed

- Module 02, section 5: the matrix example makes 3 jobs (1 OS × 2 Node.js versions, plus 1 from `include`), not 4 as the text said. The text now counts them and explains when `include` adds a combination and when it extends one.

## [1.4.3] - 2026-12-17

### Changed

- JavaScript and JSON files are indented with tabs, as `.editorconfig` says (YAML and Markdown keep spaces; `package-lock.json` files stay as npm writes them). Only leading indentation changed: no code, text or check behaves differently. If you changed a playground file in your copy, the course-sync PR may show a conflict on it; keep your version, or resolve it with `git merge -X ignore-space-change`.

## [1.4.2] - 2026-12-17

### Added

- `.editorconfig`: UTF-8, LF line endings, tab indentation shown 2 wide (spaces in YAML and Markdown), a final newline and no trailing spaces, lines up to 120 characters. JetBrains IDEs read it on their own; in VS Code install the [EditorConfig for VS Code](https://marketplace.visualstudio.com/items?itemName=EditorConfig.EditorConfig) extension. Existing files keep their spaces until you format them. Nothing a task asks for or checks has changed.

## [1.4.1] - 2026-12-17

### Changed

- `.gitignore` now ignores editor and OS files: JetBrains/WebStorm (`.idea/`, `*.iml`), VS Code (`.vscode/`, `*.code-workspace`), Vim/Emacs swap files, `.DS_Store`, `Thumbs.db`, and local `.env` files. If you already committed `.idea/` or `.vscode/` in your copy, untrack them once: `git rm -r --cached .idea .vscode`, then commit.

## [1.4.0] - 2026-12-17

### Added

- `npm run update:check` shows what changed in the course template since your copy took it: the new course version, the template PRs behind it, the matching CHANGELOG entries and the changed files. `npm run update:check -- <file>` shows one file's full diff.
- `npm run update` does the next step of a course update: it opens PR 1 (`course-update` → `main`), and after you merge it, PR 2 (`course-sync` → `results`). It works from any branch, a task branch included, and never touches your working tree. README: [Course updates](README.md#course-updates) now uses these commands; the manual steps are kept below them.

## [1.3.2] - 2026-12-17

### Changed

- Module READMEs, clarity pass from a beginner's view. Nothing a task asks for or checks has changed; the texts now say it plainly:
  - full paths where a task said "the playground" or "the workflow file", and the trigger events for workflows whose task did not name them (04.2, 04.3, 05.2, 06.3);
  - 05.1: listing `types:` replaces the default types, so `opened`, `synchronize` and `reopened` must be listed too;
  - 03.4: where to create the App, how to store its Client ID and private key with `gh`, and where the ruleset form is;
  - 08: the correct import path for the module 05 validator (`../../../05-reading-pr-data/...` from `playground/src/`);
  - long one-line task specs (07.1, 08.1, 08.3, 08.4) split into bullet lists, and jargon such as "cell", "detached HEAD", "onboarded" and "environment files" explained where it first appears.

## [1.3.1] - 2026-12-17

### Changed

- Module 01 quiz: the `pull_request_target` question now describes its scenario (the workflow is already on the default branch, and a fork's PR changes it). Same options and answer.
- Module READMEs: how to submit tasks and quizzes, exact test commands for 02.3 and 03.3, and other practical steps (PRs #34, #35).

## [1.3.0] - 2026-12-17

### Added

- One PR can be for several tasks of a module (`[01.1, 01.3] ...`) or for a whole module (`[01] ...`). course-check runs the checks of every task named and is green only if all pass; after the merge each task is credited on its own. One task per PR (`[01.1] ...`) works as before.
- README: [How points are credited](README.md#how-points-are-credited) lists the rules in one place.

## [1.2.2] - 2026-12-16

### Fixed

- Quiz points of a module that later becomes retired are kept, like task points.
- `[all.reset]` also clears the score of retired modules, so starting over starts from 0.
- The PRs that `npm run quiz` and `npm run reset` open, and the course update PRs in the README, have `## Summary` and `## Changelog` sections, so your module 05/08 description check passes on them.
- Course maintenance: `npm run compat` now requires a new version when only a quiz bank changed, a minor version (not a patch) for added or retired tasks, modules and questions, and accepts breaking quiz changes in a major version. The Course engine also runs when a module README changes, because quiz questions link to its headings.
- CI hygiene rules follow the module order in `course.json`, so a replacement module gets the rules of the module it replaces.

## [1.2.1] - 2026-12-16

### Changed

- This changelog moved from `course/CHANGELOG.md` to `CHANGELOG.md` in the repository root, and the README links to it near the top.

## [1.2.0] - 2026-12-15

### Added

- Module quizzes: `npm run quiz -- 03` asks 8 questions picked from a bank of 12 (`course/quiz/03.json`), some with more than one correct option, shows a review with explanations and links, and opens a `[03.quiz]` PR with your answers. course-check and the progress bot compute the score; the best score of a module counts.

### Changed

- Quizzes are optional bonus points: no level requires a quiz score any more.
- The self-test questions in the module READMEs are now "Practice questions", without points; each module ends with a "Quiz" section instead of "Record your score". Scores already in `progress/selftests.json` still count, marked "self-assessed", until you take that module's quiz.

## [1.1.0] - 2026-12-15

### Added

- Redoing a module with a clean score: `npm run reset -- 03` (or `all`) opens a `[03.reset]` PR that puts the module's files back as the course ships them and clears its self-test score. After the merge the module's tasks are To do again; earlier attempts are listed under "Redone modules" in `PROGRESS.md`.
- `reset` in `course.json`: extra paths (modules 07 and 08) and notes a reset shows.

### Changed

- The progress bot replays merged PRs in merge order (it used creation order).

## [1.0.0] - 2026-12-15

### Added

- Course versioning: `version` in `course.json`, this changelog, and the version in `PROGRESS.md`.
- Retiring tasks and modules (`"status": "retired"`, `replaces`, `replacedBy`). A retired task keeps the points of those who completed it; course-check rejects new PRs for it.
- Engine CI check that a course PR does not remove, renumber or re-score existing tasks.
