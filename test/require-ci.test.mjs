import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../release-plan/require-ci.sh', import.meta.url));

/** Runs the script while the check goes through the given states. */
function requireCi(t, states, minutes = '30') {
  const directory = mkdtempSync(join(tmpdir(), 'gantryline-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  writeFileSync(join(directory, 'states'), states.map(state => `${state}\n`).join(''));
  // Answers with the next state each time.
  writeFileSync(join(directory, 'gh'), '#!/usr/bin/env bash\nhead -n 1 states\nsed -i 1d states\n', { mode: 0o755 });
  writeFileSync(join(directory, 'sleep'), '#!/usr/bin/env bash\n', { mode: 0o755 });
  return spawnSync('bash', [script], {
    cwd: directory,
    encoding: 'utf8',
    env: {
      PATH: directory + delimiter + process.env.PATH, GITHUB_REPOSITORY: 'owner/project', GITHUB_SHA: 'abc',
      CI_CHECK: 'ci', CI_TIMEOUT_MINUTES: minutes,
    },
  });
}

test('waits for a running check', t => {
  assert.equal(requireCi(t, ['pending', 'pending', 'success']).status, 0);
});

test('stops at a failed check', t => {
  const { status, stdout } = requireCi(t, ['pending', 'failure', 'success']);
  assert.equal(status, 1);
  assert.match(stdout, /is 'failure'/u);
});

test('stops waiting after the limit', t => {
  const { status, stdout } = requireCi(t, ['pending', 'success'], '0');
  assert.equal(status, 1);
  assert.match(stdout, /not finished within 0 minutes/u);
});
