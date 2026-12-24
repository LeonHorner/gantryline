import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { isConventionalTitle } from '../pr-title/check.mjs';

test('accepts Conventional Commit titles', () => {
  for (const title of ['feat(app): add rest timer', 'fix: Keep the balance', 'style: reformat', 'feat(storage-sqlite)!: drop old backups']) {
    assert.ok(isConventionalTitle(title), title);
  }
});

test('rejects other titles', () => {
  for (const title of ['', 'Add budgets', 'Feat: add', 'feat:add', 'feat: ', 'feat(Mobile App): add', 'feature: add', 'Revert "feat: add"']) {
    assert.ok(!isConventionalTitle(title), title);
  }
});

test('the command fails for a wrong title only', () => {
  const run = TITLE => spawnSync(process.execPath, [fileURLToPath(new URL('../pr-title/check.mjs', import.meta.url))], { env: { TITLE } }).status;
  assert.equal(run('feat: add'), 0);
  assert.equal(run('$(exit 0)'), 1);
});
