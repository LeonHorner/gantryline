import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import semanticRelease from 'semantic-release';
import { assertApproved, channelNotes, channelVersion } from './rules.mjs';

const conventional = {
  preset: 'conventionalcommits',
  // By default any spelling counts, so a line of ordinary text could cause a major release.
  parserOpts: { notesPattern: keywords => new RegExp(`^(${keywords}):[ \\t]+(.+)$`, 'u') },
};

/** Always a dry run: nothing is tagged before the builds exist. */
export async function plan(options) {
  const snapshot = mkdtempSync(join(tmpdir(), 'release-plan-'));
  try {
    return await planFrom(snapshot, options);
  } finally {
    rmSync(snapshot, { recursive: true, force: true });
  }
}

/**
 * semantic-release gives up when main has moved on since the checkout. It therefore works in a
 * clone of the checkout that stands in for GitHub, so a merge during the release changes nothing.
 */
async function planFrom(cwd, { cwd: checkout, env: { GH_TOKEN, GITHUB_TOKEN, ...env }, repositoryUrl, stdout, stderr }) {
  execFileSync('git', ['clone', '--quiet', '--no-checkout', checkout, cwd]);
  execFileSync('git', ['config', `url.${pathToFileURL(cwd).href}.insteadOf`, repositoryUrl], { cwd });
  const result = await semanticRelease(
    {
      branches: ['main'],
      tagFormat: 'v${version}',
      repositoryUrl,
      dryRun: true,
      plugins: [
        ['@semantic-release/commit-analyzer', conventional],
        ['@semantic-release/release-notes-generator', conventional],
      ],
    },
    { cwd, env, stdout, stderr },
  );
  if (!result) throw new Error('Nothing to release: no feat, fix or perf since the last release.');

  const { lastRelease, nextRelease } = result;
  // The first release is always 1.0.0, whatever the commits say. Its betas need no approval.
  if (lastRelease.version) assertApproved(nextRelease.type, env);
  else if (env.CHANNEL === 'stable') assertApproved('major', env);
  const tags = (...filter) =>
    execFileSync('git', ['tag', '--list', 'v*', ...filter], { cwd, encoding: 'utf8' }).split('\n').filter(Boolean);
  const version = channelVersion(env.CHANNEL, nextRelease.version, tags(), tags('--points-at', 'HEAD'));
  return { version, baseVersion: nextRelease.version, notes: channelNotes(env.CHANNEL, nextRelease.notes ?? '', version) };
}
