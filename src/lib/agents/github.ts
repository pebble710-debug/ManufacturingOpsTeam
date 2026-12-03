// Minimal GitHub REST client for agent code-change proposals (server-only).
// - The repository and branch are FIXED here; nothing from the browser can choose them.
// - Only two calls: read an existing file (contents API GET) and update that existing file with the
//   blob SHA it was proposed against (contents API PUT with `sha`), so GitHub itself refuses the write
//   if the file changed since the proposal. The client never creates files or touches other refs.
// - GITHUB_TOKEN is read from the environment at call time; it is never logged or returned.
export const REPO_OWNER = 'pebble710-debug';
export const REPO_NAME = 'ManufacturingOpsTeam';
export const BRANCH = 'main';
const API = 'https://api.github.com';
const TIMEOUT_MS = 15_000;

type FetchFn = typeof fetch;
let fetchImpl: FetchFn | null = null;
export function setGithubFetchForTests(f: FetchFn | null): void {
  fetchImpl = f;
}

export class GithubError extends Error {
  constructor(public status: number, public code: 'NOT_FOUND' | 'CONFLICT' | 'UNAUTHORIZED' | 'UNAVAILABLE', message: string) {
    super(message);
  }
}

function token(): string {
  const t = process.env.GITHUB_TOKEN;
  if (!t) throw new GithubError(503, 'UNAVAILABLE', 'GitHub is not configured.');
  return t;
}

function contentsUrl(path: string): string {
  // path is already validated against the allowlist; encode each segment anyway.
  return `${API}/repos/${REPO_OWNER}/${REPO_NAME}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
}

async function call(url: string, init: RequestInit): Promise<Response> {
  const f = fetchImpl ?? fetch;
  try {
    return await f(url, {
      ...init,
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'ManufacturingOpsTeam-agent-changes',
        Authorization: `Bearer ${token()}`,
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    if (e instanceof GithubError) throw e;
    throw new GithubError(503, 'UNAVAILABLE', 'GitHub could not be reached.');
  }
}

function mapStatus(status: number): GithubError {
  if (status === 404) return new GithubError(404, 'NOT_FOUND', 'The file does not exist in the repository.');
  if (status === 409 || status === 422) return new GithubError(409, 'CONFLICT', 'The file changed since the proposal was generated.');
  if (status === 401 || status === 403) return new GithubError(503, 'UNAUTHORIZED', 'GitHub rejected the configured token.');
  return new GithubError(502, 'UNAVAILABLE', 'GitHub returned an error.');
}

/** Read an existing file on the fixed branch. Throws NOT_FOUND for missing files (no creation). */
export async function getFile(path: string): Promise<{ sha: string; text: string }> {
  const res = await call(`${contentsUrl(path)}?ref=${BRANCH}`, { method: 'GET' });
  if (!res.ok) throw mapStatus(res.status);
  const j = (await res.json()) as { type?: string; sha?: string; content?: string; encoding?: string };
  if (j.type !== 'file' || typeof j.sha !== 'string' || j.encoding !== 'base64' || typeof j.content !== 'string') {
    throw new GithubError(502, 'UNAVAILABLE', 'GitHub returned an unexpected response.');
  }
  return { sha: j.sha, text: Buffer.from(j.content, 'base64').toString('utf8') };
}

/** Update an EXISTING file, only if its current blob SHA still equals baseSha. Returns the commit. */
export async function updateFile(path: string, text: string, baseSha: string, message: string): Promise<{ commitSha: string; commitUrl: string }> {
  const res = await call(contentsUrl(path), {
    method: 'PUT',
    body: JSON.stringify({ message, content: Buffer.from(text, 'utf8').toString('base64'), sha: baseSha, branch: BRANCH }),
  });
  if (!res.ok) throw mapStatus(res.status);
  const j = (await res.json()) as { commit?: { sha?: string; html_url?: string } };
  const commitSha = j.commit?.sha;
  if (!commitSha) throw new GithubError(502, 'UNAVAILABLE', 'GitHub returned an unexpected response.');
  return { commitSha, commitUrl: j.commit?.html_url ?? `https://github.com/${REPO_OWNER}/${REPO_NAME}/commit/${commitSha}` };
}
