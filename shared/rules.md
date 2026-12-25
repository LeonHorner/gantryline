## Shared rules

These rules are the same in every project. Where the project's own rules in this file differ, they win.

### Content

- Use English for all repository content: code, comments, documentation, commits, pull requests and maintainer-authored issues, even when instructions are given in another language. Translate user-facing text the way the project does.
- Write neutrally and factually for readers without context: no references to private conversations, agent sessions or individuals.
- Never commit secrets, credentials, personal or production data, or machine-specific paths. Test data is synthetic, and examples use placeholders.
- Keep the project small. Add structure and dependencies only for a concrete, current need. Pin new dependencies to a version and check their license.
- Record decisions with their date and rationale where the project keeps them.

### Changes

- Read the issue, its acceptance criteria, its blocked-by relationships and related open pull requests before editing. Do not start an issue whose blocking issues are open unless asked. Track such dependencies only with GitHub's blocked-by relationships.
- Ask before choosing when a requirement is ambiguous, contradicts a recorded decision or needs a product choice.
- Never work directly on `main`. Keep a pull request to one coherent change without unrelated cleanup. Upgrade major versions of toolchains and frameworks in a pull request of their own.
- Tests and documentation change together with the behavior they describe. When a convention changes, update its rule or skill in the same pull request.

### Checks

- Never claim that a check passed without running it. Say what could not run and why.
- Never skip, disable or weaken a check, and never repeat it until it is green. Fix the cause or report it.
- If CI fails on `main`, fixing or reverting the cause comes before any other work.

### Git and pull requests

- The pull request title is an English Conventional Commit that describes the complete change. It becomes the squash commit and the release note. Use `!` or a `BREAKING CHANGE:` footer only for a breaking change.
- Update a branch by merging `main` into it. Never force-push, rewrite published history or discard the changes of others.
- Open pull requests and mark finished ones ready for review without asking, even though this starts the automatic checks.
- Merge, start a workflow by hand, release, deploy or change repository settings only when explicitly asked.
- Never submit an approving review. That is up to a person.

### Workflows

- Never use `pull_request_target`, `workflow_run` with code from a pull request, or self-hosted runners. Pull requests from forks get no secrets and only a read-only token.
- Give each workflow and job only the permissions it needs. Pin actions to a full commit SHA with the version in a comment.
- Pass untrusted values such as titles, branch names and issue text to scripts through `env`, never through `${{ }}` inside `run`.
- Never print secrets. Use them only in jobs that run on `main` or are started by a maintainer.

### Agent files

- `AGENTS.md` holds the rules for all agents. `CLAUDE.md` contains only the line `@AGENTS.md`; add no other tool-specific instruction files.
- Skills live in `.agents/skills/`. After adding, renaming or removing one, or changing its `name` or `description`, run `node .agents/sync-skills.mjs`, which writes the pointers in `.claude/skills/`.
- This block and the files marked as shared are maintained in [Gantryline](https://github.com/LeonHorner/gantryline) and overwritten by its updates. Change them there. What only this project needs belongs outside the block, or into the `PROJECT.md` next to a shared skill.
