import { execFileSync } from 'node:child_process';
import semanticRelease from 'semantic-release';
import { assertApproved, channelNotes, channelVersion, releaseType } from './rules.mjs';

const conventional = { preset: 'conventionalcommits' };

/** Always a dry run: nothing is tagged before the builds exist. */
export async function plan({ cwd, env, repositoryUrl, stdout, stderr }) {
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
  if (!result) throw new Error('Nothing to release: no feat, fix or perf since the last release, or main has moved on.');

  const { lastRelease, nextRelease } = result;
  // A beta does not settle the version yet, so only a stable release needs the approval.
  if (env.CHANNEL === 'stable') assertApproved(releaseType(nextRelease, lastRelease), env);
  const tags = (...filter) =>
    execFileSync('git', ['tag', '--list', 'v*', ...filter], { cwd, encoding: 'utf8' }).split('\n').filter(Boolean);
  const version = channelVersion(env.CHANNEL, nextRelease.version, tags(), tags('--points-at', 'HEAD'));
  return { version, baseVersion: nextRelease.version, notes: channelNotes(env.CHANNEL, nextRelease.notes ?? '', version) };
}
