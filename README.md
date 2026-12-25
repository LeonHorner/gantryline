# Gantryline

Shared release flow and pull request checks for GitHub repositories, maintained in one place. When a new version is released here, every connected project gets a pull request with the update.

## What it offers

| Action | Purpose |
| --- | --- |
| [`pr-title`](pr-title/action.yml) | Requires a Conventional Commit title, because releases derive the version from it. |
| [`release-plan`](release-plan/action.yml) | Determines the next version and its notes, and stops a release that is not allowed or has not passed CI. |
| [`release-publish`](release-publish/action.yml) | Creates the tag and the GitHub Release with its files in one step. |

Projects keep their own workflows and call these actions, so the names of their checks do not change.

## Use it in a project

1. Add the title check. Pin the commit of the [latest release](../../releases/latest); later updates arrive as pull requests.

   ```yaml
   name: PR title

   on:
     pull_request:
       types: [opened, edited, reopened, synchronize]

   permissions:
     contents: read

   jobs:
     pr-title:
       name: pr-title
       runs-on: ubuntu-24.04
       timeout-minutes: 5
       steps:
         - uses: LeonHorner/gantryline/pr-title@<commit> # v1.0.0
   ```

2. For releases, use [this repository's own workflow](.github/workflows/release.yml) as the example. Replace `./release-plan` and `./release-publish` with pinned references, put your build and your own checks between them, and drop the last step. Nothing is published unless all of them succeed. Merges into `main` do not disturb a running release: it plans, builds and tags the commit it was started for.

3. To receive updates, add `.github/gantryline.yml`:

   ```yaml
   # true: an update merges itself once all required checks have passed.
   # false: it waits for a person.
   autoMerge: true
   ```

   Then install the GitHub App of this repository in the project ([setup](docs/setup.md)). `autoMerge` also needs "Allow auto-merge" in the project's settings and at least one required check.

4. If the project uses Dependabot for GitHub Actions, add `LeonHorner/gantryline*` to its `ignore` list so that updates do not arrive twice.

The app only reaches projects of the account it belongs to. In other accounts, let Dependabot update the pinned references, or run your own copy of this repository.

## Maintain it

- [Set up the distribution](docs/setup.md)
- [Release a new version](docs/releasing.md)
- [Rules for changes](AGENTS.md)

## License

[Apache License 2.0](LICENSE). Whoever passes on Gantryline or a modified version has to keep the license and the credit in [NOTICE](NOTICE), and has to mark changed files.
