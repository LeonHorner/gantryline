import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../release-plan/require-ci.sh', import.meta.url));

/** Runs the script. Each step holds the state of the check and the number of active workflow runs. */
function requireCi(t, steps) {
  const directory = mkdtempSync(join(tmpdir(), 'gantryline-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  writeFileSync(join(directory, 'answers'), steps.flat().map(answer => `${answer}\n`).join(''));
  // Answers with the next line each time.
  writeFileSync(join(directory, 'gh'), '#!/usr/bin/env bash\nhead -n 1 answers\nsed -i 1d answers\n', { mode: 0o755 });
  writeFileSync(join(directory, 'sleep'), '#!/usr/bin/env bash\n', { mode: 0o755 });
  return spawnSync('bash', [script], {
    cwd: directory,
    encoding: 'utf8',
    env: { PATH: directory + delimiter + process.env.PATH, GITHUB_REPOSITORY: 'owner/project', GITHUB_SHA: 'abc', CI_CHECK: 'ci' },
  });
}

const running = ['pending', 1];
const nothing = ['pending', 0];

test('waits as long as the CI is running', t => {
  assert.equal(requireCi(t, [...Array(50).fill(running), ['success']]).status, 0);
});

test('waits for a run that starts shortly after the merge', t => {
  assert.equal(requireCi(t, [nothing, nothing, running, nothing, ['success']]).status, 0);
});

test('stops at a failed check', t => {
  const { status, stdout } = requireCi(t, [running, ['failure']]);
  assert.equal(status, 1);
  assert.match(stdout, /is 'failure'/u);
});

test('stops when no CI runs for the commit', t => {
  const { status, stdout } = requireCi(t, Array(20).fill(nothing));
  assert.equal(status, 1);
  assert.match(stdout, /No CI is running for abc/u);
});
