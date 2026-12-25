import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadShared } from '../distribute/shared.mjs';

const directory = fileURLToPath(new URL('../shared', import.meta.url));

/** A project with all shared skills. The function runs its script and returns the result. */
function createProject(t) {
  const root = mkdtempSync(join(tmpdir(), 'gantryline-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, '.agents'));
  cpSync(join(directory, 'skills'), join(root, '.agents/skills'), { recursive: true });
  cpSync(join(directory, 'sync-skills.mjs'), join(root, '.agents/sync-skills.mjs'));
  const sync = (...options) => spawnSync(process.execPath, [join(root, '.agents/sync-skills.mjs'), ...options], { encoding: 'utf8' });
  return { root, sync };
}

test('the script writes, checks and removes the pointers', t => {
  const { root, sync } = createProject(t);
  const pointer = join(root, '.claude/skills/testing/SKILL.md');
  assert.equal(sync('--check').status, 1);
  assert.equal(sync().status, 0);
  assert.equal(sync('--check').status, 0);
  assert.match(readFileSync(pointer, 'utf8'), /\.\.\/\.\.\/\.\.\/\.agents\/skills\/testing\/SKILL\.md/u);

  rmSync(join(root, '.agents/skills/testing'), { recursive: true });
  assert.match(sync('--check').stderr, /Outdated pointers: testing/u);
  assert.equal(sync().status, 0);
  assert.equal(existsSync(pointer), false);
});

test('the script accepts Windows line endings and rejects a wrong name', t => {
  const { root, sync } = createProject(t);
  sync();
  const file = join(root, '.agents/skills/testing/SKILL.md');
  const text = readFileSync(file, 'utf8');
  writeFileSync(file, text.replaceAll('\n', '\r\n'));
  assert.equal(sync('--check').status, 0);
  writeFileSync(file, text.replace('name: testing', 'name: tests'));
  assert.match(sync('--check').stderr, /must have the name of its directory/u);
});

test('every shared skill is recognized as shared and links only to files that projects have', () => {
  const { skills } = loadShared(directory);
  assert.ok(skills.size > 0);
  for (const [name, text] of skills) {
    assert.match(text, /<!-- Shared skill from https:\/\/github\.com\/LeonHorner\/gantryline\./u, name);
    for (const [, link] of text.matchAll(/\]\((?!https?:)([^)#]+)\)/gu)) {
      if (link !== 'PROJECT.md') assert.ok(existsSync(join(directory, 'skills', name, dirname(link))), `${name}: ${link}`);
    }
  }
});
