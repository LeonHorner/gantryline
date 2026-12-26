import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseConfig } from '../distribute/project.mjs';
import { compare } from '../settings/settings.mjs';

const PATH = '/repos/owner/project';
const failure = status => Object.assign(new Error(`GitHub answered with status ${status}.`), { status });
const check = context => ({ context, integration_id: 15368 });
const tool = name => ({ tool: name, security_alerts_threshold: 'high_or_higher', alerts_threshold: 'errors' });
const codeScanning = (...names) => ({ type: 'code_scanning', parameters: { code_scanning_tools: names.map(tool) } });

// Always sent together, because GitHub rejects the squash message without the squash title.
const merging = {
  allow_squash_merge: true,
  allow_merge_commit: false,
  allow_rebase_merge: false,
  allow_auto_merge: true,
  allow_update_branch: true,
  delete_branch_on_merge: true,
  squash_merge_commit_title: 'PR_TITLE',
  squash_merge_commit_message: 'PR_BODY',
};

/** A repository that meets the standard. Tests change what they are about; a number is an error status. */
function standard() {
  return {
    [PATH]: {
      permissions: { admin: true },
      visibility: 'public',
      default_branch: 'main',
      ...merging,
      security_and_analysis: { secret_scanning: { status: 'enabled' }, secret_scanning_push_protection: { status: 'enabled' } },
    },
    [`${PATH}/contents/.github/gantryline.yml`]: 404,
    [`${PATH}/actions/permissions`]: { enabled: true, allowed_actions: 'all', sha_pinning_required: true },
    [`${PATH}/immutable-releases`]: { enabled: true },
    [`${PATH}/actions/permissions/workflow`]: { default_workflow_permissions: 'read', can_approve_pull_request_reviews: false },
    [`${PATH}/vulnerability-alerts`]: null,
    [`${PATH}/automated-security-fixes`]: { enabled: true },
    [`${PATH}/private-vulnerability-reporting`]: { enabled: true },
    [`${PATH}/code-scanning/default-setup`]: { state: 'configured', languages: ['actions'] },
    [`${PATH}/rulesets?includes_parents=false&per_page=100`]: [{ id: 1, enforcement: 'active' }, { id: 2, enforcement: 'active' }],
    [`${PATH}/rulesets/1`]: {
      id: 1,
      name: 'Protect main',
      target: 'branch',
      conditions: { ref_name: { include: ['refs/heads/main'] } },
      rules: [
        { type: 'deletion' },
        { type: 'non_fast_forward' },
        {
          type: 'pull_request',
          parameters: { allowed_merge_methods: ['squash'], dismiss_stale_reviews_on_push: true, required_review_thread_resolution: true, required_approving_review_count: 1 },
        },
        { type: 'required_status_checks', parameters: { required_status_checks: [check('ci'), check('pr-title'), check('own')], strict_required_status_checks_policy: false } },
        codeScanning('CodeQL'),
      ],
    },
    [`${PATH}/rulesets/2`]: {
      id: 2,
      name: 'release-tags',
      target: 'tag',
      conditions: { ref_name: { include: ['refs/tags/v*'] } },
      rules: [{ type: 'deletion' }, { type: 'non_fast_forward' }, { type: 'update' }],
    },
  };
}

async function run(answers) {
  const sent = [];
  const request = async (method, path, body) => {
    if (method !== 'GET') {
      sent.push([method, path.replace(PATH, ''), body]);
      return null;
    }
    assert.ok(path in answers, `unexpected request: ${path}`);
    if (typeof answers[path] === 'number') throw failure(answers[path]);
    return answers[path];
  };
  const find = path => request('GET', path).catch(error => (error.status === 404 ? null : Promise.reject(error)));
  const { changes, unavailable } = await compare({ request, find }, 'owner/project');
  assert.deepEqual(sent, [], 'comparing must not change anything');
  for (const { apply } of changes) await apply();
  return { sent, unavailable, labels: changes.map(({ label }) => label) };
}

const config = text => ({ content: Buffer.from(text).toString('base64') });

test('a repository that meets the standard needs no change, and its own rules are no difference', async () => {
  assert.deepEqual(await run(standard()), { sent: [], unavailable: [], labels: [] });
});

test('changes only the areas that differ', async () => {
  const answers = standard();
  Object.assign(answers[PATH], { squash_merge_commit_message: 'BLANK', allow_update_branch: false });
  answers[PATH].security_and_analysis.secret_scanning_push_protection.status = 'disabled';
  answers[`${PATH}/actions/permissions`] = { enabled: true, allowed_actions: 'selected', sha_pinning_required: false };
  answers[`${PATH}/immutable-releases`] = { enabled: false };
  answers[`${PATH}/vulnerability-alerts`] = 404;
  answers[`${PATH}/automated-security-fixes`] = { enabled: false };
  answers[`${PATH}/private-vulnerability-reporting`] = { enabled: false };
  answers[`${PATH}/actions/permissions/workflow`].default_workflow_permissions = 'write';
  answers[`${PATH}/code-scanning/default-setup`] = { state: 'not-configured', languages: [] };
  const { sent, labels } = await run(answers);
  assert.deepEqual(sent, [
    ['PATCH', '', merging],
    ['PUT', '/actions/permissions', { enabled: true, allowed_actions: 'selected', sha_pinning_required: true }],
    ['PUT', '/actions/permissions/workflow', { default_workflow_permissions: 'read', can_approve_pull_request_reviews: false }],
    ['PUT', '/immutable-releases', undefined],
    ['PUT', '/vulnerability-alerts', undefined],
    ['PUT', '/automated-security-fixes', undefined],
    ['PATCH', '', { security_and_analysis: { secret_scanning_push_protection: { status: 'enabled' } } }],
    ['PUT', '/private-vulnerability-reporting', undefined],
    ['PATCH', '/code-scanning/default-setup', { state: 'configured', query_suite: 'default' }],
  ]);
  assert.match(labels[0], /squash_merge_commit_message: BLANK -> PR_BODY/u);
});

test('adds missing rules to the existing ruleset and keeps everything else in it', async () => {
  const answers = standard();
  const ruleset = answers[`${PATH}/rulesets/1`];
  const [deletion, , pullRequest, checks] = ruleset.rules;
  pullRequest.parameters.dismiss_stale_reviews_on_push = false;
  checks.parameters.strict_required_status_checks_policy = true;
  checks.parameters.required_status_checks = [check('own'), check('ci')];
  ruleset.rules = [deletion, { type: 'required_linear_history' }, pullRequest, checks];
  const { sent } = await run(answers);
  assert.deepEqual(sent, [
    [
      'PUT',
      '/rulesets/1',
      {
        rules: [
          deletion,
          { type: 'required_linear_history' },
          { type: 'pull_request', parameters: { ...pullRequest.parameters, dismiss_stale_reviews_on_push: true } },
          { type: 'required_status_checks', parameters: { required_status_checks: [check('own'), check('ci'), check('pr-title')], strict_required_status_checks_policy: false } },
          { type: 'non_fast_forward' },
          codeScanning('CodeQL'),
        ],
      },
    ],
  ]);
});

test('findings of CodeQL block a pull request next to the other tools of a project', async () => {
  const answers = standard();
  const { rules } = answers[`${PATH}/rulesets/1`];
  rules[rules.length - 1] = codeScanning('Own scanner');
  const { sent, labels } = await run(answers);
  assert.deepEqual(sent[0][2].rules.at(-1), codeScanning('Own scanner', 'CodeQL'));
  assert.deepEqual(labels, ['Ruleset "Protect main": code_scanning_tools: Own scanner -> Own scanner, CodeQL']);
});

for (const [reason, change] of [
  ['the project turns it off', answers => (answers[`${PATH}/contents/.github/gantryline.yml`] = config('settings:\n  codeql: false\n'))],
  ['GitHub does not offer it', answers => (answers[`${PATH}/code-scanning/default-setup`] = 403)],
]) {
  test(`without CodeQL no pull request waits for it: ${reason}`, async () => {
    const answers = standard();
    answers[`${PATH}/rulesets/1`].rules.pop();
    change(answers);
    assert.deepEqual((await run(answers)).sent, []);
  });
}

test('a separate ruleset for approvals stays as it is', async () => {
  const answers = standard();
  answers[`${PATH}/rulesets?includes_parents=false&per_page=100`].unshift({ id: 3, enforcement: 'active' });
  answers[`${PATH}/rulesets/3`] = {
    id: 3,
    name: 'approval',
    target: 'branch',
    conditions: { ref_name: { include: ['~DEFAULT_BRANCH'] } },
    rules: [{ type: 'pull_request', parameters: { allowed_merge_methods: ['merge', 'squash'], required_approving_review_count: 1 } }],
  };
  assert.deepEqual((await run(answers)).sent, []);
});

test('creates missing rulesets, and a disabled one does not count', async () => {
  const answers = standard();
  answers[`${PATH}/rulesets?includes_parents=false&per_page=100`] = [{ id: 1, enforcement: 'disabled' }];
  answers[`${PATH}/contents/.github/gantryline.yml`] = config('settings:\n  checks: [build]\n');
  const { sent } = await run(answers);
  assert.deepEqual(sent.map(([method, path, { name, target, conditions }]) => [method, path, name, target, conditions.ref_name.include]), [
    ['POST', '/rulesets', 'main', 'branch', ['~DEFAULT_BRANCH']],
    ['POST', '/rulesets', 'release-tags', 'tag', ['refs/tags/v*']],
  ]);
  assert.deepEqual(sent[0][2].rules.find(({ type }) => type === 'required_status_checks').parameters.required_status_checks, [check('build')]);
});

test('names what GitHub does not offer for the repository and goes on', async () => {
  const answers = standard();
  Object.assign(answers[PATH], { visibility: 'private', security_and_analysis: undefined, allow_auto_merge: false });
  answers[`${PATH}/code-scanning/default-setup`] = 403;
  answers[`${PATH}/rulesets?includes_parents=false&per_page=100`] = 403;
  delete answers[`${PATH}/private-vulnerability-reporting`];
  const { sent, unavailable } = await run(answers);
  assert.deepEqual(sent, [['PATCH', '', merging]]);
  assert.deepEqual(unavailable, ['Secret scanning by GitHub', 'CodeQL', 'Rulesets']);
});

test('CodeQL follows the choice of the project', async () => {
  const answers = standard();
  answers[`${PATH}/contents/.github/gantryline.yml`] = config('settings:\n  codeql: [actions, python]\n');
  assert.deepEqual((await run(answers)).sent, [
    ['PATCH', '/code-scanning/default-setup', { state: 'configured', query_suite: 'default', languages: ['actions', 'python'] }],
  ]);
  answers[`${PATH}/contents/.github/gantryline.yml`] = config('settings:\n  codeql: false\n');
  delete answers[`${PATH}/code-scanning/default-setup`];
  assert.deepEqual((await run(answers)).sent, []);
});

test('stops without admin access', async () => {
  const answers = standard();
  answers[PATH].permissions.admin = false;
  await assert.rejects(run(answers), /admin access/u);
});

test('mistakes in the settings of a project are reported', () => {
  assert.deepEqual(parseConfig('').settings, { checks: ['ci', 'pr-title'], codeql: true });
  for (const text of ['settings: yes', 'settings: [ci]', 'settings: { check: [ci] }', 'settings: { checks: ci }', 'settings: { checks: [] }', 'settings: { codeql: python }']) {
    assert.throws(() => parseConfig(text), /settings/u, text);
  }
});
