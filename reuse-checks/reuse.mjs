/** Name of the artifact with which a pull request run records what it tested. */
export const testedContent = ({ parent, tree }) => `tested-content-${parent}-${tree}`;

/** The tested commit. In a pull request it is the merge commit, whose first parent is main. */
export async function describeCommit(sha, api) {
  const { message, parents, tree } = await api(`git/commits/${sha}`);
  return { sha, title: message.split('\n')[0], parent: parents[0]?.sha, tree: tree.sha };
}

/**
 * Looks for a pull request run that tested exactly the pushed content.
 * @param commit the pushed commit
 * @param before the commit main pointed to before the push
 * @param workflow file name of the workflow
 * @param jobs names of the jobs that would be skipped, a matrix job without its values
 * @param api returns the JSON answer for a path below the repository
 * @returns the run to reuse, or the reason why there is none
 */
export async function findReusableRun({ commit, before, workflow, jobs }, api) {
  const none = reason => ({ run: null, reason });
  if (jobs.length === 0) return none('no jobs are named');
  if (before !== commit.parent) return none('the push contains more than one commit');

  const number = /\(#(\d+)\)$/u.exec(commit.title)?.[1];
  if (!number) return none('the commit names no pull request');
  const pull = await api(`pulls/${number}`);
  if (!pull.merged || pull.merge_commit_sha !== commit.sha) return none(`#${number} was not merged as this commit`);

  const latestRun = async (event, sha) => {
    const { workflow_runs: runs } = await api(`actions/workflows/${workflow}/runs?event=${event}&head_sha=${sha}&per_page=100`);
    return runs.toSorted((a, b) => b.run_number - a.run_number)[0];
  };
  const run = await latestRun('pull_request', pull.head.sha);
  if (run?.conclusion !== 'success') return none(`the last run of #${number} did not succeed`);

  // The parent is part of the name because it decides which files count as changed.
  const name = testedContent(commit);
  const { artifacts } = await api(`actions/runs/${run.id}/artifacts?name=${name}`);
  if (!artifacts.some(artifact => artifact.name === name)) return none(`#${number} was tested with other content`);

  const { jobs: results } = await api(`actions/runs/${run.id}/jobs?filter=latest&per_page=100`);
  // A matrix job has several results, or a single one with an unresolved name if it was skipped.
  const conclusions = job => results
    .filter(({ name }) => name === job || name.startsWith(`${job} (`))
    .map(result => result.conclusion);
  const failed = jobs.filter(job => conclusions(job).length === 0 || conclusions(job).some(result => !['success', 'skipped'].includes(result)));
  if (failed.length > 0) return none(`#${number} has no successful result for ${failed.join(', ')}`);

  // A job that the pull request did not need is only covered by the commit before it.
  const skipped = jobs.filter(job => conclusions(job).includes('skipped'));
  if (skipped.length > 0 && (await latestRun('push', commit.parent))?.conclusion !== 'success') {
    return none(`#${number} skipped ${skipped.join(', ')}, and the commit before it has no successful run`);
  }
  return { run, reason: `#${number} tested exactly this content` };
}
