import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describeCommit, findReusableRun, testedContent } from './reuse.mjs';

const { env } = process;
const output = values => appendFileSync(env.GITHUB_OUTPUT, values.map(value => `${value}\n`).join(''));

async function api(path) {
  const response = await fetch(`${env.GITHUB_API_URL}/repos/${env.GITHUB_REPOSITORY}/${path}`, {
    headers: { authorization: `Bearer ${env.GH_TOKEN}`, accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${path}`);
  return response.json();
}

// Every doubt, including an error, means that all jobs run.
let message;
let reused = false;
try {
  const commit = await describeCommit(env.GITHUB_SHA, api);
  if (env.GITHUB_EVENT_NAME === 'pull_request') {
    const file = join(env.RUNNER_TEMP, 'tested-content');
    writeFileSync(file, `${commit.tree}\n`);
    output([`artifact=${testedContent(commit)}`, `file=${file}`]);
    message = 'All needed jobs run, and main can reuse their results.';
  } else if (env.GITHUB_EVENT_NAME === 'push') {
    const { before } = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
    const workflow = env.GITHUB_WORKFLOW_REF.split('@')[0].split('/').at(-1);
    const jobs = env.JOBS.split('\n').map(job => job.trim()).filter(Boolean);
    const { run, reason } = await findReusableRun({ commit, before, workflow, jobs }, api);
    reused = run !== null;
    message = reused ? `Jobs are not repeated: ${reason} (${run.html_url}).` : `All jobs run: ${reason}.`;
  } else {
    message = 'All jobs run: only a push can reuse results.';
  }
} catch (error) {
  message = `All jobs run: ${error.message}.`;
}
console.log(message);
output([`reused=${reused}`]);
appendFileSync(env.GITHUB_STEP_SUMMARY, `${message}\n`);
