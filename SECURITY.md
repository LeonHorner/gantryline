# Security policy

## Reporting a vulnerability

Report vulnerabilities privately through
[GitHub security advisories](https://github.com/LeonHorner/gantryline/security/advisories/new).
Do not open a public issue for a vulnerability.

Include the affected component, steps to reproduce and the potential impact.
Reports are acknowledged within seven days.

## Scope

The actions run in the workflows of other repositories, some of them with write
permissions. Relevant reports include, for example, untrusted text such as a
pull request title that is executed as code, credentials that reach a log or a
release, or a release that contains something other than the checked commit.

## Supported versions

Only the latest release receives security fixes. Published versions never
change; a fix is a new release.
