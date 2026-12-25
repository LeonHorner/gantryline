# AGENTS.md

Gantryline is used by other repositories, public and private. A mistake here reaches all of them.

- Repository content is in English. Pull request titles are Conventional Commits; releases derive the version from them.
- This repository is public. Never name a private project or put its content into code, tests, logs or issues.
- Text from pull requests, project files and inputs is untrusted: pass it to scripts through `env`, never through `${{ }}` inside `run`.
- Pin every action to a full commit SHA with its version in a comment. Give each job only the permissions it needs.
- Keep actions free of assumptions about one project. What only one project needs stays in that project.
- Renaming or removing an action, input or output is a breaking change (`!`).
- Published versions are never changed. To withdraw a bad one, revert the change and release again.
- The README and `docs/` address people who use the actions. Setup and operation of the maintainer's own projects do not belong there.
- Before a pull request: `npm run setup` once, then `npm test` (Node 26). New behavior needs a test.
- Work on a branch. Merges, releases and changes to repository settings belong to the owner.
