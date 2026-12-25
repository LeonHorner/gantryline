import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { plan } from './plan.mjs';

const { env } = process;
try {
  const { version, baseVersion, notes } = await plan({
    cwd: env.GITHUB_WORKSPACE,
    env,
    repositoryUrl: `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}.git`,
  });
  const notesFile = join(env.RUNNER_TEMP, 'release-notes.md');
  writeFileSync(notesFile, notes);
  appendFileSync(env.GITHUB_OUTPUT, `version=${version}\nbase-version=${baseVersion}\nnotes-file=${notesFile}\n`);
  appendFileSync(env.GITHUB_STEP_SUMMARY, `Planned release: v${version}\n`);
} catch (error) {
  console.error(`::error::${error.message}`);
  process.exitCode = 1;
}
