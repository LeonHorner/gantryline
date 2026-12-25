import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../release-publish/publish.sh', import.meta.url));

// Stands in for gh: records the calls and answers like GitHub.
const gh = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$CALLS"
case "$*" in
  *matching-refs*) printf '%s' "$EXISTING" ;;
  "run download"*)
    if [ "$5" = app ] || [ "$5" = release-notes ]; then mkdir -p "$7"; echo content > "$7/$5.zip"; else exit 1; fi ;;
  *commits/*) printf '%s' "$TAG_COMMIT" ;;
esac
`;

function publish(t, env) {
  const directory = mkdtempSync(join(tmpdir(), 'gantryline-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  writeFileSync(join(directory, 'gh'), gh, { mode: 0o755 });
  const calls = join(directory, 'calls');
  const { status, stdout } = spawnSync('bash', [script], {
    cwd: directory,
    encoding: 'utf8',
    env: {
      PATH: directory + delimiter + process.env.PATH, CALLS: calls, EXISTING: '', TAG_COMMIT: 'abc', GITHUB_SHA: 'abc',
      GITHUB_STEP_SUMMARY: join(directory, 'summary'), GH_REPO: 'owner/project', GITHUB_RUN_ID: '7', FILES: '', VERSION: '1.2.0', ...env,
    },
  });
  let create = '';
  try {
    create = readFileSync(calls, 'utf8').split('\n').find(call => call.startsWith('release create')) ?? '';
  } catch { /* gh was never called */ }
  return { status, stdout, create };
}

test('publishes the built commit as the latest release', t => {
  const { status, create } = publish(t, { FILES: 'app/app.zip#The app\n' });
  assert.equal(status, 0);
  assert.equal(create, 'release create v1.2.0 app/app.zip#The app --target abc --title v1.2.0 --notes-file release-notes/release-notes.md --latest');
});

test('publishes a beta as a pre-release', t => {
  assert.match(publish(t, { VERSION: '1.2.0-beta.3' }).create, /--prerelease --latest=false$/u);
});

test('publishes nothing for an existing tag, a missing file or a wrong version', t => {
  for (const env of [{ EXISTING: 'refs/tags/v1.2.0' }, { FILES: 'app/missing.zip' }, { FILES: 'missing/app.zip' }, { VERSION: '1.2' }, { VERSION: '' }]) {
    const { status, create } = publish(t, env);
    assert.deepEqual([status, create], [1, ''], JSON.stringify(env));
  }
});

test('reports a tag that points to another commit', t => {
  const { status, stdout } = publish(t, { TAG_COMMIT: 'def' });
  assert.equal(status, 1);
  assert.match(stdout, /does not point to abc/u);
});
