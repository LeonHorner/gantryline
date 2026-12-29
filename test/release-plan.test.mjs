import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { test } from 'node:test';
import { plan } from '../release-plan/plan.mjs';
import { assertApproved, channelVersion } from '../release-plan/rules.mjs';

test('minor and major releases need their own approval, patch releases none', () => {
  const none = { ALLOW_MINOR: 'false', ALLOW_MAJOR: 'false' };
  assert.doesNotThrow(() => assertApproved('patch', none));
  assert.throws(() => assertApproved('minor', { ...none, ALLOW_MAJOR: 'true' }), /allow_minor/u);
  assert.throws(() => assertApproved('major', { ...none, ALLOW_MINOR: 'true' }), /allow_major/u);
  assert.throws(() => assertApproved('minor', {}), /allow_minor/u);
  assert.throws(() => assertApproved(undefined, { ALLOW_MINOR: 'true', ALLOW_MAJOR: 'true' }), /Unsupported/u);
});

test('betas count up per base version', () => {
  const tags = ['v1.0.0', 'v1.1.0-beta.2', 'v1.1.0-beta.10', 'v1.1.0-beta.x', 'v1.1.01-beta.40', 'v11.1.0-beta.50'];
  assert.equal(channelVersion('beta', '1.0.0', [], []), '1.0.0-beta.1');
  assert.equal(channelVersion('beta', '1.1.0', tags, ['v1.0.0']), '1.1.0-beta.11');
  assert.throws(() => channelVersion('beta', '1.1.0', tags, ['v1.1.0-beta.10']), /already published/u);
  assert.throws(() => channelVersion('nightly', '1.1.0', [], []), /must be stable or beta/u);
});

// Runs the real semantic-release against a local repository.
function repository(t) {
  const directory = mkdtempSync(join(tmpdir(), 'gantryline-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const remote = join(directory, 'remote.git');
  const cwd = join(directory, 'work');
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args], { cwd, stdio: 'pipe' });
  execFileSync('git', ['init', '--bare', '-b', 'main', remote], { stdio: 'pipe' });
  execFileSync('git', ['clone', remote, cwd], { stdio: 'pipe' });
  return {
    commit(message, tag) {
      git('commit', '--allow-empty', '-m', message);
      if (tag) git('tag', tag);
      git('push', '--tags', 'origin', 'HEAD:main');
    },
    // Someone merges after the release has checked out its commit.
    mergeElsewhere(message) {
      const other = join(directory, 'other');
      execFileSync('git', ['clone', remote, other], { stdio: 'pipe' });
      git('-C', other, 'commit', '--allow-empty', '-m', message);
      git('-C', other, 'push', 'origin', 'HEAD:main');
    },
    plan(env) {
      const silent = () => new Writable({ write: (_chunk, _encoding, done) => done() });
      const ci = { GITHUB_ACTIONS: 'true', GITHUB_REF: 'refs/heads/main', GITHUB_EVENT_NAME: 'workflow_dispatch' };
      return plan({ cwd, repositoryUrl: 'https://github.com/owner/project.git', env: { PATH: process.env.PATH, ...ci, ...env }, stdout: silent(), stderr: silent() });
    },
  };
}

test('plans a stable release from the commits since the last one', async t => {
  const repo = repository(t);
  repo.commit('feat: first', 'v1.0.0');
  repo.commit('fix: repair');
  repo.commit('feat(app): add more');
  await assert.rejects(repo.plan({ CHANNEL: 'stable' }), /allow_minor/u);
  const result = await repo.plan({ CHANNEL: 'stable', ALLOW_MINOR: 'true' });
  assert.deepEqual([result.version, result.baseVersion], ['1.1.0', '1.1.0']);
  assert.match(result.notes, /add more[^]*repair/u);
  assert.doesNotMatch(result.notes, /first/u);
});

test('only a breaking change footer in capitals causes a major release', async t => {
  const repo = repository(t);
  repo.commit('feat: first', 'v1.0.0');
  repo.commit('fix: explain\n\nBreaking change: this is only prose');
  const patch = await repo.plan({ CHANNEL: 'stable' });
  assert.equal(patch.version, '1.0.1');
  assert.doesNotMatch(patch.notes, /BREAKING CHANGES/u);

  for (const [footer, text] of [['BREAKING CHANGE', 'old data is lost'], ['BREAKING-CHANGE', 'old settings are lost']]) {
    repo.commit(`fix: replace\n\n${footer}: ${text}`);
    const major = await repo.plan({ CHANNEL: 'stable', ALLOW_MAJOR: 'true' });
    assert.equal(major.version, '2.0.0');
    assert.match(major.notes, new RegExp(`BREAKING CHANGES[^]*${text}`, 'u'));
  }
});

test('plans betas with approval and with their own heading', async t => {
  const repo = repository(t);
  repo.commit('feat: first', 'v1.0.0');
  repo.commit('feat!: replace', 'v2.0.0-beta.1');
  await assert.rejects(repo.plan({ CHANNEL: 'beta', ALLOW_MAJOR: 'true' }), /already published/u);
  repo.commit('fix: repair');
  await assert.rejects(repo.plan({ CHANNEL: 'beta', ALLOW_MINOR: 'true' }), /allow_major/u);
  const result = await repo.plan({ CHANNEL: 'beta', ALLOW_MAJOR: 'true' });
  assert.deepEqual([result.version, result.baseVersion], ['2.0.0-beta.2', '2.0.0']);
  assert.match(result.notes, /^## 2\.0\.0-beta\.2\n/u);
});

test('the first stable release needs the major approval, its betas none, whatever the changes', async t => {
  const repo = repository(t);
  const minor = { ALLOW_MINOR: 'true' };
  const major = { ALLOW_MAJOR: 'true' };
  repo.commit('feat: first');
  await assert.rejects(repo.plan({ CHANNEL: 'stable', ...minor }), /allow_major/u);
  assert.equal((await repo.plan({ CHANNEL: 'beta' })).version, '1.0.0-beta.1');
  repo.commit('feat!: replace', 'v1.0.0-beta.1');
  repo.commit('fix: replace more\n\nBREAKING CHANGE: old data is lost');
  assert.equal((await repo.plan({ CHANNEL: 'beta' })).version, '1.0.0-beta.2');
  await assert.rejects(repo.plan({ CHANNEL: 'stable', ...minor }), /allow_major/u);
  assert.equal((await repo.plan({ CHANNEL: 'stable', ...major })).version, '1.0.0');
});

test('a merge during the release neither stops nor changes it', async t => {
  const repo = repository(t);
  repo.commit('feat: first', 'v1.0.0');
  repo.commit('fix: repair');
  repo.mergeElsewhere('feat!: replace');
  const { version, notes } = await repo.plan({ CHANNEL: 'stable' });
  assert.equal(version, '1.0.1');
  assert.doesNotMatch(notes, /replace/u);
  assert.match(notes, /https:\/\/github\.com\/owner\/project\/compare\/v1\.0\.0\.\.\.v1\.0\.1/u);
});

test('refuses a release without releasable changes', async t => {
  const repo = repository(t);
  repo.commit('feat: first', 'v1.0.0');
  repo.commit('docs: explain');
  await assert.rejects(repo.plan({ CHANNEL: 'stable' }), /Nothing to release/u);
});
