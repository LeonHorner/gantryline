import { parse } from 'yaml';

/** Reads .github/gantryline.yml. Unknown keys fail, so a typo never silently changes nothing. */
export function parseConfig(text) {
  const config = read(text) ?? {};
  if (typeof config !== 'object' || Array.isArray(config)) throw new Error('gantryline.yml must contain settings.');
  const { autoMerge = false, settings = {}, ...unknown } = config;
  if (Object.keys(unknown).length > 0) throw new Error('gantryline.yml contains an unknown setting.');
  if (typeof autoMerge !== 'boolean') throw new Error('autoMerge in gantryline.yml must be true or false.');
  return { autoMerge, settings: parseSettings(settings) };
}

/** What a project needs differently from the standard of settings/settings.mjs. */
function parseSettings(settings) {
  const isList = value => Array.isArray(value) && value.length > 0 && value.every(entry => typeof entry === 'string');
  if (settings === null || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('settings in gantryline.yml must contain settings.');
  const { checks = ['ci', 'pr-title'], codeql = true, ...unknown } = settings;
  if (Object.keys(unknown).length > 0) throw new Error('settings in gantryline.yml contains an unknown setting.');
  if (!isList(checks)) throw new Error('settings.checks in gantryline.yml must be a list of names.');
  if (typeof codeql !== 'boolean' && !isList(codeql)) throw new Error('settings.codeql in gantryline.yml must be true, false or a list of languages.');
  return { checks, codeql };
}

// The parser quotes the file in its message, which must not reach the public log.
function read(text) {
  try {
    return parse(text);
  } catch {
    throw new Error('gantryline.yml is not valid YAML.');
  }
}

/** Pins every Gantryline action in a workflow to the released commit, with the version as comment. */
export function updateReferences(text, { repository, sha, tag }) {
  const name = repository.replaceAll('.', '\\.');
  const reference = new RegExp(`^(\\s*(?:-\\s+)?uses:\\s*)(["']?)${name}(/[\\w./-]+)@[\\w./-]+\\2([ \\t]*#[^\\r\\n]*)?(?=\\r?$)`, 'gimu');
  return text.replace(reference, (_match, uses, quote, path, comment = '') => {
    const note = comment === '' || /^\s*#\s*v\d/u.test(comment) ? ` # ${tag}` : comment;
    return `${uses}${quote}${repository}${path}@${sha}${quote}${note}`;
  });
}
