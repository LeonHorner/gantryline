#!/usr/bin/env bash
# Waits for the check of the commit, so a release can be started right after a merge.
set -euo pipefail

deadline=$((SECONDS + CI_TIMEOUT_MINUTES * 60))
while true; do
  # A check that does not exist yet counts as running: jobs only appear once they can start.
  state=$(gh api --method GET "repos/$GITHUB_REPOSITORY/commits/$GITHUB_SHA/check-runs" \
    -f check_name="$CI_CHECK" -f filter=latest --jq '.check_runs[0].conclusion // "pending"')
  if [ "$state" = success ]; then exit 0; fi
  if [ "$state" != pending ]; then
    echo "::error::The check '$CI_CHECK' for $GITHUB_SHA is '$state'. Release again once it has succeeded on main."
    exit 1
  fi
  if [ "$SECONDS" -ge "$deadline" ]; then
    echo "::error::The check '$CI_CHECK' for $GITHUB_SHA has not finished within $CI_TIMEOUT_MINUTES minutes."
    exit 1
  fi
  echo "Waiting for the check '$CI_CHECK'."
  sleep 15
done
