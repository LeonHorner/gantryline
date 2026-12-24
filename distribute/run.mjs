import { createClient } from './github.mjs';
import { distribute } from './distribute.mjs';

const { env } = process;
const ok = await distribute({
  self: createClient(env.GITHUB_TOKEN),
  app: createClient(env.APP_TOKEN),
  repository: env.GITHUB_REPOSITORY,
  bot: `${env.APP_SLUG}[bot]`,
});
if (!ok) process.exitCode = 1;
