# Versions and approvals

`release-plan` derives the version from the titles of the squash-merged pull requests since the last stable release:

| Title | Release |
| --- | --- |
| `fix: …`, `perf: …` | patch |
| `feat: …` | minor, needs `allow-minor` |
| `feat!: …` or a `BREAKING CHANGE:` footer in capitals | major, needs `allow-major` |
| everything else | none |

The first release is v1.0.0 whatever the titles say. It always needs `allow-major`, its betas need no approval, also after breaking changes. After that, betas need the same approval as stable releases.

- **stable** publishes for example `v1.1.0` as the latest release.
- **beta** publishes a pre-release such as `v1.1.0-beta.1` and counts up. It influences neither the version nor the notes of the stable release.

A release stops before anything is built if

- someone other than the repository owner starts it, or it is not started on `main`,
- the `ci` check of the commit has failed, or no CI ran for the commit. While the CI is still running, the release waits for it,
- there is nothing to release, or the approval is missing.
