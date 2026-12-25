import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeCommit, findReusableRun, testedContent } from '../reuse-checks/reuse.mjs';

const commit = { sha: 'merged', title: 'feat: add x (#7)', parent: 'parent', tree: 'tree' };
const push = { commit, before: 'parent', workflow: 'ci.yml', jobs: ['Core', 'App'] };
const run = (run_number, conclusion) => ({ id: run_number, run_number, conclusion });

/** A repository in which #7 was tested in run 5 and may be reused. */
function repository(changes) {
  const state = {
    pull: { merged: true, merge_commit_sha: 'merged', head: { sha: 'head' } },
    pullRuns: [run(5, 'success')],
    parentRuns: [run(4, 'success')],
    artifact: { parent: 'parent', tree: 'tree' },
    results: { Core: 'success', App: 'success' },
    ...changes,
  };
  return async path => {
    if (path === 'pulls/7') return state.pull;
    if (path.startsWith('actions/workflows/ci.yml/runs?event=pull_request&head_sha=head&')) return { workflow_runs: state.pullRuns };
    if (path.startsWith('actions/workflows/ci.yml/runs?event=push&head_sha=parent&')) return { workflow_runs: state.parentRuns };
    if (path.startsWith('actions/runs/5/artifacts')) return { artifacts: [{ name: testedContent(state.artifact) }] };
    if (path.startsWith('actions/runs/5/jobs')) {
      return { jobs: Object.entries(state.results).map(([name, conclusion]) => ({ name, conclusion })) };
    }
    throw new Error(`Unexpected request: ${path}`);
  };
}

const reuses = async (changes = {}, pushed = {}) => (await findReusableRun({ ...push, ...pushed }, repository(changes))).run !== null;

test('describes the tested commit by its first parent and its content', async () => {
  const api = async () => ({ message: 'feat: a (#7)\n\nText', parents: [{ sha: 'main' }, { sha: 'head' }], tree: { sha: 'tree' } });
  assert.deepEqual(await describeCommit('merged', api), { sha: 'merged', title: 'feat: a (#7)', parent: 'main', tree: 'tree' });
});

test('reuses the run that tested exactly this content', async () => {
  assert.equal(await reuses(), true);
});

test('refuses other content or another parent', async () => {
  assert.equal(await reuses({ artifact: { parent: 'parent', tree: 'other' } }), false);
  assert.equal(await reuses({ artifact: { parent: 'older', tree: 'tree' } }), false);
});

test('refuses a job without a successful result, also when its name is wrong', async () => {
  for (const conclusion of ['failure', 'cancelled', null]) {
    assert.equal(await reuses({ results: { Core: 'success', App: conclusion } }), false, `${conclusion}`);
  }
  assert.equal(await reuses({}, { jobs: ['Core', 'Ap'] }), false);
  assert.equal(await reuses({}, { jobs: [] }), false);
});

test('covers a job that the pull request skipped only by a successful commit before it', async () => {
  const results = { Core: 'success', App: 'skipped' };
  assert.equal(await reuses({ results }), true);
  for (const parentRuns of [[], [run(4, null)], [run(4, 'cancelled')], [run(3, 'success'), run(4, 'failure')]]) {
    assert.equal(await reuses({ results, parentRuns }), false);
    assert.equal(await reuses({ parentRuns }), true, 'not needed when every job ran');
  }
});

test('covers every variant of a matrix job', async () => {
  const jobs = ['Build'];
  assert.equal(await reuses({ results: { 'Build (win)': 'success', 'Build (linux)': 'success' } }, { jobs }), true);
  assert.equal(await reuses({ results: { 'Build (win)': 'success', 'Build (linux)': 'failure' } }, { jobs }), false);
  assert.equal(await reuses({ results: { 'Builds': 'success' } }, { jobs }), false);
  const skipped = { 'Build (${{ matrix.platform }})': 'skipped' };
  assert.equal(await reuses({ results: skipped }, { jobs }), true);
  assert.equal(await reuses({ results: skipped, parentRuns: [] }, { jobs }), false);
});

test('uses only the newest run of the pull request', async () => {
  for (const pullRuns of [[], [run(5, 'success'), run(6, 'failure')], [run(5, 'success'), run(6, null)]]) {
    assert.equal(await reuses({ pullRuns }), false);
  }
});

test('refuses a commit that is not the merge of its pull request', async () => {
  assert.equal(await reuses({}, { commit: { ...commit, title: 'feat: add x' } }), false);
  assert.equal(await reuses({}, { before: 'older' }), false);
  assert.equal(await reuses({ pull: { merged: true, merge_commit_sha: 'other', head: { sha: 'head' } } }), false);
  assert.equal(await reuses({ pull: { merged: false, merge_commit_sha: 'merged', head: { sha: 'head' } } }), false);
});
