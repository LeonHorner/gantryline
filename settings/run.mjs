import { execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { createClient } from '../distribute/github.mjs';
import { compare } from './settings.mjs';

const names = process.argv.slice(2);
if (names.length === 0 || names.some(name => !/^[\w.-]+\/[\w.-]+$/u.test(name))) {
  console.error('Usage: npm run settings -- <owner>/<repository> [...]');
  process.exit(1);
}

const token = process.env.GITHUB_TOKEN || execFileSync('gh', ['auth', 'token'], { encoding: 'utf8' }).trim();
const client = createClient(token);
const input = process.stdin.isTTY ? createInterface({ input: process.stdin, output: process.stdout }) : undefined;

for (const name of names) {
  console.log(`\n${name}`);
  try {
    const { changes, unavailable } = await compare(client, name);
    for (const label of unavailable) console.log(`  not available: ${label}`);
    if (changes.length === 0) {
      console.log('  Everything is set as expected.');
      continue;
    }
    for (const { label } of changes) console.log(label.replace(/^/gmu, '  - '));
    // Without a terminal nobody can confirm, so the differences are only shown.
    const answer = await input?.question(`Apply these changes to ${name}? [y/N] `);
    if (!/^y(es)?$/iu.test(answer?.trim() ?? '')) {
      console.log('  Nothing changed.');
      continue;
    }
    for (const { label, apply } of changes) {
      try {
        await apply();
        console.log(label.replace(/^/gmu, '  done: '));
      } catch (error) {
        console.log(`${label.replace(/^/gmu, '  FAILED: ')}\n  ${error.message}`);
        process.exitCode = 1;
      }
    }
  } catch (error) {
    console.log(`  ${error.message}`);
    process.exitCode = 1;
  }
}
input?.close();
