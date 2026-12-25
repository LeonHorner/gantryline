import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const script = new URL('../secret-scan/scan.sh', import.meta.url).pathname;
// Assembled here, so that the scan of this repository does not find it.
const secret = ['ghp', 'x7Kq2mZ9vB4nR8tL1wY6cJ3dF5hG0sPaQeUi'].join('_');

function repository(...commits) {
  const directory = mkdtempSync(join(tmpdir(), 'secret-scan-'));
  const git = (...args) => {
    const { status, stderr } = spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args], { cwd: directory, encoding: 'utf8' });
    assert.equal(status, 0, stderr);
  };
  git('init', '--quiet');
  for (const content of commits) {
    writeFileSync(join(directory, 'config.txt'), content);
    git('add', '.');
    git('commit', '--quiet', '--message', 'change');
  }
  return directory;
}

function scan(directory, env = {}) {
  const { status, stdout, stderr } = spawnSync('bash', [script], {
    encoding: 'utf8',
    env: { ...process.env, RUNNER_OS: 'Linux', RUNNER_ARCH: 'X64', RUNNER_TEMP: mkdtempSync(join(tmpdir(), 'runner-')), GITHUB_WORKSPACE: directory, ...env },
  });
  return { status, output: stdout + stderr };
}

test('accepts a history without secrets', () => {
  const { status, output } = scan(repository('name = example\n'));
  assert.equal(status, 0, output);
});

test('finds a secret that a later commit removed, without showing it', () => {
  const { status, output } = scan(repository(`token = "${secret}"\n`, 'name = example\n'));
  assert.equal(status, 1, output);
  assert.match(output, /config\.txt/u);
  assert.ok(!output.includes(secret));
});

test('accepts a finding that .gitleaksignore lists', () => {
  const directory = repository(`token = "${secret}"\n`);
  const [fingerprint] = scan(directory).output.match(/[0-9a-f]{40}:config\.txt:[\w-]+:\d+/u);
  writeFileSync(join(directory, '.gitleaksignore'), `${fingerprint}\n`);
  assert.equal(scan(directory).status, 0);
});

test('fails instead of passing where it cannot scan', () => {
  assert.equal(scan(mkdtempSync(join(tmpdir(), 'empty-'))).status, 1);
  assert.equal(scan(repository('name = example\n'), { RUNNER_OS: 'macOS' }).status, 1);
});
