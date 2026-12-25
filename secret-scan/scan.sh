#!/usr/bin/env bash
# Scans the commits that are checked out. In a shallow clone, the oldest commit stands for all files it contains.
set -euo pipefail

version=8.30.1
checksum=551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb

if [ "$RUNNER_OS-$RUNNER_ARCH" != Linux-X64 ]; then
  echo "::error::secret-scan needs a Linux x64 runner."
  exit 1
fi
if ! git -C "$GITHUB_WORKSPACE" rev-parse --verify --quiet HEAD > /dev/null; then
  echo "::error::Check out the repository before secret-scan."
  exit 1
fi

directory=$(mktemp -d "$RUNNER_TEMP/gitleaks.XXXXXX")
archive="gitleaks_${version}_linux_x64.tar.gz"
curl --proto '=https' --tlsv1.2 --retry 3 -fsSL -o "$directory/$archive" \
  "https://github.com/gitleaks/gitleaks/releases/download/v${version}/${archive}"
echo "${checksum}  ${directory}/${archive}" | sha256sum --check --quiet
tar -xzf "$directory/$archive" -C "$directory" gitleaks

cd "$GITHUB_WORKSPACE"
if ! "$directory/gitleaks" git . --redact --no-banner --verbose --exit-code 1; then
  echo "::error::Secrets found, or the scan failed. Revoke a real secret first; removing it from the files is not enough. List false positives by their fingerprint in .gitleaksignore."
  exit 1
fi
