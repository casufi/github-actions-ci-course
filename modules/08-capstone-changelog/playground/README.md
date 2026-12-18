# Module 08 playground

- `CHANGELOG.md`: the changelog your bots maintain. Replace `OWNER/REPO` in the links with your repository.
- `src/changelog.mjs`: your library (task 08.2).
- `scripts/update-changelog.mjs`: the Unreleased bot's CLI (task 08.3).
- `scripts/release.mjs`: the release CLI (task 08.4).
- `test/`: your tests.

The PR description parser comes from module 05. From a file in `src/` or `scripts/`, import it as `../../../05-reading-pr-data/playground/src/pr-description.mjs`.
The push helper comes from module 06. Workflows run it from the repository root: `node modules/06-committing-bots/playground/scripts/push-with-retry.mjs ...`.
