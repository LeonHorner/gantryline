# Gantryline

Release flow and pull request checks for GitHub repositories, as ready-made actions, shared rules for coding agents, and a script for repository settings. Your project keeps its own workflows, builds and checks, and takes the parts it needs.

## What it offers

| Action | Purpose |
| --- | --- |
| [`pr-title`](pr-title/action.yml) | Requires a Conventional Commit title, because releases derive the version from it. |
| [`release-plan`](release-plan/action.yml) | Determines the next version and its notes, and stops a release that is not allowed or has not passed CI. |
| [`release-publish`](release-publish/action.yml) | Creates the tag and the GitHub Release with its files in one step. |
| [`reuse-checks`](reuse-checks/action.yml) | Lets `main` skip jobs when the merged pull request has already tested exactly the same content. |
| [`secret-scan`](secret-scan/action.yml) | Fails when a commit contains credentials, such as tokens or private keys. |

Every action works on its own. Pin the commit of the [latest release](../../releases/latest) instead of `<commit>`.

## Check pull request titles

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

## Release

The project's own checks and builds run between the plan and the publication. Nothing is published unless all of them succeed.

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
    permissions:
      contents: read
      checks: read # read the CI result of the commit
      actions: read # see whether the CI is still running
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

Merges into `main` do not disturb a running release: it plans, builds and tags the commit it was started for. If the `ci` check of that commit is still running, the release waits for it. See [versions and approvals](docs/versions.md).

`release-plan` stores the notes as `release-notes.md` in the artifact `release-notes`, and `release-publish` takes them from there. To add your own text, such as download links, or to build the notes into your app, change the file in a step after `release-plan` and upload it again under the same name with `overwrite: true`.

## Skip repeated tests on main

Run `reuse-checks` in the CI workflow for `pull_request` and `push`, and name the jobs that `main` may skip. Jobs that `main` needs anyway, such as publishing images, stay without the condition.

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

## Find leaked credentials

`secret-scan` runs [gitleaks](https://github.com/gitleaks/gitleaks) on everything that is checked out, so check out the full history. It needs a Linux x64 runner.

```yaml
  secrets:
    name: Secret scan
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@<commit> # v7.0.1
        with:
          fetch-depth: 0
          persist-credentials: false
      - uses: LeonHorner/gantryline/secret-scan@<commit> # v1.2.0
```

Revoke a real credential before you remove it, because it stays readable in the history. Put the fingerprint of a false positive from the log into `.gitleaksignore`. Your own rules go into `.gitleaks.toml`.

## Rules and skills for coding agents

The folder [`shared`](shared) contains rules, skills and a pull request template that do not depend on a language or framework. Copy what you want to use:

| From | To | Purpose |
| --- | --- | --- |
| [`rules.md`](shared/rules.md) | `AGENTS.md`, between `<!-- gantryline:start -->` and `<!-- gantryline:end -->` | Git, pull requests, checks and workflow security |
| [`pull_request_template.md`](shared/pull_request_template.md) | `.github/pull_request_template.md`, between the same markers | Summary, test cases, validation and open points |
| [`skills/<name>`](shared/skills) | `.agents/skills/<name>` | Implementing issues, testing, UX design and usability reviews |
| [`sync-skills.mjs`](shared/sync-skills.mjs) | `.agents/sync-skills.mjs` | Makes the skills available to Claude Code; run it with `--check` in your CI |

Add a `PROJECT.md` next to each shared skill with what is special in your project, such as test commands or your users' top tasks. The shared text then stays unchanged, and a newer version can simply replace it. Your own rules in `AGENTS.md` and your own sections of the pull request template stand outside the markers; your rules win over the shared ones.

## Repository settings

A script compares the settings of a repository with a common standard, shows the differences and changes them after you confirm. It needs Node 26, admin access and either the [GitHub CLI](https://cli.github.com) with a login or a token in `GITHUB_TOKEN`.

```sh
git clone https://github.com/LeonHorner/gantryline && cd gantryline
npm run setup
npm run settings -- <owner>/<repository>
```

| Area | Standard |
| --- | --- |
| Merging | Squash only, with the title and description of the pull request as commit message; auto-merge allowed; branches are deleted after the merge |
| Default branch | Changes only through pull requests with resolved conversations, the required checks and no new CodeQL findings of high severity, without updating the branch first; no force-push, no deletion |
| Releases | Tags `v*` cannot be changed or deleted; published releases are immutable |
| Workflows | Actions have to be pinned to a full commit SHA; read-only token by default; they cannot approve pull requests |
| Security | Dependabot alerts and security updates, secret scanning with push protection, private vulnerability reporting, CodeQL |

The script only adds what is missing: your other rules, rulesets and exceptions stay. It names features that GitHub does not offer for the repository, such as CodeQL for many private ones. Set what differs in your project in `.github/gantryline.yml`:

```yaml
settings:
  checks: [ci] # required checks, by default ci and pr-title
  codeql: [actions, javascript-typescript] # or false; by default GitHub chooses the languages
```

Require a check only once it runs on every pull request, otherwise nothing can be merged.

## Stay up to date

Dependabot proposes new versions of the actions as pull requests. Rules, skills and the pull request template are copies; compare them with the [latest release](../../releases/latest) from time to time. Add this to `.github/dependabot.yml`:

```yaml
version: 2
updates:
  - package-ecosystem: github-actions
    directory: /
    schedule:
      interval: weekly
```

## Contribute

Changes follow the rules in [AGENTS.md](AGENTS.md).

## License

[Apache License 2.0](LICENSE). Whoever passes on Gantryline or a modified version has to keep the license and the credit in [NOTICE](NOTICE), and has to mark changed files.
