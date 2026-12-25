#!/usr/bin/env bash
set -euo pipefail

if ! [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-beta\.[1-9][0-9]*)?$ ]]; then
  echo "::error::'$VERSION' is not a release version."
  exit 1
fi
tag="v$VERSION"

cd "$(mktemp -d)"
gh run download "$GITHUB_RUN_ID" --name release-notes --dir release-notes

assets=()
while IFS= read -r file; do
  if [ -z "$file" ]; then continue; fi
  artifact="${file%%/*}"
  if [ ! -d "$artifact" ]; then gh run download "$GITHUB_RUN_ID" --name "$artifact" --dir "$artifact"; fi
  if [ ! -s "${file%%#*}" ]; then
    echo "::error::The release file '${file%%#*}' is missing or empty."
    exit 1
  fi
  assets+=("$file")
done <<< "$FILES"

# gh would silently reuse an existing tag, which may point to another commit.
existing=$(gh api "repos/$GH_REPO/git/matching-refs/tags/$tag" --jq ".[] | select(.ref == \"refs/tags/$tag\") | .ref")
if [ -n "$existing" ]; then
  echo "::error::The tag $tag already exists."
  exit 1
fi

kind=(--latest)
if [[ "$VERSION" == *-* ]]; then kind=(--prerelease --latest=false); fi
# The tag belongs to the commit that was built, also when main has moved on.
gh release create "$tag" ${assets[@]+"${assets[@]}"} --target "$GITHUB_SHA" --title "$tag" --notes-file release-notes/release-notes.md "${kind[@]}"

if [ "$(gh api "repos/$GH_REPO/commits/$tag" --jq .sha)" != "$GITHUB_SHA" ]; then
  echo "::error::The tag $tag does not point to $GITHUB_SHA. Inspect the release before using it."
  exit 1
fi
gh release view "$tag" --json url --jq .url >> "$GITHUB_STEP_SUMMARY"
