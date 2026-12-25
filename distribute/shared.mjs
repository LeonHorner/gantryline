import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pointer } from '../shared/sync-skills.mjs';

const SCRIPT = '.agents/sync-skills.mjs';
const TEMPLATE = '.github/pull_request_template.md';

/** Reads the rules, skills, script and pull request template that projects can share. */
export function loadShared(directory) {
  const read = path => readFileSync(join(directory, path), 'utf8');
  const names = readdirSync(join(directory, 'skills')).filter(name => existsSync(join(directory, 'skills', name, 'SKILL.md')));
  return {
    rules: read('rules.md'),
    template: read('pull_request_template.md'),
    script: read('sync-skills.mjs'),
    skills: new Map(names.map(name => [name, read(`skills/${name}/SKILL.md`)])),
  };
}

/** Replaces the text between the markers. Without exactly one pair of markers nothing changes. */
export function updateBlock(text, content) {
  const block = /(<!-- gantryline:start[^>]*-->\n)[\s\S]*?(<!-- gantryline:end -->)/gu;
  if (text.match(block)?.length !== 1) return text;
  return text.replace(block, (_match, start, end) => `${start}\n${content.trim()}\n\n${end}`);
}

/**
 * The shared files that differ in a project. A project takes part in what it already contains:
 * the markers in AGENTS.md or the pull request template, a skill with the note of a shared skill, the script.
 * @param read returns the text of a file of the project, or undefined
 */
export async function sharedChanges(read, shared, repository) {
  const expected = new Map();
  for (const [path, content] of [['AGENTS.md', shared.rules], [TEMPLATE, shared.template]]) {
    const text = await read(path);
    if (text !== undefined) expected.set(path, updateBlock(text, content));
  }
  if ((await read(SCRIPT)) !== undefined) expected.set(SCRIPT, shared.script);
  for (const [name, skill] of shared.skills) {
    const path = `.agents/skills/${name}/SKILL.md`;
    if (!(await read(path))?.includes(`<!-- Shared skill from https://github.com/${repository}.`)) continue;
    expected.set(path, skill);
    expected.set(`.claude/skills/${name}/SKILL.md`, pointer(name, skill));
  }
  const changes = [];
  for (const [path, content] of expected) if ((await read(path)) !== content) changes.push({ path, content });
  return changes;
}
