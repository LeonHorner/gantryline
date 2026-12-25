# Gantryline

Shared release flow and pull request checks for GitHub repositories, maintained in one place. When a new version is released here, every connected project gets a pull request with the update.

## What it offers

| Action | Purpose |
| --- | --- |
| [`pr-title`](pr-title/action.yml) | Requires a Conventional Commit title, because releases derive the version from it. |
| [`reuse-checks`](reuse-checks/action.yml) | Lets `main` skip jobs when the merged pull request has already tested exactly the same content. |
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

2. Add the release. The project's own checks and builds run between the plan and the publication; nothing is published unless all of them succeed.

   ```yaml
   name: Release

   on:
     workflow_dispatch:
       inputs:
         channel: { type: choice, options: [beta, stable], default: beta }
         allow_minor: { type: boolean, default: true }
         allow_major: { type: boolean, default: false }

   permissions:
     contents: read

   concurrency:
     group: release

   jobs:
     plan:
       runs-on: ubuntu-24.04
       timeout-minutes: 40 # waits up to 30 minutes for a running CI
       permissions:
         contents: read
         checks: read # read the CI result of the commit
       outputs:
         version: ${{ steps.plan.outputs.version }}
       steps:
         - uses: actions/checkout@<commit> # v7.0.1
           with:
             fetch-depth: 0
             persist-credentials: false
         - id: plan
           uses: LeonHorner/gantryline/release-plan@<commit> # v1.0.0
           with:
             channel: ${{ inputs.channel }}
             allow-minor: ${{ inputs.allow_minor }}
             allow-major: ${{ inputs.allow_major }}

     build:
       needs: plan
       # Your checks and builds for needs.plan.outputs.version. Upload the files with
       # actions/upload-artifact, here as the artifact "app".

     publish:
       needs: [plan, build]
       runs-on: ubuntu-24.04
       permissions:
         contents: write # create the tag and the GitHub Release
         actions: read # download the files of this run
       steps:
         - uses: LeonHorner/gantryline/release-publish@<commit> # v1.0.0
           with:
             version: ${{ needs.plan.outputs.version }}
             files: |
               app/app.zip#The app
   ```

   Merges into `main` do not disturb a running release: it plans, builds and tags the commit it was started for. [How versions are derived and approved](docs/releasing.md) applies to every project.

3. Optionally skip repeated tests on `main`. Run `reuse-checks` in the CI workflow for `pull_request` and `push`, and name the jobs that `main` may skip. Jobs that `main` needs anyway, such as publishing images, stay without the condition.

   ```yaml
   jobs:
     reuse:
       runs-on: ubuntu-24.04
       permissions:
         contents: read
         actions: read # find the run of the merged pull request
         pull-requests: read # find the merged pull request
       outputs:
         reused: ${{ steps.reuse.outputs.reused }}
       steps:
         - id: reuse
           uses: LeonHorner/gantryline/reuse-checks@<commit> # v1.0.0
           with:
             jobs: |
               Tests

     tests:
       name: Tests
       needs: reuse
       if: needs.reuse.outputs.reused != 'true'
   ```

   The required check has to accept skipped jobs and needs `reuse` as well. If the content differs, or in any doubt, all jobs run. This needs squash merges that keep the pull request number in the title.

4. To receive updates, add `.github/gantryline.yml`:

   ```yaml
   # true: an update merges itself once all required checks have passed.
   # false: it waits for a person.
   autoMerge: true
   ```

   Then install the GitHub App of this repository in the project ([setup](docs/setup.md)). `autoMerge` also needs "Allow auto-merge" in the project's settings and at least one required check.

5. If the project uses Dependabot for GitHub Actions, add `LeonHorner/gantryline*` to its `ignore` list so that updates do not arrive twice.

The app only reaches projects of the account it belongs to. In other accounts, let Dependabot update the pinned references, or run your own copy of this repository.

## Maintain it

- [Set up the distribution](docs/setup.md)
- [Release a new version](docs/releasing.md)
- [Rules for changes](AGENTS.md)

## License

[Apache License 2.0](LICENSE). Whoever passes on Gantryline or a modified version has to keep the license and the credit in [NOTICE](NOTICE), and has to mark changed files.
