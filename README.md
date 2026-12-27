# GitHub Actions CI for JavaScript developers

A hands-on course that takes you from "I have never written a workflow" to building real CI automation on your own: a PR description check, a tested Node.js parser, a bot that adds every merged change to a changelog, and a release workflow.

It is written for developers who already know git and JavaScript/TypeScript well, so it spends no time on either and all of it on how CI works and how to do it safely.

## How the course works

- **Eight modules** in [`modules/`](modules/). Each has theory with links to the exact section of the official docs, 2 to 4 practical tasks, practice questions and an optional quiz for bonus points (`npm run quiz -- <module>`).
- **You take the course in your own copy** of this repository (see [Getting started](#getting-started)). This repository is the course template: it stays clean and is never used for solving tasks.
- **You submit tasks as pull requests** into the `results` branch of your copy: one task per PR, several tasks of a module, or a whole module in one PR (see [How points are credited](#how-points-are-credited)). A workflow called **course-check** grades it: it reads your workflow files, runs tests, and, where it matters, waits for your workflow to actually run and pass.
- **Each module has a `playground/` folder**: a small sample project (code, tests, sample data) that the module's workflows run on. In early modules you only point workflows at it; from module 04 on you also write code there. The **Playground** line at the top of each module says which. It is the only part of `modules/` you may change, so it is also a safe place to experiment: break a test to watch your workflow go red, then fix it before you submit.
- **No solutions in this repository.** Hints are hidden in `<details>` blocks. Try first, open a hint when stuck. Your own solutions live only in your copy.
- **A bot tracks your progress.** After every merge it rebuilds [`PROGRESS.md`](PROGRESS.md): points, level and what you need for the next level. In module 06 you take that bot apart. To take a module again with a clean score, run `npm run reset -- <module>` ([Redoing a module](#redoing-a-module)).
- **The course has a version and a changelog.** [`CHANGELOG.md`](CHANGELOG.md) lists what each course version changed; your `PROGRESS.md` shows which version your copy is on. (The `CHANGELOG.md` you build in module 08 is a different file, in that module's playground.)
- **CI hygiene grows with you.** Every PR is also checked for good habits (timeouts, least-privilege permissions, locked dependencies...). Each module switches on the rules it teaches, and your older workflows must keep up.

## Repositories and branches

This repository (`casufi/github-actions-ci-course`) is the **course template**. Its default branch is `main`, it has no solutions, and nobody takes the course in it, not even its author. Which way of copying it fits depends on what you want:

| You want to | Use | Why |
| --- | --- | --- |
| **Take the course** | `git clone` + `gh repo create` ([step 1 of Getting started](#1-make-your-own-copy)) | Your own repository, public or private, with this course's history, so later course updates arrive as a pull request. |
| **Improve the course** (fix a typo, a check, a task) | Ask the author first, then a **Fork** | Contributions are accepted only by written agreement with the author (see [LICENSE](LICENSE)), and only collaborators can open pull requests here. Contact the author; once agreed, you get collaborator access and open a `[course] ...` PR into `main` from your fork, following [Changing the course](docs/changing-the-course.md). Do not take the course in a fork: it must stay public, and your task PRs would also target this repository. |
| **Build your own course** based on this one | **Fork** (or clone) | Allowed for non-commercial use under [CC BY-NC 4.0](LICENSE), as long as you credit this course in the form given in [LICENSE](LICENSE). |
| Any of these | ~~Use this template~~ | Not suitable: the new repository starts with fresh history, unrelated to this one, so course updates cannot be brought in with a pull request. |

Your **copy** has two branches:

| Branch | What it is |
| --- | --- |
| `main` | The course itself, untouched. Course updates land here. |
| `results` | Your work. **Default branch of your copy**: `workflow_run`, `workflow_dispatch` and the progress bot only work from the default branch. Every task PR targets it, and the bot commits `PROGRESS.md` here. |

```text
upstream/main ──► main (untouched course) ──[course-sync PR]──► results (default branch, your work)
                                                                   ▲
                                            task/01.1-hello ───────┘  PR titled "[01.1] ..." (or "[01] ...")
```

Task PRs never go into `main`.

## Getting started

You need only GitHub, git, a recent [GitHub CLI](https://cli.github.com/) (`gh auth login`) and Node.js 26 (see [`.nvmrc`](.nvmrc)). No other tools or services.

### 1. Make your own copy

Take the course in a new repository of your own, made from a clone of this one. Choose its visibility:

| | Public copy | Private copy |
| --- | --- | --- |
| Who sees your solutions | Anyone | Only you |
| Rulesets (task 03.4) | Free | Need GitHub Pro (or Team/Enterprise) |
| Actions minutes | Free on GitHub-hosted runners | Count against your plan's monthly minutes |

Use `--private` instead of `--public` below for a private copy. The repository name is up to you; it must differ from this one if you are this repository's owner.

```bash
git clone https://github.com/casufi/github-actions-ci-course.git my-ci-course
cd my-ci-course
git remote rename origin upstream          # the course, for updates later
gh repo create my-ci-course --public --source . --remote origin --push
gh repo set-default <your-user>/my-ci-course
```

This repository uses SHA-256 git objects. `gh repo create --source` gives the new repository the same object format, but only in GitHub CLI 2.107.0 or later (`gh --version`); with an older `gh`, the push fails with a hash algorithm error, so update `gh` first.

Or create the repository in the web UI: **+** (top right) → **New repository** → the name and visibility, no README, `.gitignore` or license, and **SHA-256** as the hash algorithm (it cannot be changed later). Then, instead of `gh repo create`, run `git remote add origin https://github.com/<your-user>/my-ci-course.git` and `git push -u origin main`. The `gh repo set-default` line is needed either way.

`gh repo set-default` matters: with two remotes and no default, `gh` picks the one named `upstream`, so later `gh` commands would act on the original course instead of your copy.

Two commands ignore this default: `gh secret` and `gh variable`. With an `upstream` remote, `gh variable set` tries to write to `upstream` without asking, and `gh secret set` asks which repository you mean (or stops with "multiple remotes detected" where it cannot ask). So the course always writes them with `--repo <your-user>/my-ci-course`.

**If your shell is zsh** (the default on macOS): many commands in this course have a `# comment` at the end. In an interactive zsh without Oh My Zsh, that comment is passed to the command as extra arguments, and the command fails, for example with "accepts 1 arg(s), received 5". Run `setopt interactivecomments` once, or add it to `~/.zshrc`.

### 2. Create `results` and make it the default branch

```bash
git push origin main:results
gh repo edit --default-branch results
git switch --track origin/results       # local results, following YOUR copy's results
```

Write `--track origin/results` in full: a plain `git switch results` fails with "matches multiple remote tracking branches" when the course (`upstream`) also has a `results` branch, because git cannot guess which one you mean.

To change the default branch in the web UI instead of `gh repo edit`: your copy → **Settings** → **General** → **Default branch** → the switch icon (two arrows) next to the branch name → choose `results` → **Update** → confirm.

📖 [Changing the default branch](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-branches-in-your-repository/changing-the-default-branch)

### 3. Make the workflow token read-only by default

**What this is.** A **workflow** is a YAML file in `.github/workflows/` that tells GitHub to run commands (install, test, lint...) on its own computers when something happens in your repository, such as a push or a pull request. This course is about writing them, starting in [module 01](modules/01-workflow-basics/README.md); this repository already has a few that check your tasks. Every workflow run gets an access key to your repository, the `GITHUB_TOKEN`. You never create it: GitHub makes a new one automatically for each job and it stops working when the job ends, so it appears in no setting or file. The repository setting **Workflow permissions** decides what that key may do when a workflow does not say so itself:

- **Read and write**: any workflow may push commits, edit issues and PRs, and so on, even when it does not need to.
- **Read** (*Read repository contents and packages permissions*): workflows may only read the code. A workflow that needs more must ask for it in its YAML, in a `permissions:` block.

**Why read.** If a step in a workflow is compromised (a malicious npm package, a bad third-party action), it can only do what the token allows. With **read**, a forgotten `permissions:` block cannot quietly turn into write access, and every write a workflow does is visible in its YAML, where reviewers can see it. This is GitHub's own recommendation, and module 03 explains it in depth.

**It does not break the course.** The course's own workflows already declare what they need: `course-check` and `course-engine` only read, and the progress bot asks for `contents: write` in its job. A `permissions:` block in YAML overrides this default, so they keep working.

**Do it.** For a new repository in a personal account, GitHub already chooses **read**, so this is usually a check. The command below sets it either way, and also keeps the option *Allow GitHub Actions to create and approve pull requests* off. Type `{owner}` and `{repo}` literally: `gh api` fills them in from your default repository (step 1).

```bash
gh api -X PUT "repos/{owner}/{repo}/actions/permissions/workflow" \
  -f default_workflow_permissions=read -F can_approve_pull_request_reviews=false
gh api "repos/{owner}/{repo}/actions/permissions/workflow"   # check: "read", false
```

Or in the web UI: your copy → **Settings** → **Actions** → **General** → scroll to **Workflow permissions** → choose **Read repository contents and packages permissions**, leave **Allow GitHub Actions to create and approve pull requests** unchecked, and click **Save**.

📖 [Setting the permissions of the GITHUB_TOKEN for your repository](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository#setting-the-permissions-of-the-github_token-for-your-repository)

### 4. Protect `main`

`main` stays the untouched course. This ruleset lets changes into `main` only through a pull request, and blocks force-pushes and deletion. `"actor_id": 5` is GitHub's built-in *Repository admin* role; `"bypass_mode": "pull_request"` lets admins bypass the rules only when merging a pull request, never for a direct push or a deletion. Module 03 covers rulesets in depth.

```bash
gh api -X POST "repos/{owner}/{repo}/rulesets" --input - <<'EOF'
{
  "name": "main is the course",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["refs/heads/main"], "exclude": [] } },
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    { "type": "pull_request", "parameters": {
        "required_approving_review_count": 0, "dismiss_stale_reviews_on_push": false,
        "require_code_owner_review": false, "require_last_push_approval": false,
        "required_review_thread_resolution": false } }
  ],
  "bypass_actors": [{ "actor_id": 5, "actor_type": "RepositoryRole", "bypass_mode": "pull_request" }]
}
EOF
```

Or in the web UI: your copy → **Settings** → **Rules** → **Rulesets** → **New ruleset** → **New branch ruleset**, then:

1. **Ruleset Name**: `main is the course`. **Enforcement status**: **Active**.
2. **Bypass list** → **Add bypass** → **Repository admin**. Then open the ⋯ menu next to **Always allow** and choose **For pull requests only**.
3. **Target branches** → **Add target** → **Include by pattern** → `main`.
4. Rules: **Restrict deletions**, **Block force pushes**, and **Require a pull request before merging** with 0 required approvals. Leave the others off.
5. Click **Create**.

📖 [Creating rulesets for a repository](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository#creating-a-branch-or-tag-ruleset)

### 5. Start

Install dependencies with `npm ci`, install actionlint ([below](#check-workflows-locally-with-actionlint)), and open [module 01](modules/01-workflow-basics/README.md). Your first PR goes into `results`. `PROGRESS.md` starts as a short stub and is generated on `results` after your first merged PR (or right away if you run **Actions → Course progress → Run workflow**, or `gh workflow run course-progress.yml --ref results`).

### Check workflows locally with actionlint

[actionlint](https://github.com/rhysd/actionlint) checks workflow files for mistakes: unknown keys, broken `${{ }}` expressions, wrong action inputs, and bugs in `run:` scripts. CI runs it on every PR (the `actionlint` step of `course-check`), so running it yourself before `git push` saves a red check and a round trip.

**Install** (pick one; all from the [official install guide](https://github.com/rhysd/actionlint/blob/main/docs/install.md)):

| System | Command |
| --- | --- |
| macOS / Linux with Homebrew | `brew install actionlint` |
| Windows | `winget install actionlint` (or `scoop install actionlint`, `choco install actionlint`) |
| Any, with Go | `go install github.com/rhysd/actionlint/cmd/actionlint@v1.7.12` |
| Any, with Docker | nothing to install (shellcheck is included), see the command below |

**shellcheck.** actionlint checks `run:` scripts by calling [shellcheck](https://github.com/koalaman/shellcheck), when it finds one:

- **Docker:** the official image already contains shellcheck. Install nothing else.
- **Any other install:** actionlint works without shellcheck, but then it silently skips the `run:` scripts. CI's runner has shellcheck preinstalled, so you would miss errors that CI finds. Install it too: `brew install shellcheck`, `sudo apt install shellcheck` or `winget install koalaman.shellcheck` ([other systems](https://github.com/koalaman/shellcheck#installing)). `actionlint` picks it up from your `PATH` automatically.

**Run** it from the repository root, with no arguments:

```bash
actionlint                     # checks every file in .github/workflows/
actionlint -color              # the same, with colors (what CI runs)
docker run --rm -v "$(pwd):/repo" --workdir /repo rhysd/actionlint:1.7.12 -color
```

No output means no problems. Otherwise each finding shows the file, line and column, what is wrong, and the rule in brackets, for example:

```text
.github/workflows/m01-hello.yml:2:1: unexpected key "job" for "workflow" section. expected one of "concurrency", "defaults", "env", "jobs", "name", "on", "permissions", "run-name" [syntax-check]
```

It reads the course's [`.github/actionlint.yaml`](.github/actionlint.yaml) automatically; that file silences a few known false positives, each with a comment explaining why.

CI uses actionlint **1.7.12**. A newer version locally is fine, but it may report a few things CI does not, or the other way round; when they disagree, CI decides.

### Course updates

When this course template changes, the update travels into your copy in two pull requests, each through a temporary branch:

```text
upstream/main ──► course-update ──[PR 1]──► your main ──► course-sync ──[PR 2]──► your results
```

Two commands do the work. Run them in your copy's folder, **on any branch**: on a task branch in the middle of a module too. They only read, fetch and create branches on GitHub; they never touch your working tree, your uncommitted changes or your local branches.

**1. See what changed:**

```bash
npm run update:check
```

It fetches the template and your copy and shows:

- your course version (your `main`) and the template's;
- the template pull requests you do not have yet (each `Merge pull request #N` line; open it on GitHub to read why);
- the CHANGELOG entries of the newer versions;
- the changed files.

If it says your main has every course change, there is nothing to do. To read one file's changes in full:

```bash
npm run update:check -- modules/03-permissions-and-security/README.md
```

**2. Apply the update:**

```bash
npm run update
```

Run it once per step. Each time it tells you what it did and what to do next:

1. The first run opens **PR 1**, `[course] Course update`, from `course-update` into your `main`. Merge it on GitHub (your `main` is protected, so a PR is the only way in).
2. The second run opens **PR 2**, `[course] Sync course updates`, from `course-sync` into `results`. Wait for course-check (a `[course]` PR skips the task checks) and merge it.
3. The third run confirms that your copy is up to date, and says how to update your local branches. If you are on a task branch, bring the update into it with `git merge origin/results` and push.

Running it again while a PR is still open does not open a second one: it moves that PR up to the latest course commit and prints its link. The command needs `gh` logged in (`gh auth login`) and the `upstream` remote from step 1 of Getting started; if that remote is missing, it prints the command to add it.

**Resolving a sync conflict (copies from 1.5.0 or older).** Course 1.6.0 replaced the old `PROGRESS.md` table on `main` with a permanent stub. If your `results` branch already has a generated `PROGRESS.md`, your first sync PR (`course-sync` → `results`) will show a one-time conflict in `PROGRESS.md`. A copy older than 1.4.3 can also conflict in playground files you edited (`modules/*/playground/`), because 1.4.3 re-indented them with tabs. Keep the `results` version of every conflicted file: `PROGRESS.md` is written by the bot on `results`, and the playground files hold your own work. Click **Resolve conflicts** on the PR on GitHub, or resolve it on `course-sync` locally with `git fetch origin && git switch -C course-sync origin/course-sync && git merge origin/results`, then `git checkout origin/results -- <file>` for each file that `git status` lists as conflicted (`PROGRESS.md` first), then `git commit --no-edit && git push origin course-sync`. Never push directly to `results`.

To be notified of updates instead of checking, open the template's GitHub page and choose **Watch** → **Custom** → **Pull requests**: every course change arrives there as a pull request into `main`.

**What changed for you.** Each course update raises the course version, which `PROGRESS.md` shows at the top. [`CHANGELOG.md`](CHANGELOG.md) lists what each version changed. Updates never take away points you have earned: a task that changes in substance is retired and replaced by a new task, and a retired task you already completed still counts (see [Changing the course](docs/changing-the-course.md)).

<details>
<summary>The same steps by hand (and for a copy older than course 1.4.0, which has no <code>npm run update</code> yet)</summary>

A copy older than 1.4.0 gets these commands only with the update itself, so do that first update by hand. Every command here works on any branch.

**Check:**

```bash
git fetch upstream                                  # the course template's latest state
git fetch origin                                    # your copy's latest state
git --no-pager log --oneline origin/main..upstream/main   # course commits your copy does not have yet
git rev-list --count origin/main..upstream/main     # how many: 0 means up to date
git diff --stat origin/main upstream/main           # which files they change
git diff origin/main upstream/main -- modules/03-permissions-and-security/README.md   # one file in full
```

`--no-pager` matters: some shell setups (Oh My Zsh, for one) set `LESS=-R`. Git then does not add its own `less` options (`FRX`), so even a short list opens in a full-screen pager, and when you press `q` the screen is cleared and the list is gone.

**Step 1: bring the update into your `main`.**

```bash
git fetch upstream                                   # download the course template's latest main
git push origin upstream/main:refs/heads/course-update   # create branch course-update in YOUR copy, pointing at it
gh pr create --base main --head course-update \
  --title "[course] Course update" --body $'## Summary\n\nCourse update.\n\n## Changelog\n\n- none'   # PR 1: course-update -> main
```

Merge PR 1 on GitHub. Do not start step 2 before that: step 2 copies your `main`, and until PR 1 is merged your `main` is still the old course, so PR 2 would fail with "No commits between results and course-sync".

**Step 2: bring your updated `main` into `results`.**

```bash
git fetch origin                                     # download your copy's main, now with the update
git rev-list --count origin/results..origin/main     # must be more than 0, else PR 1 is not merged yet
git push --force origin origin/main:refs/heads/course-sync   # create (or reset) the temporary branch course-sync in your copy, pointing at it
gh pr create --base results --head course-sync \
  --title "[course] Sync course updates" --body $'## Summary\n\nCourse update.\n\n## Changelog\n\n- none'   # PR 2: course-sync -> results
```

Wait for course-check and merge PR 2. (If PR 2 conflicts on a copy from 1.5.0 or older, keep the `results` version of every conflicted file with **Resolve conflicts** on GitHub, or on `course-sync` via `git checkout origin/results -- <file>`, as in [Resolving a sync conflict](#course-updates) above. Never push directly to `results`.) Then update your local branches: `git switch results && git pull`, and on a task branch `git fetch origin && git merge origin/results`.

A `course-update` or `course-sync` left over from an earlier attempt is no problem. The course only moves forward, so the step 1 push simply moves `course-update` forward to the new commit. `course-sync` may hold a merge commit from a conflict you resolved last time, which `main` doesn't have, so step 2 pushes with `--force`: that merge is already in `results`, so nothing is lost. Run step 2 only after the previous PR 2 is merged, or the push replaces a conflict resolution you committed to it.

</details>

Why the temporary branches? Never open a pull request with `main` itself as the head branch. If your repository has *Automatically delete head branches* turned on (Settings → General), GitHub deletes the head branch after the merge, and that would be your `main`. A temporary branch is deleted instead, which is exactly what you want.

### Starting over

To redo the tasks from scratch in the same copy, replace `results` with a fresh copy of `main`. This deletes your work on `results`, so keep a backup branch if you want it:

```bash
git fetch origin
git push origin origin/results:refs/heads/results-backup   # optional: keep your old work
git push --force origin origin/main:results                # results = a fresh copy of the course
```

If you already did task 03.4, the ruleset you created there protects `results` and blocks force pushes, so the last command is rejected. Switch that ruleset off for the moment, without deleting it:

1. In your copy on GitHub: **Settings → Rules → Rulesets**, open the ruleset for `results`.
2. Set **Enforcement status** to **Disabled** and click **Save changes**. The rules stop applying but stay saved.
3. Run the force push.
4. Open the ruleset again, set **Enforcement status** back to **Active**, and save. Otherwise `results` stays unprotected.

This resets your **code**, not your **score**: the progress bot counts every PR ever merged into `results` on GitHub, and those PRs stay merged. For a clean score in the same copy, use `npm run reset -- all` instead (see [Redoing a module](#redoing-a-module)): it resets both, without a force push. To let someone else take the course, make a new copy (step 1 of Getting started, with another repository name).

### Redoing a module

To take a module again with a clean score, run from your copy (any branch; your working folder is not touched):

```bash
npm run reset -- 03            # one module
npm run reset -- all           # the whole course
npm run reset -- 03 --dry-run  # only show what would happen
```

The command:

1. shows what you are giving up: the module's completed tasks and quiz score, the files it puts back as the course ships them, and the files you created that it deletes;
2. lists what a reset does not touch (see below) and asks you to type the module number to confirm;
3. creates branch `reset/03-<time>` from `origin/results` in a temporary folder, puts the module's files back, clears the module's old self-assessed score in `progress/selftests.json` if there is one, commits, pushes and opens the PR `[03.reset] Redo module 03` into `results`.

course-check verifies that the PR changes only that module's files and that they now match `main`. Merge it, and `PROGRESS.md` shows the module's tasks as To do; open new task PRs (`[03.1] ...`) as usual. Each task, and the quiz, counts from its first passing PR **after** the latest reset. Earlier attempts stay listed under "Redone modules" in `PROGRESS.md`, without points. Your level is computed from the current attempt, so it can drop until you finish the module again.

<details>
<summary>The same by hand, without the npm script</summary>

```bash
git fetch origin
git switch -c reset/03 origin/results
# Files the module ships: back to the course version. Files you created: deleted.
git restore --source=origin/main --staged --worktree -- \
  'modules/03-permissions-and-security/playground' '.github/workflows/m03-*.yml'
# In progress/selftests.json set "03" to null, then:
git commit -am "[03.reset] Redo module 03"
git push -u origin reset/03
gh pr create --base results --title "[03.reset] Redo module 03" --body $'## Summary\n\nStart module 03 again.\n\n## Changelog\n\n- none'
```

`git restore --source=origin/main` makes the listed paths match `main`: changed files go back to the original, and files that exist only in `results` (your workflows) are deleted. Modules 07 and 08 also create files outside `.github/workflows/`; add them to the list when you redo those modules: module 07 `.github/actions`, `.github/CODEOWNERS`, `.github/dependabot.yml`, `.github/workflows/actions.lock`, `.github/actionlint.yaml`; module 08 `.github/pull_request_template.md`. Leave out a path you never created: `git restore` stops with "pathspec did not match" and changes nothing. The PR title must use the `[03.reset]` tag; a `[course]` PR resets the files but not the score.

</details>

Things to know:

- **Settings outside the repository** stay as they are: the ruleset from 03.4, the GitHub App and its variable and secret from 03.4 (06 and 08 use the same App), releases and tags from 08.4. Keep them, or remove them by hand if you want to set them up again. When you redo 08.4, release a new version number: the old tag still exists.
- **Later modules build on earlier ones.** If you already finished later modules:
  - your new workflows must pass the hygiene rules of every module you have done, or the next PR of a later module fails (for example, `permissions` from 03.1 on the module 01 and 02 workflows);
  - after module 07, every added or deleted workflow needs `.github/workflows/actions.lock` updated (task 07.3);
  - task 08.1 deletes `m03-token.yml` and `m05-description.yml`. Redoing 03.1 or 05.3 brings them back; delete them again when you are done, or the next module 08 PR fails.

## Modules

| # | Module | Tasks | Points |
| --- | --- | --- | --- |
| 01 | [Workflow basics](modules/01-workflow-basics/README.md) | 3 | 40 |
| 02 | [Contexts, expressions and data flow](modules/02-contexts-and-expressions/README.md) | 3 | 50 |
| 03 | [Permissions and security](modules/03-permissions-and-security/README.md) | 4 | 100 |
| 04 | [Node.js in CI](modules/04-node-in-ci/README.md) | 3 | 50 |
| 05 | [Reading pull request data](modules/05-reading-pr-data/README.md) | 3 | 75 |
| 06 | [Bots that commit](modules/06-committing-bots/README.md) | 4 | 125 |
| 07 | [Organizing CI](modules/07-organizing-ci/README.md) | 3 | 60 |
| 08 | [Capstone, a changelog system](modules/08-capstone-changelog/README.md) | 4 | 125 |

Tasks are worth 625 points. Each module's quiz adds up to 8 bonus points, 64 in all.

## Optional: an AI mentor

course-check grades your work. If you also want mentor-style feedback on your PRs from an AI agent (Claude Code, GitHub Copilot, Codex, Gemini CLI, Cursor or any other), see [docs/ai-mentor.md](docs/ai-mentor.md). The review rules live in [`REVIEW.md`](REVIEW.md) and [`AGENTS.md`](AGENTS.md), and they tell every agent to teach, not to solve the tasks for you.

## Points and levels

Tasks are worth ⭐ Easy 10, ⭐⭐ Medium 20 or ⭐⭐⭐ Hard 35 points. Levels are reached with tasks alone.

### How points are credited

The tag at the start of the PR title says which tasks the PR is for. Choose whichever way of working suits you:

| PR title | Graded and credited |
| --- | --- |
| `[01.1] Hello` | task 01.1 |
| `[01.1, 01.3] Hello and pipeline` | tasks 01.1 and 01.3 (tasks of **one** module, separated by commas) |
| `[01] Module 01` | every task of module 01 |

The rules:

1. The PR goes into `results`, and **course-check** must be green when you merge it. course-check runs the checks of every task the title names, and it is green only if **all** of them pass. If one task is not ready, finish it or take it out of the title: editing the title re-runs course-check.
2. After the merge, the progress bot credits each task the title names. A PR merged with a red course-check counts for nothing.
3. A task counts once, from the first merged PR that names it. Naming it again later changes nothing, so a module PR after single-task PRs only adds the tasks still to do.
4. The PR may not change the course itself (`course/`, the `course-*` workflows, module READMEs, this README and the other course files); course-check's Integrity step names any such file. Your workflows, `playground/` folders and other files of your own are fine.
5. A few tasks (06.4, 08.3, 08.4) are confirmed after the merge, because what they build acts on the merge itself. `PROGRESS.md` shows them as pending until then. For 06.4 and 08.3 the progress bot waits up to 4 minutes for that proof; 08.4 is checked again when you publish the release. If a task is still pending after your bot has finished, run the progress bot by hand: **Actions → Course progress → Run workflow** on `results`, or `gh workflow run course-progress.yml --ref results`. If your bot failed, fix it in a new PR that names the task: a pending task is checked again on the next merged PR that names it. Module 01 shows [how to test what happens after the merge](modules/01-workflow-basics/README.md#testing-what-happens-after-the-merge).
6. A task that rewrites an earlier task's file cannot share a PR with it, because the earlier task's checks look for the earlier version. In this course that is **06.2**, which turns the 06.1 bot into an App bot: submit 06.1 first, then 06.2, so module 06 cannot go in one `[06]` PR.
7. Task 03.2 checks the PR's own title: it must contain `"` and `$(` (the attack you test your fix with). That holds for every PR that names 03.2, a whole-module `[03] ...` PR included.

### Quizzes

The quizzes are optional bonus points. `npm run quiz -- 03` asks 8 questions picked at random from the module's bank of 12. Each question can have one or more correct answers: every correct option you pick is +1, every wrong one −1, and a question never goes below 0. The module's score is that total scaled to 8. Run it in your copy, on any branch (uncommitted changes are fine), with `gh` logged in. You do not create a branch or a PR yourself: after the last question it shows your review and asks "Open a PR with these answers? (Y/n)" (Enter = yes), then creates a branch `quiz/03-<time>` from `origin/results` in a temporary folder, writes your answers to `progress/quiz/03.json`, pushes it and opens the PR `[03.quiz] Quiz` into `results`. Your folder and branches stay as they are. Wait for course-check and merge the PR; course-check and the progress bot compute the score from your answers, and your best attempt counts. The answers are saved locally (in `.git/course-quiz/03.json`) before that question. Answer **n**, and nothing is sent and nothing is scored yet; submit the saved answers later with `npm run quiz -- 03 --submit`. Taking the quiz again replaces the saved answers. Use `--submit` the same way if the push or the PR failed. You can retake a quiz as often as you like, and `--practice` lets you try without submitting. The practice questions at the end of each module are for you alone and earn no points. The answer keys in `course/quiz/` are hashed only to keep them out of sight: looking them up is possible, and pointless.

### Levels

| Level | Requirements | What it shows |
| --- | --- | --- |
| Beginner | You started. | |
| Junior | Modules 01–02 done, 80+ points | You write workflows for the right events, control when jobs run and pass data between jobs. |
| Middle | Modules 01–05 done, 280+ points, tasks 03.2, 03.3 and 05.3 | You set token permissions on purpose, spot injection and pwn-request risks, and write tested Node.js scripts that read PR data. |
| Strong Middle | All modules done, 560+ points, every Hard task | You build PR checks, tested parsers, loop-safe commit bots and release automation on your own. |

These levels are this course's own scale, set by the author, not a market grade. There is no standard Junior/Middle scale for GitHub Actions, and companies define these titles differently. For an external reference, see the skills measured by GitHub's [GitHub Actions certification (GH-200)](https://learn.microsoft.com/credentials/certifications/resources/study-guides/gh-200). The course covers most of its workflow, troubleshooting and security skills, but not these:

- **Managing Actions for an organization or enterprise** (20–25% of the exam): policies for which actions may run, access to actions and workflows across an organization, self-hosted runners, runner groups and IP allow lists, organization- and environment-level secrets and variables, and managing them through the REST API. Most of this cannot be practiced in a personal repository.
- **JavaScript and Docker actions.** The course builds composite actions only. Publishing an action to the GitHub Marketplace, and versioning and releasing an action for others, are not covered either.
- **Workflow templates**: starter workflows and organization workflow templates, and disabling versus deleting a workflow.
- **Artifact attestations** (build provenance, SLSA) and organization allow/deny lists for actions.
- **Smaller topics**: YAML anchors and aliases, status badges, retention policies set through the REST API, and the GitHub Actions extension for VS Code.

Environments with required reviewers, OIDC (module 08) and service containers (module 04) are explained, but no task practices them.

## License

Copyright © 2026 casufi. Licensed under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/): you may take, copy, adapt and share the course, also as the base of your own course, for non-commercial purposes, with credit in the form given in [LICENSE](LICENSE). Commercial use needs a separate written license from the author.
