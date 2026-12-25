import { parse } from 'yaml';

/** Reads .github/gantryline.yml. Unknown keys fail, so a typo never silently changes nothing. */
export function parseConfig(text) {
  const config = read(text) ?? {};
  if (typeof config !== 'object' || Array.isArray(config)) throw new Error('gantryline.yml must contain settings.');
  const { autoMerge = false, ...unknown } = config;
  if (Object.keys(unknown).length > 0) throw new Error('gantryline.yml contains an unknown setting.');
  if (typeof autoMerge !== 'boolean') throw new Error('autoMerge in gantryline.yml must be true or false.');
  return { autoMerge };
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
