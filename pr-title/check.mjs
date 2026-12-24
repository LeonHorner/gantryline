import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const TITLE = /^(?:build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test)(?:\([a-z0-9-]+\))?!?: \S.*$/u;

export const isConventionalTitle = title => TITLE.test(title);

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  if (!isConventionalTitle(process.env.TITLE ?? '')) {
    console.error("::error::The pull request title must be an English Conventional Commit, for example 'feat(app): add rest timer'.");
    process.exitCode = 1;
  }
}
