/** Size of the release for the approval: the very first stable release counts as major. */
export const releaseType = (nextRelease, lastRelease) => (lastRelease?.version ? nextRelease.type : 'major');

/** Patch releases need no approval. A missing value never approves anything. */
export function assertApproved(type, { ALLOW_MINOR, ALLOW_MAJOR }) {
  if (!['patch', 'minor', 'major'].includes(type)) throw new Error(`Unsupported release type: ${type}`);
  if (type === 'minor' && ALLOW_MINOR !== 'true') {
    throw new Error('This is a minor release. Start the workflow again with allow_minor to approve it.');
  }
  if (type === 'major' && ALLOW_MAJOR !== 'true') {
    throw new Error('This is a major release. Start the workflow again with allow_major to approve it.');
  }
}

/** The version to publish: the base itself, or its next beta number. */
export function channelVersion(channel, base, tags, headTags) {
  if (channel === 'stable') return base;
  if (channel !== 'beta') throw new Error(`Unsupported release channel: ${channel}`);
  const prefix = `v${base}-beta.`;
  const number = tag => (tag.startsWith(prefix) && /^\d+$/u.test(tag.slice(prefix.length)) ? Number(tag.slice(prefix.length)) : 0);
  const published = headTags.find(tag => number(tag) > 0);
  if (published) throw new Error(`Nothing to release: this commit is already published as ${published}.`);
  return `${base}-beta.${Math.max(0, ...tags.map(number)) + 1}`;
}

/** semantic-release writes the notes for the base version; a beta gets its own heading. */
export const channelNotes = (channel, notes, version) =>
  channel === 'beta' ? notes.replace(/^#{1,2} .*/u, () => `## ${version}`) : notes;
