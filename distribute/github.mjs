/** Errors carry only the status, because the log is public and paths name private projects. */
export class GitHubError extends Error {
  constructor(status) {
    super(`GitHub answered with status ${status}.`);
    this.status = status;
  }
}

export function createClient(token, { baseUrl = 'https://api.github.com', fetch = globalThis.fetch } = {}) {
  const send = async (method, path, body) => {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: body && JSON.stringify(body),
    });
    if (!response.ok) throw new GitHubError(response.status);
    return response.status === 204 ? null : response.json();
  };
  return {
    request: send,
    async find(path) {
      try {
        return await send('GET', path);
      } catch (error) {
        if (error.status === 404) return null;
        throw error;
      }
    },
    async graphql(query, variables) {
      const { data, errors } = await send('POST', '/graphql', { query, variables });
      if (errors) throw new Error('GitHub refused the request.');
      return data;
    },
  };
}
