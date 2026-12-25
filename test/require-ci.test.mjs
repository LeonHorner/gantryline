import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../release-plan/require-ci.sh', import.meta.url));

const checks = (...conclusions) => ({ check_runs: conclusions.map((conclusion, id) => ({ id, conclusion })) });
const runs = (...states) => ({ workflow_runs: states.map(status => ({ status })) });

/** Runs the script. The answers of GitHub alternate between the check and the workflow runs. */
function requireCi(t, answers) {
  const directory = mkdtempSync(join(tmpdir(), 'gantryline-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  writeFileSync(join(directory, 'answers'), answers.flat().map(answer => `${JSON.stringify(answer)}\n`).join(''));
  // Answers with the next line each time and applies the filter, which is the last argument.
  writeFileSync(join(directory, 'gh'), '#!/usr/bin/env bash\nhead -n 1 answers | jq -r "${@: -1}"\nsed -i 1d answers\n', { mode: 0o755 });
  writeFileSync(join(directory, 'sleep'), '#!/usr/bin/env bash\n', { mode: 0o755 });
  return spawnSync('bash', [script], {
    cwd: directory,
    encoding: 'utf8',
    env: { PATH: directory + delimiter + process.env.PATH, GITHUB_REPOSITORY: 'owner/project', GITHUB_SHA: 'abc', CI_CHECK: 'ci' },
  });
}

const running = [checks(), runs('in_progress', 'completed')];
const nothing = [checks(), runs('completed')];

test('waits as long as the CI is running', t => {
  assert.equal(requireCi(t, [...Array(50).fill(running), checks('success')]).status, 0);
});

test('waits for a run that starts shortly after the merge', t => {
  assert.equal(requireCi(t, [nothing, nothing, running, nothing, checks('success')]).status, 0);
});

test('stops at a failed check', t => {
  const { status, stdout } = requireCi(t, [running, checks('failure')]);
  assert.equal(status, 1);
  assert.match(stdout, /is 'failure'/u);
});

test('uses the newest result that was not skipped', t => {
  assert.equal(requireCi(t, [checks('failure', 'success', 'skipped')]).status, 0);
  assert.equal(requireCi(t, [checks('success', 'failure')]).status, 1);
  assert.equal(requireCi(t, [checks('success', null), runs('in_progress'), checks('success', 'success')]).status, 0);
});

test('stops when no CI runs for the commit', t => {
  const { status, stdout } = requireCi(t, Array(20).fill(nothing));
  assert.equal(status, 1);
  assert.match(stdout, /No CI is running for abc/u);
});
