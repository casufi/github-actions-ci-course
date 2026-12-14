# Optional: an AI mentor for your pull requests

course-check grades every task automatically. If you also want feedback like a human mentor would give (why something is fragile, what a senior engineer would do differently, which doc to read next), you can ask an AI agent to review your PRs.

This is optional. The course does not need it, and it changes nothing in your score.

## How it works

The repository already holds everything an agent needs. You only set up the tool you want to use.

| File | What it is | Who reads it |
| --- | --- | --- |
| [`REVIEW.md`](../REVIEW.md) | The mentor review guidelines: what to check, in which order, how to write comments, and the main rule: never post the solution. | Claude Code (Code Review and `/code-review`), and any agent you point at it |
| [`AGENTS.md`](../AGENTS.md) | General rules for agents in this repo: be a tutor, not a ghostwriter; do not edit course files. Its *Code Review Rules* section summarizes `REVIEW.md`. | [AGENTS.md](https://agents.md/) is a shared format read by Codex, GitHub Copilot, Cursor and many others |
| [`CLAUDE.md`](../CLAUDE.md) | Imports `AGENTS.md` for Claude Code. | Claude Code |
| [`GEMINI.md`](../GEMINI.md) | Imports `AGENTS.md` for Gemini CLI. | Gemini CLI |

All of these are course files: a task PR must not change them, so you can't make the reviewer more lenient by accident.

Because of `AGENTS.md`, an agent you use while working on a task should help you understand and debug, but refuse to write the task's solution for you. That is on purpose. If you want an agent to do something else in this repo, tell it so; just don't let it do the tasks.

## Choose a tool

Pick one. Each needs its own account or plan; check the vendor's page for what your plan includes. If your copy is public, the code you share with the tool is public anyway; if it is private, check what the tool's privacy settings allow before you connect it.

### Any agent with a terminal (works everywhere)

This works with any coding agent that can run commands in your local clone: Claude Code, Codex CLI, Gemini CLI, Cursor, Aider, opencode and others. You need the [GitHub CLI](https://cli.github.com/) signed in.

1. Open your PR.
2. In your local clone, start the agent and give it this prompt (replace `123` with your PR number):

   ```text
   Review pull request 123 as a mentor, following REVIEW.md in this repository.
   Use `gh pr view 123` and `gh pr diff 123` to read it, and `gh pr checks 123` for the course-check result.
   Read the task from the PR title tag in modules/*/README.md first.
   Do not change any files. Show me the review here.
   ```

3. Read the review, fix what you agree with, push.

If you want the review on the PR itself, add to the prompt: *"Then post it as one PR comment with `gh pr comment 123 --body-file <file>`."* The comment will be posted as you, so start it with a line saying it was written by an AI.

### Claude Code

- **In the terminal:** run the [`/code-review`](https://code.claude.com/docs/en/code-review-local) command in your clone, or use the prompt above. Claude Code reads `CLAUDE.md` (and through it `AGENTS.md`), and `/code-review` follows the root `REVIEW.md`.
- **On every PR, automatically:** set up [Code Review](https://code.claude.com/docs/en/code-review-setup) on your repository. It reads `REVIEW.md` from the base or default branch, never from the PR itself ([details](https://code.claude.com/docs/en/code-review-customize#which-branch-review-md-is-read-from)), so sync the course into `results` first.

### GitHub Copilot

- [Request a review from Copilot](https://docs.github.com/en/copilot/how-tos/copilot-on-github/use-copilot-agents/copilot-code-review) on your PR: in the **Reviewers** menu choose **Copilot**. You can also turn on automatic reviews there.
- Copilot code review reads [`AGENTS.md`](https://docs.github.com/en/copilot/tutorials/customize-code-review). It reads it from your PR's branch, which is one more reason course-check fails a PR that edits it.

### OpenAI Codex

- Connect your repository to Codex and turn on code review, then comment `@codex review` on a PR, or turn on automatic reviews ([setup](https://learn.chatgpt.com/docs/third-party/github)).
- Codex applies the rules under `## Code Review Rules` in `AGENTS.md` ([how review rules work](https://developers.openai.com/blog/custom-code-review-rules-for-codex)).
- Codex reviews focus on serious issues, so expect fewer teaching comments than with the terminal prompt.

### Gemini CLI

- Use the terminal prompt above. Gemini CLI loads `GEMINI.md`, which imports `AGENTS.md` ([GEMINI.md and imports](https://geminicli.com/docs/cli/gemini-md)).

### Cursor and other editors

- Cursor and most other agent editors read `AGENTS.md` from the repository root. Use the terminal prompt above in the editor's agent chat.

## Getting the most out of it

- **Try first, review second.** Ask for a review once you think the task is done and course-check is green or you are stuck. An agent reviewing every half-finished push teaches less.
- **Argue back.** If you disagree with a comment, ask the agent why, or check the linked docs. Agents can be wrong, especially about action versions that changed recently. The official docs win.
- **Ask follow-up questions** in the same session: "What would break if I removed this `concurrency` block?" is a better use of a mentor than asking for the fix.
- The review is advice. Merge when course-check passes and you are happy with your own answer.
