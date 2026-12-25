# Release a new version

Releases are started by the repository owner: **Actions > Release > Run workflow** on `main`. The commit needs a successful `ci` check. A release that is started while `ci` is running waits for it, at most 30 minutes.

The version follows from the pull request titles since the last release:

| Title | Release |
| --- | --- |
| `fix: …`, `perf: …` | patch |
| `feat: …` | minor, needs `allow_minor` |
| `feat!: …` or a `BREAKING CHANGE` footer | major, needs `allow_major` |
| everything else | none |

The first release is v1.0.0; its approval follows from the largest change so far. Betas need the same approval as stable releases.

- **stable** creates the release and then offers it to all connected projects.
- **beta** creates a pre-release such as `v1.1.0-beta.1`. It is not distributed; pin it by hand in one project to try it.

A change is breaking when a project has to adapt its workflow, for example when an input is renamed. Published versions are never changed. To withdraw a bad version, revert the change and release again.
