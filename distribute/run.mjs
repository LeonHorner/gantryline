import { createClient } from './github.mjs';
import { distribute } from './distribute.mjs';
import { loadShared } from './shared.mjs';

const { env } = process;
const ok = await distribute({
  self: createClient(env.GITHUB_TOKEN),
  app: createClient(env.APP_TOKEN),
  repository: env.GITHUB_REPOSITORY,
  bot: `${env.APP_SLUG}[bot]`,
  shared: loadShared(new URL('../shared', import.meta.url).pathname),
});
if (!ok) process.exitCode = 1;
