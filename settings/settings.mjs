import { parseConfig } from '../distribute/project.mjs';

const REPOSITORY = {
  allow_squash_merge: true,
  allow_merge_commit: false,
  allow_rebase_merge: false,
  allow_auto_merge: true,
  allow_update_branch: true,
  delete_branch_on_merge: true,
  squash_merge_commit_title: 'PR_TITLE',
  squash_merge_commit_message: 'PR_BODY',
};
const WORKFLOW = { default_workflow_permissions: 'read', can_approve_pull_request_reviews: false };
const SECRET_SCANNING = ['secret_scanning', 'secret_scanning_push_protection'];
const GITHUB_ACTIONS = 15368;

const DELETION = { type: 'deletion' };
const FORCE_PUSH = { type: 'non_fast_forward' };
const PULL_REQUEST = {
  type: 'pull_request',
  parameters: {
    allowed_merge_methods: ['squash'],
    dismiss_stale_reviews_on_push: true,
    require_code_owner_review: false,
    require_last_push_approval: false,
    required_approving_review_count: 0,
    required_review_thread_resolution: true,
  },
};
/** New findings in a pull request block it. GitHub waits for the result of CodeQL before the merge. */
const CODE_SCANNING = {
  type: 'code_scanning',
  parameters: { code_scanning_tools: [{ tool: 'CodeQL', security_alerts_threshold: 'high_or_higher', alerts_threshold: 'errors' }] },
};
/** Applied to an existing rule. Everything else in it, such as the number of approvals, stays. */
const PULL_REQUEST_MINIMUM = ['allowed_merge_methods', 'dismiss_stale_reviews_on_push', 'required_review_thread_resolution'];

/**
 * Compares a repository with the standard and returns what is missing. Nothing is changed until
 * `apply` of a change is called. Rules, bypasses and rulesets that the project added stay.
 */
export async function compare(client, name) {
  const path = `/repos/${name}`;
  const repository = await client.request('GET', path);
  if (!repository.permissions?.admin) throw new Error('This needs admin access to the repository.');
  const file = await client.find(`${path}/contents/.github/gantryline.yml`);
  const { settings } = parseConfig(file ? Buffer.from(file.content, 'base64').toString() : '');
  const isPublic = repository.visibility === 'public';
  const changes = [];
  const unavailable = [];
  const change = (label, method, target, body) => changes.push({ label, apply: () => client.request(method, target, body) });
  /** Some features do not exist for every plan or visibility. That is reported and not an error. */
  const whenAvailable = async (label, check) => {
    try {
      await check();
    } catch (error) {
      if (![403, 404, 422].includes(error.status)) throw error;
      unavailable.push(label);
    }
  };

  const differs = Object.entries(REPOSITORY).filter(([key, value]) => repository[key] !== value);
  if (differs.length > 0) {
    // GitHub accepts some of these only together, such as the message of a squash commit with its title.
    change(differs.map(([key, value]) => `${key}: ${repository[key]} -> ${value}`).join('\n'), 'PATCH', path, REPOSITORY);
  }

  await whenAvailable('Rules for actions', async () => {
    const { enabled, allowed_actions, sha_pinning_required } = await client.request('GET', `${path}/actions/permissions`);
    if (enabled && !sha_pinning_required) {
      const body = { enabled, allowed_actions, sha_pinning_required: true };
      change('Actions have to be pinned to a full commit SHA', 'PUT', `${path}/actions/permissions`, body);
    }
  });

  await whenAvailable('Workflow permissions', async () => {
    const current = await client.request('GET', `${path}/actions/permissions/workflow`);
    if (Object.entries(WORKFLOW).some(([key, value]) => current[key] !== value)) {
      change('Workflows get a read-only token by default and cannot approve pull requests', 'PUT', `${path}/actions/permissions/workflow`, WORKFLOW);
    }
  });

  const immutable = await client.find(`${path}/immutable-releases`);
  if (!immutable?.enabled) change('Published releases cannot be changed any more', 'PUT', `${path}/immutable-releases`);

  try {
    await client.request('GET', `${path}/vulnerability-alerts`);
  } catch (error) {
    if (error.status !== 404) throw error;
    change('Dependabot alerts: on', 'PUT', `${path}/vulnerability-alerts`);
  }
  const fixes = await client.find(`${path}/automated-security-fixes`);
  if (!fixes?.enabled) change('Dependabot security updates: on', 'PUT', `${path}/automated-security-fixes`);

  const analysis = repository.security_and_analysis ?? {};
  const scanning = SECRET_SCANNING.filter(key => analysis[key]?.status === 'disabled');
  if (scanning.length > 0) {
    change(scanning.map(key => `${key}: disabled -> enabled`).join('\n'), 'PATCH', path, {
      security_and_analysis: Object.fromEntries(scanning.map(key => [key, { status: 'enabled' }])),
    });
  } else if (!isPublic && !analysis.secret_scanning) {
    unavailable.push('Secret scanning by GitHub');
  }

  if (isPublic) {
    const { enabled } = await client.request('GET', `${path}/private-vulnerability-reporting`);
    if (!enabled) change('Private vulnerability reporting: on', 'PUT', `${path}/private-vulnerability-reporting`);
  }

  let hasCodeql = false;
  if (settings.codeql !== false) {
    await whenAvailable('CodeQL', async () => {
      const current = await client.request('GET', `${path}/code-scanning/default-setup`);
      hasCodeql = true;
      const languages = settings.codeql === true ? [] : settings.codeql;
      const missing = languages.filter(language => !current.languages?.includes(language));
      if (current.state !== 'configured' || missing.length > 0) {
        change(`CodeQL: on${languages.length > 0 ? ` for ${languages.join(', ')}` : ''}`, 'PATCH', `${path}/code-scanning/default-setup`, {
          state: 'configured',
          query_suite: 'default',
          ...(languages.length > 0 && { languages }),
        });
      }
    });
  }

  await compareRulesets({ client, path, branch: repository.default_branch, checks: settings.checks, hasCodeql, change, unavailable });
  return { changes, unavailable };
}

async function compareRulesets({ client, path, branch, checks, hasCodeql, change, unavailable }) {
  let list;
  try {
    list = await client.request('GET', `${path}/rulesets?includes_parents=false&per_page=100`);
  } catch (error) {
    if (error.status !== 403) throw error;
    unavailable.push('Rulesets');
    return;
  }
  const active = await Promise.all(list.filter(({ enforcement }) => enforcement === 'active').map(({ id }) => client.request('GET', `${path}/rulesets/${id}`)));

  const requiredChecks = {
    type: 'required_status_checks',
    parameters: { required_status_checks: checks.map(context => ({ context, integration_id: GITHUB_ACTIONS })), strict_required_status_checks_policy: false },
  };
  const standard = [
    {
      name: 'main',
      target: 'branch',
      ref: '~DEFAULT_BRANCH',
      sameAs: `refs/heads/${branch}`,
      rules: [DELETION, FORCE_PUSH, PULL_REQUEST, requiredChecks, ...(hasCodeql ? [CODE_SCANNING] : [])],
    },
    { name: 'release-tags', target: 'tag', ref: 'refs/tags/v*', rules: [DELETION, FORCE_PUSH, { type: 'update' }] },
  ];
  for (const { name, target, ref, sameAs, rules } of standard) {
    // A project can have more than one ruleset, for example for approvals. The one closest to the standard counts.
    const shared = ruleset => ruleset.rules.filter(({ type }) => rules.some(rule => rule.type === type)).length;
    const [base] = active
      .filter(ruleset => ruleset.target === target && ruleset.conditions.ref_name.include.some(included => [ref, sameAs, '~ALL'].includes(included)))
      .sort((a, b) => shared(b) - shared(a));
    if (!base) {
      const conditions = { ref_name: { include: [ref], exclude: [] } };
      change(`New ruleset "${name}" for ${ref}`, 'POST', `${path}/rulesets`, { name, target, enforcement: 'active', conditions, rules });
      continue;
    }
    const labels = [];
    const merged = [...base.rules];
    for (const rule of rules) {
      const index = merged.findIndex(({ type }) => type === rule.type);
      if (index === -1) {
        labels.push(`new rule ${rule.type}`);
        merged.push(rule);
        continue;
      }
      const missing = missingParameters(rule, merged[index]);
      if (Object.keys(missing).length === 0) continue;
      labels.push(...Object.entries(missing).map(([key, value]) => `${key}: ${display(merged[index].parameters[key])} -> ${display(value)}`));
      merged[index] = { ...merged[index], parameters: { ...merged[index].parameters, ...missing } };
    }
    if (labels.length > 0) {
      change(labels.map(label => `Ruleset "${base.name}": ${label}`).join('\n'), 'PUT', `${path}/rulesets/${base.id}`, { rules: merged });
    }
  }
}

const display = value => (Array.isArray(value) ? value.map(entry => entry.context ?? entry.tool ?? entry).join(', ') : String(value));

function missingParameters(wanted, { parameters }) {
  if (wanted.type === 'pull_request') {
    return Object.fromEntries(
      PULL_REQUEST_MINIMUM.filter(key => String(parameters[key]) !== String(wanted.parameters[key])).map(key => [key, wanted.parameters[key]]),
    );
  }
  if (wanted.type === 'required_status_checks') {
    const present = parameters.required_status_checks;
    const missing = wanted.parameters.required_status_checks.filter(({ context }) => !present.some(check => check.context === context));
    return {
      ...(missing.length > 0 && { required_status_checks: [...present, ...missing] }),
      // The merge into the default branch is tested there, so branches do not have to be updated first.
      ...(parameters.strict_required_status_checks_policy && { strict_required_status_checks_policy: false }),
    };
  }
  if (wanted.type === 'code_scanning') {
    const present = parameters.code_scanning_tools;
    const missing = wanted.parameters.code_scanning_tools.filter(({ tool }) => !present.some(entry => entry.tool === tool));
    return missing.length > 0 ? { code_scanning_tools: [...present, ...missing] } : {};
  }
  return {};
}
