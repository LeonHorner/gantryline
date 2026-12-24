import { parseConfig, updateReferences } from './project.mjs';

export const BRANCH = 'gantryline/update';
const CONFIG = '.github/gantryline.yml';
const WORKFLOWS = '.github/workflows';

const decode = ({ content }) => Buffer.from(content, 'base64').toString('utf8');

/** Brings one project to the released version through a pull request. Returns what happened. */
export async function syncProject(github, project, release, { bot, wait }) {
  const repo = `/repos/${project.full_name}`;
  const main = project.default_branch;
  const configFile = await github.find(`${repo}/contents/${CONFIG}?ref=${encodeURIComponent(main)}`);
  if (!configFile) return 'not set up';
  const { autoMerge } = parseConfig(decode(configFile));

  const base = (await github.request('GET', `${repo}/git/ref/heads/${main}`)).object.sha;
  const changes = await changedWorkflows(github, repo, base, release);
  const [open] = await github.request('GET', `${repo}/pulls?state=open&base=${encodeURIComponent(main)}&head=${project.owner.login}:${BRANCH}`);
  if (changes.length === 0) {
    if (!open) return 'up to date';
    await github.request('PATCH', `${repo}/pulls/${open.number}`, { state: 'closed' });
    return 'up to date, closed the outdated pull request';
  }

  const title = `ci: update gantryline to ${release.tag}`;
  await pushCommit(github, repo, { base, changes, title, bot });
  const pull = open ?? (await github.request('POST', `${repo}/pulls`, { title, body: description(release), head: BRANCH, base: main }));
  if (open && open.title !== title) {
    await github.request('PATCH', `${repo}/pulls/${open.number}`, { title, body: description(release) });
  }
  if (!autoMerge) return 'pull request waits for a person';
  if (pull.auto_merge) return 'pull request merges itself';
  return (await enableAutoMerge(github, pull.node_id, wait))
    ? 'pull request merges itself'
    : 'pull request waits for a person, auto-merge is not available';
}

async function changedWorkflows(github, repo, base, release) {
  const entries = (await github.find(`${repo}/contents/${WORKFLOWS}?ref=${base}`)) ?? [];
  const changes = [];
  for (const { type, path, sha } of entries) {
    if (type !== 'file' || !/\.ya?ml$/u.test(path)) continue;
    const before = decode(await github.request('GET', `${repo}/git/blobs/${sha}`));
    const content = updateReferences(before, release);
    if (content !== before) changes.push({ path, mode: '100644', type: 'blob', content });
  }
  return changes;
}

/** Keeps one commit on top of main, so projects that require an up-to-date branch can merge it. */
async function pushCommit(github, repo, { base, changes, title, bot }) {
  const { tree: baseTree } = await github.request('GET', `${repo}/git/commits/${base}`);
  const tree = await github.request('POST', `${repo}/git/trees`, { base_tree: baseTree.sha, tree: changes });
  const branch = await github.find(`${repo}/git/ref/heads/${BRANCH}`);
  if (branch) {
    const head = await github.request('GET', `${repo}/git/commits/${branch.object.sha}`);
    if (head.tree.sha === tree.sha && head.parents.length === 1 && head.parents[0].sha === base) return;
    const { commits, total_commits: total } = await github.request('GET', `${repo}/compare/${base}...${branch.object.sha}`);
    const foreign = commits.some(({ author, parents }) => parents.length === 1 && author?.login !== bot);
    if (foreign || total !== commits.length) throw new Error(`The branch ${BRANCH} contains commits of someone else.`);
  }
  const commit = await github.request('POST', `${repo}/git/commits`, { message: title, tree: tree.sha, parents: [base] });
  if (branch) await github.request('PATCH', `${repo}/git/refs/heads/${BRANCH}`, { sha: commit.sha, force: true });
  else await github.request('POST', `${repo}/git/refs`, { ref: `refs/heads/${BRANCH}`, sha: commit.sha });
}

async function enableAutoMerge(github, pullRequestId, wait) {
  const mutation = `mutation($pullRequestId: ID!) {
    enablePullRequestAutoMerge(input: { pullRequestId: $pullRequestId, mergeMethod: SQUASH }) { clientMutationId }
  }`;
  // GitHub refuses until it has computed whether a new pull request can be merged.
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await github.graphql(mutation, { pullRequestId });
      return true;
    } catch {
      if (attempt < 3) await wait(5000);
    }
  }
  return false;
}

const description = ({ repository, tag }) => `## Summary

Updates the shared workflow parts to [${tag}](https://github.com/${repository}/releases/tag/${tag}).

## Validation

The checks of this pull request. The branch is maintained automatically; change \`.github/gantryline.yml\` to turn auto-merge on or off.
`;
