#!/usr/bin/env bash
# Waits while the CI of the commit is running, so a release can be started right after a merge.
set -euo pipefail

idle=0
while true; do
  # A workflow that skips the check, for example because it was started by hand for something
  # else, leaves a newer result that says nothing about the commit.
  state=$(gh api --method GET "repos/$GITHUB_REPOSITORY/commits/$GITHUB_SHA/check-runs" \
    -f check_name="$CI_CHECK" -f filter=all -f per_page=100 \
    --jq '[.check_runs[] | select(.conclusion != "skipped")] | max_by(.id).conclusion // "pending"')
  if [ "$state" = success ]; then exit 0; fi
  if [ "$state" != pending ]; then
    echo "::error::The check '$CI_CHECK' for $GITHUB_SHA is '$state'. Release again once it has succeeded on main."
    exit 1
  fi

  # The check itself may only appear at the end of the CI, so the workflow runs show whether it is coming.
  running=$(gh api --method GET "repos/$GITHUB_REPOSITORY/actions/runs" \
    -f head_sha="$GITHUB_SHA" -f event=push -f per_page=100 --jq '[.workflow_runs[] | select(.status != "completed")] | length')
  if [ "$running" -gt 0 ]; then
    idle=0
    echo "The CI is still running."
  else
    # Right after a merge the run may not exist yet.
    idle=$((idle + 1))
    if [ "$idle" -gt 6 ]; then
      echo "::error::No CI is running for $GITHUB_SHA, and it has no result for the check '$CI_CHECK'."
      exit 1
    fi
    echo "No CI is running yet."
  fi
  sleep 10
done
