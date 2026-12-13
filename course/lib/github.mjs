// A tiny GitHub REST client built on fetch(). No dependencies, so you can read all of it.
// Docs: https://docs.github.com/en/rest/using-the-rest-api/getting-started-with-the-rest-api

export function githubClient({
  token = process.env.GITHUB_TOKEN,
  repository = process.env.GITHUB_REPOSITORY,
  apiUrl = process.env.GITHUB_API_URL ?? 'https://api.github.com',
} = {}) {
  if (!token) throw new Error('GITHUB_TOKEN is not set');
  if (!repository) throw new Error('GITHUB_REPOSITORY is not set');

  async function request(path, { method = 'GET', body } = {}) {
    const url = path.startsWith('http') ? path : `${apiUrl}${path.replace('{repo}', `repos/${repository}`)}`;
    const res = await fetch(url, {
      method,
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        'x-github-api-version': '2022-11-28',
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new Error(`${method} ${url} -> ${res.status} ${await res.text()}`);
    return res.status === 204 ? null : res.json();
  }

  // Follow page=N until a short page comes back.
  // Docs: https://docs.github.com/en/rest/using-the-rest-api/using-pagination-in-the-rest-api
  async function paginate(path, pick = (x) => x) {
    const out = [];
    for (let page = 1; ; page++) {
      const sep = path.includes('?') ? '&' : '?';
      const items = pick(await request(`${path}${sep}per_page=100&page=${page}`));
      out.push(...items);
      if (items.length < 100) return out;
    }
  }

  return {
    request,
    paginate,

    pullFiles: (number) => paginate(`/{repo}/pulls/${number}/files`).then((fs) => fs.map((f) => f.filename)),

    mergedPulls: async (base) =>
      (await paginate(`/{repo}/pulls?state=closed&base=${encodeURIComponent(base)}&sort=created&direction=asc`)).filter(
        (pr) => pr.merged_at,
      ),

    // Latest check run with this name on a commit, or null.
    latestCheckRun: async (sha, name) => {
      const data = await request(`/{repo}/commits/${sha}/check-runs?check_name=${encodeURIComponent(name)}&filter=latest`);
      return data.check_runs[0] ?? null;
    },

    // Wait until a run of `workflowFile` exists for `sha` and has finished. Returns the run or null.
    // We list runs by commit and match on `path`, because a workflow that exists only on a
    // PR branch has no stable workflow id yet.
    waitForWorkflowRun: async (workflowPath, sha, { timeoutMs = 6 * 60_000, intervalMs = 10_000 } = {}) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const data = await request(`/{repo}/actions/runs?head_sha=${sha}&per_page=100`);
        const run = data.workflow_runs
          .filter((r) => r.path === workflowPath || r.path?.startsWith(`${workflowPath}@`))
          .sort((a, b) => b.run_attempt - a.run_attempt || b.id - a.id)[0];
        if (run && run.status === 'completed') return run;
        await new Promise((r) => setTimeout(r, intervalMs));
      }
      return null;
    },
  };
}
