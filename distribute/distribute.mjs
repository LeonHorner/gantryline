import { setTimeout as sleep } from 'node:timers/promises';
import { syncProject } from './sync.mjs';

/** Offers the latest stable release to every project the app is installed in. */
export async function distribute({ self, app, repository, bot, shared, log = console.log, wait = sleep }) {
  const latest = await self.find(`/repos/${repository}/releases/latest`);
  if (!latest) {
    log('There is no stable release yet.');
    return true;
  }
  const { sha } = await self.request('GET', `/repos/${repository}/commits/${latest.tag_name}`);
  const release = { repository, sha, tag: latest.tag_name };

  let ok = true;
  let privateProjects = 0;
  for (const project of await installedProjects(app)) {
    if (project.archived || project.full_name === repository) continue;
    // The log of this public repository must not reveal private projects.
    const name = project.private ? `Private project ${(privateProjects += 1)}` : project.full_name;
    try {
      log(`${name}: ${await syncProject(app, project, release, { bot, shared, wait })}`);
    } catch (error) {
      ok = false;
      log(`::error::${name}: ${error.message}`);
    }
  }
  return ok;
}

async function installedProjects(app) {
  const projects = [];
  for (let page = 1; ; page += 1) {
    const { repositories } = await app.request('GET', `/installation/repositories?per_page=100&page=${page}`);
    projects.push(...repositories);
    if (repositories.length < 100) return projects;
  }
}
