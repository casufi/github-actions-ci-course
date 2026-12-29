# Module 05: Reading pull request data

**Goal:** get information about a pull request into a script, from the event payload, from the `gh` CLI and from the REST API, and parse the Markdown that people write in PR descriptions, robustly and safely.

**You will learn:** the webhook payload and `GITHUB_EVENT_PATH`, when the payload is stale, `gh pr view` / `gh api` with `--jq`, the REST API from Node.js `fetch` (auth, versions, pagination, rate limits), and parsing Markdown sections without a library.

**Tasks:** 05.1 ⭐⭐ (20), 05.2 ⭐⭐ (20), 05.3 ⭐⭐⭐ (35), then an optional quiz (up to 8 bonus points).

**Playground:** [`playground/`](playground/) has sample event payloads and PR descriptions in `fixtures/`, and empty `scripts/`, `src/` and `test/` folders for your code. All three tasks are code you write there. Module 08 reuses your 05.3 validator, so keep it.

Task 05.3 is the first half of the capstone: a PR description validator. Module 08 builds on it.

---

## 1. The event payload

Every run starts with an event, and GitHub saves the event's **webhook payload** as a JSON file on the runner. Its path is in `GITHUB_EVENT_PATH`; the same object is `github.event` in expressions.

```js
import { readFileSync } from 'node:fs';

const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
const pr = event.pull_request;          // undefined for push, schedule, ...
console.log(pr.number, pr.title, pr.user.login, pr.head.ref, pr.base.ref, pr.draft);
```

Things to know about it:

- Its shape **depends on the event**. Check what you rely on, and fail clearly (exit `2`) when the script runs on the wrong event.
- It is a **snapshot** taken when the event fired. If someone edits the PR body two seconds later, a re-run of the same job still sees the old body. For the current state, ask the API.
- It contains **untrusted text**: titles, bodies, branch names. In Node.js that is just data, which is exactly why moving logic out of shell into a script is safer. Do not pass it to `child_process.exec` or `eval`: `exec` hands its whole string to a shell, so a title such as `x; rm -rf ~` becomes a command, the same injection as in `run:` (module 01, [Never paste values into scripts](../01-workflow-basics/README.md#never-paste-values-into-scripts)), and `eval` runs the text as JavaScript. If you must start a program, use `execFile` with an argument array: no shell reads the arguments (module 06, section 6, uses it for git).
- The `fixtures/` folder in the playground has sample payloads, so you can run scripts locally. From `modules/05-reading-pr-data/playground`: `GITHUB_EVENT_PATH=fixtures/pull_request.opened.json node scripts/pr-info.mjs`.

📖 [Node.js `child_process.exec` (runs a shell)](https://nodejs.org/docs/latest/api/child_process.html#child_processexeccommand-options-callback), [`child_process.execFile` (no shell)](https://nodejs.org/docs/latest/api/child_process.html#child_processexecfilefile-args-options-callback), [Default environment variables: `GITHUB_EVENT_PATH`](https://docs.github.com/en/actions/reference/workflows-and-actions/variables#default-environment-variables), [`pull_request` webhook payload](https://docs.github.com/en/webhooks/webhook-events-and-payloads#pull_request), [`github` context](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#github-context)

## 2. The `gh` CLI

`gh` is preinstalled on GitHub-hosted runners and reads its token from `GH_TOKEN`. It is the quickest way to ask GitHub something from a workflow step.

```yaml
- env:
    GH_TOKEN: ${{ github.token }}
    PR: ${{ github.event.pull_request.number }}
  run: |
    gh pr view "$PR" --json title,body,labels,files --jq '.files[].path'
    gh api "repos/$GITHUB_REPOSITORY/pulls/$PR/files" --paginate --jq '.[].filename'
```

- `gh pr view --json <fields>` returns structured data; `--jq` filters it with jq syntax, no separate `jq` needed.
- `gh api <path>` calls any REST endpoint with auth and versioning handled. `--paginate` fetches all pages.
- Without a checkout, `gh` does not know which repository you mean: add `--repo "$GITHUB_REPOSITORY"`.

📖 [Using GitHub CLI in workflows](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-github-cli), [`gh pr view`](https://cli.github.com/manual/gh_pr_view), [`gh api`](https://cli.github.com/manual/gh_api), [gh formatting and `--jq`](https://cli.github.com/manual/gh_help_formatting)

## 3. The REST API from Node.js

When the logic grows, call the API from your script with the global `fetch`. You need four things right:

```js
const res = await fetch(`${process.env.GITHUB_API_URL}/repos/${repo}/pulls/${n}/files?per_page=100&page=${page}`, {
  headers: {
    authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
  },
});
if (!res.ok) throw new Error(`GitHub API ${res.status}: ${await res.text()}`);
```

1. **Base URL:** use `GITHUB_API_URL`, which the runner sets. It is `https://api.github.com` on github.com and something else on GitHub Enterprise; tests can point it at a fake server.
2. **Auth and permissions:** pass the token in `Authorization`. The job needs the matching `permissions` (`pull-requests: read` for PR files).
3. **Versioning:** pin `X-GitHub-Api-Version`, so a new API version cannot change responses under you. Versions and their breaking changes are listed in the docs. The newest is `2026-03-10`; this course pins `2022-11-28`, which is also the default when the header is missing and is supported until March 10, 2028. Move to a new version deliberately, after reading its breaking changes.
4. **Pagination:** list endpoints return 30 items by default, at most 100 per page. Loop with `page=N` until a short page, or follow the `Link: <...>; rel="next"` header. A PR with 150 changed files is not unusual. Forgetting pagination is the most common API bug.

**Rate limits:** `GITHUB_TOKEN` can make 1,000 REST requests per hour per repository. CI scripts rarely hit it, but loops over many PRs can. The `x-ratelimit-remaining` response header tells you where you stand.

The course's own [`course/lib/github.mjs`](../../course/lib/github.mjs) is a 60-line client that does all of this. For bigger projects, Octokit (`@octokit/rest`) or `actions/github-script` (which gives you an authenticated Octokit as `github`) save time.

📖 [Getting started with the REST API](https://docs.github.com/en/rest/using-the-rest-api/getting-started-with-the-rest-api), [API versions](https://docs.github.com/en/rest/about-the-rest-api/api-versions), [Using pagination](https://docs.github.com/en/rest/using-the-rest-api/using-pagination-in-the-rest-api#using-link-headers), [Rate limits for `GITHUB_TOKEN`](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api#primary-rate-limit-for-github_token-in-github-actions), [List pull request files](https://docs.github.com/en/rest/pulls/pulls#list-pull-requests-files)

## 4. Parsing PR descriptions

Teams often require structure in PR descriptions: a summary, a test plan, changelog lines. Usually a **PR template** (module 08) gives people the skeleton, and a check validates it. The Markdown that arrives is messier than you might expect:

| Real-world input | What to do |
| --- | --- |
| `\r\n` line endings (the web editor sends them) | Normalise to `\n` first |
| `<!-- hints from the template -->` | Remove HTML comments before checking for emptiness |
| `## Changelog` inside a ```` ``` ```` code block | Not a heading: track whether you are inside a fence |
| `##  changelog ##`, `## CHANGELOG` | Trim, drop closing `#`s, compare case-insensitively |
| `- Added: x` or `* added: x` | Accept both bullet styles; normalise the type |
| An empty body (`null` in the payload) | Treat as an empty string; report a clear error |

A line-by-line parser with a small state machine (current section, inside fence or not) handles all of this in about 30 lines, with no dependency. A full Markdown parser such as `remark` is better when you need nested structure, but it would be overkill here.

Keep the **logic** (a pure function: string in, result out) separate from the **CLI** (reads `process.env`, prints annotations, sets the exit code). The logic is then trivial to unit-test.

📖 [GitHub Flavored Markdown: fenced code blocks](https://github.github.com/gfm/#fenced-code-blocks), [ATX headings](https://github.github.com/gfm/#atx-headings), [Keep a Changelog: types of changes](https://keepachangelog.com/en/1.1.0/#how)

## 5. CI hygiene

No new rules. All earlier rules apply.

---

## Tasks

The [`playground/`](playground/) has sample payloads and descriptions in `fixtures/`. Put your code in `playground/scripts/`, `playground/src/` and `playground/test/`. In the tasks, `playground/` means `modules/05-reading-pr-data/playground/`.

Submit each task as a PR into `results` titled `[05.N] ...`, as in [module 01](../01-workflow-basics/README.md#how-to-submit-a-task). Several tasks of this module can go in one PR (`[05.1, 05.2] ...`), or the whole module (`[05] ...`); see [How points are credited](../../README.md#how-points-are-credited). In each job, use only the actions that the task names, plus `actions/setup-node` where the job runs `node` or `npm`: the hygiene rule `no-extra-actions` ([module 01, section 9](../01-workflow-basics/README.md#9-ci-hygiene-enforced-from-this-module-on)) checks it.

### 05.1 ⭐⭐ Read the event payload (20 points)

Write `playground/scripts/pr-info.mjs`:

- reads the payload from the file whose path is in `GITHUB_EVENT_PATH` ([section 1](#1-the-event-payload));
- exit `2` with a message on stderr if the variable is missing or the event has no `pull_request`;
- writes these step outputs to `$GITHUB_OUTPUT` ([module 04, section 5](../04-node-in-ci/README.md#5-nodejs-scripts-for-ci)): `number`, `is_draft` (`true`/`false`), `author` (login), `labels` (a one-line JSON array of label names, for example `["ci","enhancement"]`);
- appends the PR number and title to `$GITHUB_STEP_SUMMARY`, the job summary ([module 01, section 8](../01-workflow-basics/README.md#8-reading-logs-and-debugging)).

Then create `.github/workflows/m05-payload.yml`:

- on `pull_request` for `results`, with `types: [opened, synchronize, reopened, labeled, unlabeled]`. Listing `types` replaces the default list (`opened`, `synchronize`, `reopened`), so name those too, or the workflow will not run when you open the PR;
- checks out the code and runs your script in a step with an `id`;
- a later step runs only when the PR has a label of your choice (for example `ci`), using `contains(fromJSON(steps.<id>.outputs.labels), '<label>')`.

**Try it (optional, course-check does not check this):** add and remove the label on your PR (`gh pr edit --add-label ci`, `gh pr edit --remove-label ci`, or the **Labels** box on the PR page) and watch the step run and get skipped. The label must exist in your repository first, and `ci` is not one of GitHub's default labels: create it with `gh label create ci`, or on GitHub under **Issues** → **Labels** → **New label**.

<details>
<summary>Hint 1: why JSON in an output?</summary>

Outputs are strings. `fromJSON` turns a JSON string back into an array that `contains()` can search. Without it, `contains('["ci","x"]', 'c')` would happily match a substring.
</details>

### 05.2 ⭐⭐ Query pull requests with gh and REST (20 points)

Write `playground/scripts/pr-files.mjs` (built-ins only, use the global `fetch`):

- configuration from `GITHUB_API_URL` (default `https://api.github.com`), `GITHUB_REPOSITORY`, `GITHUB_TOKEN`, `PR_NUMBER`; exit `2` if one of the last three is missing;
- fetches **all** files of the PR from `GET /repos/{owner}/{repo}/pulls/{number}/files` (every page, [section 3](#3-the-rest-api-from-nodejs)), with the headers from section 3: `Authorization: Bearer <GITHUB_TOKEN>`, `Accept: application/vnd.github+json` and `X-GitHub-Api-Version`;
- exit `1` with the HTTP status on stderr when the API returns an error;
- outputs, written to `$GITHUB_OUTPUT`: `count` (number of files), `changed_modules` (sorted, unique JSON array of folder names under `modules/`), `workflows_changed` (`true` if any file under `.github/workflows/` changed).

Then create `.github/workflows/m05-files.yml`, on `pull_request` for `results`, that checks out the code (for your script) and lists the PR's files once with `gh` (`gh pr view --json files` or `gh api`, with the token in `GH_TOKEN`; [section 2](#2-the-gh-cli)) and once with your script. The runner already sets `GITHUB_API_URL` and `GITHUB_REPOSITORY`; pass `GITHUB_TOKEN` and `PR_NUMBER` to the script through `env`. Give the job `pull-requests: read`, the scope that lists PR files (section 3; `permissions` are in [module 03, section 2](../03-permissions-and-security/README.md#permissions)).

The grader runs your script against a fake API server on localhost with 151 files over two pages, and checks the headers you send.

<details>
<summary>Hint 1: when to stop</summary>

Ask for `per_page=100` and stop when a page has fewer than 100 items. Or parse the `link` response header and stop when there is no `rel="next"`.
</details>

<details>
<summary>Hint 2: comparing with gh</summary>

`gh api --paginate "repos/$GITHUB_REPOSITORY/pulls/$PR/files" --jq length` prints one number per page. Sum them, or compare with `gh pr view "$PR" --json files --jq '.files | length'` on a small PR (that command stops at 100 files, the very limit this task is about).
</details>

### 05.3 ⭐⭐⭐ PR description validator (35 points)

Write a library, a CLI and tests.

**`playground/src/pr-description.mjs`** exports:

- `parseSections(markdown)` → an object whose keys are the level-2 headings (`## ...`), lowercased and trimmed (closing `#`s removed), and whose values are the trimmed text up to the next level-1 or level-2 heading. `###` and deeper headings are content. Text before the first `##` is ignored. Normalise `\r\n`, remove HTML comments, and ignore headings inside fenced code blocks (the fence itself stays in the content). If a heading repeats, the first one wins.
- `validateDescription(markdown)` → `{ ok, errors, entries }`:
  - `## Summary` must exist and not be empty;
  - `## Changelog` must exist and contain at least one bullet (`- ` or `* `);
  - every non-empty line in Changelog is a bullet of the form `Type: text`, where `Type` is one of **Added, Changed, Deprecated, Removed, Fixed, Security** (any letter case in the input, normalised in `entries`), and `text` is not empty;
  - a single bullet `none` (any case) means "no user-visible change": valid, with `entries: []`; it cannot be combined with other bullets;
  - `errors` is an array of human-readable strings that name the problem (for example the unknown type); `entries` is `[{ type, text }]` in order;
  - `null`, `undefined` or an empty body is invalid, not a crash.

**`playground/scripts/check-pr-description.mjs`** reads the body from `PR_BODY`, prints each error as an `::error` annotation ([module 01, section 8](../01-workflow-basics/README.md#8-reading-logs-and-debugging)), writes the entries to the job summary if you like, and exits `0` or `1`.

**`playground/test/*.test.mjs`**: at least 5 test cases of your own with `node:test`.

**`.github/workflows/m05-description.yml`** checks out the code and runs the CLI on `pull_request` for the `opened`, `edited`, `synchronize` and `reopened` types, passing the body (`github.event.pull_request.body`) through `env` as `PR_BODY`, the name the CLI reads.

The grader runs about 20 hidden cases against your library, the CLI, and your tests. Its last check is your own PR: **this PR's description must pass your validator**. From now on, every PR you open is checked by it, which is exactly how such a check lives in a real team.

> **Note for every PR from now on:** after you merge 05.3, `m05-description.yml` checks **every** PR into `results`, `[05.quiz]` and modules 06–07 included, until module 08 replaces it with a PR template and a preview. Start each description with at least:
>
> ```markdown
> ## Summary
> What this PR does.
> ## Changelog
> - none
> ```

<details>
<summary>Hint 1: state machine</summary>

Walk the lines once, tracking `currentSection` and `inFence`. A line that starts with three backticks or three tildes toggles `inFence`. Only outside a fence can a line be a heading.
</details>

<details>
<summary>Hint 2: matching a heading</summary>

`/^(#{1,2})\s+(.*?)\s*#*\s*$/` captures the level and the text of a level-1 or level-2 ATX heading, without closing hashes. Note that `###` does not match `#{1,2}\s`.
</details>

<details>
<summary>Hint 3: case-insensitive types</summary>

Keep a list of the canonical names and find the one whose lowercase equals the input's lowercase. That gives you validation and normalisation in one step.
</details>

---

## Practice questions

1. A job re-runs an hour after the PR body was edited. Which body does `github.event.pull_request.body` contain, and how do you get the current one?
   <details><summary>Answer</summary>The body from when the original event fired: the payload is a snapshot. Fetch the current one from the API (`gh pr view --json body` or `GET /repos/{owner}/{repo}/pulls/{n}`).</details>

2. Your script reads `event.pull_request.number` and crashes on `push`. What should it do instead?
   <details><summary>Answer</summary>Check that the field exists and exit with a clear message and code 2 (wrong usage), or make the workflow trigger only on `pull_request`.</details>

3. Why use `GITHUB_API_URL` instead of hard-coding `https://api.github.com`?
   <details><summary>Answer</summary>It is correct on GitHub Enterprise too, and tests can point it at a fake server.</details>

4. A PR has 230 changed files. Your script gets 30. Why?
   <details><summary>Answer</summary>The endpoint is paginated with a default page size of 30. Request `per_page=100` and follow pages until a short page, or follow the `Link` header.</details>

5. What does the `X-GitHub-Api-Version` header protect you from?
   <details><summary>Answer</summary>Breaking changes in newer API versions: your requests keep the behaviour of the version you pinned until you choose to upgrade.</details>

6. Why remove HTML comments before checking that `## Summary` is not empty?
   <details><summary>Answer</summary>PR templates put hints in comments. A description where the author kept the template but wrote nothing would otherwise look non-empty.</details>

7. Why is a PR body safe to handle in a Node.js script but dangerous in `run: echo "${{ github.event.pull_request.body }}"`?
   <details><summary>Answer</summary>In Node.js it is a string value; nothing executes it unless you pass it to a shell or `eval`. In `run:` it becomes part of the shell script source.</details>

8. Why split the validator into a pure library and a thin CLI?
   <details><summary>Answer</summary>The library can be unit-tested with plain strings, no environment, files or exit codes. The CLI only translates between the runner (env, annotations, exit code) and the library.</details>

### Quiz (optional, up to 8 bonus points)

The practice questions above earn no points. For points, take the module quiz: 8 questions from a bank of 12, different from the ones above, each with one or more correct answers.

```bash
npm run quiz -- 05
```

Run it in your copy with `gh` logged in, on whatever branch you are on (uncommitted changes are fine). You do **not** create a branch or switch to one: at the end the command shows your score with explanations and asks "Open a PR with these answers? (Y/n)" (Enter = yes). Then it creates its own branch `quiz/05-<time>` from `origin/results` in a temporary folder, writes `progress/quiz/05.json`, pushes it and opens the PR `[05.quiz] Quiz` into `results`, and prints the PR link. Your folder and branches stay as they are. Merge the PR once course-check is green. Retake it as often as you like; the best attempt counts. `npm run quiz -- 05 --practice` tries it without submitting, and `npm run quiz -- 05 --submit` sends your last saved answers: after you answered **n** to "Open a PR with these answers?" (nothing is sent or scored until then), or if the push or the PR failed. Taking the quiz again replaces the saved answers. Details: [Points and levels](../../README.md#points-and-levels). The command writes a PR description that passes your 05.3 validator, so you do not edit it.
