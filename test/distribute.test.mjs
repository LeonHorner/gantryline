import assert from 'node:assert/strict';
import { test } from 'node:test';
import { distribute } from '../distribute/distribute.mjs';
import { createClient } from '../distribute/github.mjs';
import { parseConfig, updateReferences } from '../distribute/project.mjs';
import { updateBlock } from '../distribute/shared.mjs';

const REPOSITORY = 'LeonHorner/gantryline';
const release = { repository: REPOSITORY, sha: 'a'.repeat(40), tag: 'v1.1.0' };
const BOT = 'gantryline[bot]';
const OLD = `      - uses: LeonHorner/gantryline/pr-title@${'b'.repeat(40)} # v1.0.0\n`;
const NEW = `      - uses: LeonHorner/gantryline/pr-title@${release.sha} # v1.1.0\n`;

const skill = (text, name = 'testing') => `---\nname: ${name}\ndescription: ${text}\n---\n<!-- Shared skill from https://github.com/${REPOSITORY}. -->\n${text}\n`;
const rules = text => `# Project\n\n<!-- gantryline:start (note) -->\n${text}\n<!-- gantryline:end -->\n\n## Own rules\n`;

test('pins references and leaves everything else alone', () => {
  const update = text => updateReferences(text, release);
  assert.equal(update(OLD), NEW);
  assert.equal(update('  uses: "leonhorner/gantryline/release-plan@v1"\r\n'), `  uses: "${REPOSITORY}/release-plan@${release.sha}" # v1.1.0\r\n`);
  assert.match(update('- uses: LeonHorner/gantryline/pr-title@v1 # keep me'), /# keep me$/u);
  for (const other of ['- uses: actions/checkout@v7 # v7\n', '- uses: LeonHorner/gantryline-x/a@v1\n', 'run: echo LeonHorner/gantryline/pr-title@v1\n', '- uses: LeonHorner/gantryline/pr-title@${{ x }}\n']) {
    assert.equal(update(other), other);
  }
});

test('auto-merge is off unless switched on, and mistakes are reported without quoting the file', () => {
  assert.equal(parseConfig('').autoMerge, false);
  assert.equal(parseConfig('autoMerge: true').autoMerge, true);
  assert.throws(() => parseConfig('autoMerge: "yes"'), /true or false/u);
  for (const text of ['automerge: secret-value', '- secret-value', 'a: b: secret-value']) {
    assert.throws(() => parseConfig(text), error => !error.message.includes('secret-value'));
  }
});

/** A small GitHub with one project, enough for the calls of the distribution. */
function createGitHub({ config, workflow = OLD, more = {}, isPrivate = false, autoMergeWorks = true } = {}) {
  const files = { '.github/workflows/pr-title.yml': workflow, 'README.md': OLD, ...more };
  if (config !== undefined) files['.github/gantryline.yml'] = config;
  const trees = [files];
  const commits = { base: { tree: 0, parents: [], login: 'someone' } };
  const state = { refs: { main: 'base' }, commits, trees, pulls: [], autoMerge: 0 };
  const missing = () => Object.assign(new Error('GitHub answered with status 404.'), { status: 404 });
  const encoded = text => ({ content: Buffer.from(text).toString('base64') });
  const commitView = sha => ({ sha, tree: { sha: commits[sha].tree }, parents: commits[sha].parents.map(parent => ({ sha: parent })) });
  const treeId = tree => {
    const found = trees.findIndex(other => JSON.stringify(other) === JSON.stringify(tree));
    return found >= 0 ? found : trees.push(tree) - 1;
  };

  const request = async (method, url, body) => {
    const { pathname, searchParams } = new URL(url, 'https://example.invalid');
    if (pathname === '/installation/repositories') {
      return { repositories: [{ full_name: 'owner/project', owner: { login: 'owner' }, default_branch: 'main', private: isPrivate }, { full_name: REPOSITORY }] };
    }
    const path = pathname.replace('/repos/owner/project/', '');
    const main = trees[commits[state.refs.main].tree];
    if (method === 'GET' && path.startsWith('git/trees/')) {
      return { truncated: false, tree: Object.keys(main).map(name => ({ type: 'blob', path: name, sha: encodeURIComponent(name) })) };
    }
    if (method === 'GET' && path.startsWith('contents/')) {
      const text = main[path.slice('contents/'.length)];
      if (text === undefined) throw missing();
      return encoded(text);
    }
    if (path.startsWith('git/blobs/')) return encoded(main[decodeURIComponent(path.slice('git/blobs/'.length))]);
    if (method === 'GET' && path.startsWith('git/ref/heads/')) {
      const sha = state.refs[path.slice('git/ref/heads/'.length)];
      if (!sha) throw missing();
      return { object: { sha } };
    }
    if (method === 'GET' && path.startsWith('git/commits/')) return commitView(path.slice('git/commits/'.length));
    if (path === 'git/trees') {
      return { sha: treeId({ ...trees[body.base_tree], ...Object.fromEntries(body.tree.map(entry => [entry.path, entry.content])) }) };
    }
    if (path === 'git/commits') {
      const sha = `commit${Object.keys(commits).length}`;
      commits[sha] = { tree: body.tree, parents: body.parents, login: BOT };
      return { sha };
    }
    if (path === 'git/refs') return void (state.refs[body.ref.replace('refs/heads/', '')] = body.sha);
    if (path.startsWith('git/refs/heads/')) return void (state.refs[path.slice('git/refs/heads/'.length)] = body.sha);
    if (path.startsWith('compare/')) {
      const list = [];
      for (let sha = path.split('...')[1]; sha && sha !== 'base'; sha = commits[sha].parents[0]) list.push({ ...commitView(sha), author: { login: commits[sha].login } });
      return { commits: list, total_commits: list.length };
    }
    if (path === 'pulls' && method === 'GET') {
      assert.equal(searchParams.get('head'), 'owner:gantryline/update');
      return state.pulls.filter(pull => pull.state === 'open');
    }
    if (path === 'pulls') {
      state.pulls.push({ number: state.pulls.length + 1, node_id: 'node', state: 'open', auto_merge: null, ...body });
      return state.pulls.at(-1);
    }
    if (path.startsWith('pulls/')) return Object.assign(state.pulls[Number(path.slice('pulls/'.length)) - 1], body);
    throw new Error(`Unexpected call: ${method} ${path}`);
  };
  const find = path => request('GET', path).catch(error => (error.status === 404 ? null : Promise.reject(error)));
  const graphql = async () => {
    state.autoMerge += 1;
    if (!autoMergeWorks) throw new Error('GitHub refused the request.');
    state.pulls.at(-1).auto_merge = {};
  };
  return { state, app: { request, find, graphql } };
}

const shared = { rules: '## New rules\n', template: '## New template\n', script: 'new script', skills: new Map([['testing', skill('new')], ['other', skill('new', 'other')]]) };

const self = tag => ({ find: async () => tag && { tag_name: tag }, request: async () => ({ sha: release.sha }) });

async function run({ app }, latest = release.tag) {
  const lines = [];
  const ok = await distribute({ self: self(latest), app, repository: REPOSITORY, bot: BOT, shared, log: line => lines.push(line), wait: async () => {} });
  return { ok, log: lines.join('\n') };
}

const filesOf = ({ state }, branch) => state.trees[state.commits[state.refs[branch]].tree];

test('opens a pull request that merges itself', async () => {
  const github = createGitHub({ config: 'autoMerge: true' });
  assert.deepEqual(await run(github), { ok: true, log: 'owner/project: pull request merges itself' });
  const [pull] = github.state.pulls;
  assert.deepEqual([pull.title, pull.head, pull.base], ['ci: update gantryline to v1.1.0', 'gantryline/update', 'main']);
  assert.equal(filesOf(github, 'gantryline/update')['.github/workflows/pr-title.yml'], NEW);
  assert.equal(filesOf(github, 'gantryline/update')['README.md'], OLD);
  assert.equal(filesOf(github, 'main')['.github/workflows/pr-title.yml'], OLD);
});

test('updates the shared rules, template and skills a project contains, and nothing else', async () => {
  const github = createGitHub({
    config: '',
    workflow: NEW,
    more: { 'AGENTS.md': rules('old'), '.github/pull_request_template.md': rules('old'), '.agents/sync-skills.mjs': 'old script', '.agents/skills/testing/SKILL.md': skill('old'), '.agents/skills/testing/PROJECT.md': 'mine' },
  });
  const before = filesOf(github, 'main');
  await run(github);
  const { '.claude/skills/testing/SKILL.md': pointer, ...after } = filesOf(github, 'gantryline/update');
  assert.match(pointer, /^---\nname: testing\ndescription: new\n---/u);
  assert.deepEqual(after, {
    ...before,
    'AGENTS.md': rules('\n## New rules\n'),
    '.github/pull_request_template.md': rules('\n## New template\n'),
    '.agents/sync-skills.mjs': 'new script',
    '.agents/skills/testing/SKILL.md': skill('new'),
  });
  github.state.refs.main = github.state.refs['gantryline/update'];
  assert.match((await run(github)).log, /up to date/u);
});

test('keeps the own rules, template and skills of a project', async () => {
  const more = { 'AGENTS.md': '# Own rules\n', '.github/pull_request_template.md': '## Own template\n', '.agents/skills/testing/SKILL.md': '---\nname: testing\ndescription: own\n---\n' };
  const github = createGitHub({ config: '', workflow: NEW, more });
  assert.match((await run(github)).log, /up to date/u);
  for (const text of ['<!-- gantryline:start -->\nno end', rules('a') + rules('b')]) assert.equal(updateBlock(text, 'new'), text);
});

test('leaves the merge to a person unless auto-merge is switched on and available', async () => {
  const manual = createGitHub({ config: '' });
  assert.match((await run(manual)).log, /waits for a person$/u);
  assert.equal(manual.state.autoMerge, 0);
  const unavailable = createGitHub({ config: 'autoMerge: true', autoMergeWorks: false });
  assert.deepEqual(await run(unavailable), { ok: true, log: 'owner/project: pull request waits for a person, auto-merge is not available' });
});

test('changes nothing in a project without settings, without a release or that is up to date', async () => {
  for (const [github, latest] of [[createGitHub(), 'v1.1.0'], [createGitHub({ config: '' }), null], [createGitHub({ config: '', workflow: NEW }), 'v1.1.0']]) {
    assert.equal((await run(github, latest)).ok, true);
    assert.deepEqual([github.state.pulls, Object.keys(github.state.refs)], [[], ['main']]);
  }
});

test('a second run keeps the pull request, and moves it when main has moved', async () => {
  const github = createGitHub({ config: '' });
  await run(github);
  const first = github.state.refs['gantryline/update'];
  await run(github);
  assert.equal(github.state.refs['gantryline/update'], first);
  github.state.commits.next = { tree: github.state.commits.base.tree, parents: ['base'], login: 'someone' };
  github.state.refs.main = 'next';
  await run(github);
  assert.deepEqual(github.state.commits[github.state.refs['gantryline/update']].parents, ['next']);
  assert.equal(github.state.pulls.length, 1);
});

test('closes a pull request that is no longer needed', async () => {
  const github = createGitHub({ config: '' });
  await run(github);
  github.state.refs.main = github.state.refs['gantryline/update'];
  assert.match((await run(github)).log, /closed the outdated pull request/u);
  assert.equal(github.state.pulls[0].state, 'closed');
});

test('never overwrites the work of someone else', async () => {
  const github = createGitHub({ config: '' });
  await run(github);
  github.state.commits.foreign = { tree: 0, parents: [github.state.refs['gantryline/update']], login: 'someone' };
  github.state.refs['gantryline/update'] = 'foreign';
  const { ok, log } = await run(github);
  assert.equal(ok, false);
  assert.match(log, /commits of someone else/u);
  assert.equal(github.state.refs['gantryline/update'], 'foreign');
});

test('never writes the name of a private project to the log', async () => {
  for (const config of ['', 'autoMerge: maybe']) {
    const { log } = await run(createGitHub({ config, isPrivate: true }));
    assert.match(log, /Private project 1: /u);
    assert.doesNotMatch(log, /owner|\/project/u);
  }
});

test('GitHub errors name only the status', async () => {
  const client = createClient('token', { fetch: async () => new Response('owner/project', { status: 500 }) });
  await assert.rejects(client.request('GET', '/repos/owner/project'), { message: 'GitHub answered with status 500.' });
  const absent = createClient('token', { fetch: async () => new Response('', { status: 404 }) });
  assert.equal(await absent.find('/repos/owner/project'), null);
});
