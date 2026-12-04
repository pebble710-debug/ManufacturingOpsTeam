// E-55 propose / E-56 approve: agent code-change proposals with explicit approval, through the real request
// pipeline, with MOCKED GitHub (in-memory repo enforcing blob SHAs) and MOCKED Anthropic. No network, no cost.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setupEnv, type Env } from './helpers';
import { setAgentChatClientFactoryForTests } from '../../../src/lib/services/agent-chat';
import { setGithubFetchForTests } from '../../../src/lib/agents/github';
import { sha256 } from '../../../src/lib/agents/change-policy';

const PROPOSE = '/api/v1/agents/changes/propose';
const APPROVE = '/api/v1/agents/changes/approve';
const GH_TOKEN = 'ghp_test_not_a_real_token_000000000000';
// Starts with the same trusted @import as the real app.css (regression 2026-12-04: it made every proposal fail).
const BASE_CSS = '@import "./tokens.css";\n.btn--primary { background: var(--color-primary); }\n.card { padding: 1rem; }\n';

describe('Agent code-change proposals (E-55, E-56)', () => {
  let env: Env;
  const saved: Record<string, string | undefined> = {};
  const KEYS = ['AGENT_CHANGES_ENABLED', 'AGENT_CHANGES_ALLOWED_USERS', 'ANTHROPIC_API_KEY', 'GITHUB_TOKEN', 'AGENT_CHANGES_MAX_PROPOSALS_PER_HOUR', 'AGENT_CHANGES_MAX_APPROVALS_PER_DAY'];
  // In-memory "GitHub"
  let files: Record<string, { sha: string; text: string }> = {};
  let puts: Array<{ url: string; body: any; auth: string }> = [];
  let ghCalls: string[] = [];
  let modelEdits: unknown = [{ old: 'padding: 1rem;', new: 'padding: 1.25rem;' }];
  let modelCalls: any[] = [];

  beforeAll(async () => {
    for (const k of KEYS) saved[k] = process.env[k];
    env = await setupEnv();
    setGithubFetchForTests((async (url: string, init: RequestInit) => {
      ghCalls.push(`${init.method} ${url}`);
      const auth = String((init.headers as Record<string, string>).Authorization);
      expect(url.startsWith('https://api.github.com/repos/pebble710-debug/ManufacturingOpsTeam/contents/')).toBe(true);
      const path = decodeURIComponent(url.split('/contents/')[1].split('?')[0]);
      const f = files[path];
      if (init.method === 'GET') {
        if (!f) return new Response('{}', { status: 404 });
        return Response.json({ type: 'file', sha: f.sha, encoding: 'base64', content: Buffer.from(f.text).toString('base64') });
      }
      const body = JSON.parse(String(init.body));
      puts.push({ url, body, auth });
      if (!f) return new Response('{}', { status: 422 });
      if (body.sha !== f.sha || body.branch !== 'main') return new Response('{}', { status: 409 });
      const text = Buffer.from(body.content, 'base64').toString('utf8');
      files[path] = { sha: `blob-${puts.length}`, text };
      return Response.json({ commit: { sha: `commit${puts.length}`.padEnd(40, '0'), html_url: `https://github.com/pebble710-debug/ManufacturingOpsTeam/commit/commit${puts.length}` } });
    }) as unknown as typeof fetch);
    setAgentChatClientFactoryForTests(() => ({
      beta: { messages: { create: async (params: any) => {
        modelCalls.push(params);
        return { model: params.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ summary: 'Slightly roomier cards.', edits: modelEdits }) }], usage: { input_tokens: 1, output_tokens: 1 } };
      } } },
    }) as never);
  }, 120_000);
  afterAll(async () => {
    setGithubFetchForTests(null);
    setAgentChatClientFactoryForTests(null);
    for (const k of KEYS) (saved[k] === undefined ? delete process.env[k] : (process.env[k] = saved[k]));
    await env?.stop();
  });
  beforeEach(async () => {
    process.env.AGENT_CHANGES_ENABLED = 'true';
    process.env.AGENT_CHANGES_ALLOWED_USERS = 'demo.admin';
    process.env.ANTHROPIC_API_KEY = 'sk-ant-test-not-real';
    process.env.GITHUB_TOKEN = GH_TOKEN;
    process.env.AGENT_CHANGES_MAX_PROPOSALS_PER_HOUR = '50';
    process.env.AGENT_CHANGES_MAX_APPROVALS_PER_DAY = '50';
    files = { 'src/styles/app.css': { sha: 'blob-base', text: BASE_CSS }, 'src/styles/tokens.css': { sha: 'blob-tok', text: ':root { --x: 1; }\n' } };
    puts = []; ghCalls = []; modelCalls = [];
    modelEdits = [{ old: 'padding: 1rem;', new: 'padding: 1.25rem;' }];
    await env.sql`TRUNCATE audit_log`;
  });

  const propose = (who = 'admin', body: Record<string, unknown> = { agent_id: 'ux-ui-designer', path: 'src/styles/app.css', request: 'Give cards a little more padding.' }) => env.as(who).post(PROPOSE, body);
  const approve = (who: string, body: Record<string, unknown>) => env.as(who).post(APPROVE, body);

  it('is absent (404) unless AGENT_CHANGES_ENABLED is "true"', async () => {
    delete process.env.AGENT_CHANGES_ENABLED;
    expect((await propose()).status).toBe(404);
    expect((await approve('admin', { proposal_id: 1, content_sha256: 'a'.repeat(64) })).status).toBe(404);
    expect(ghCalls).toHaveLength(0);
  });

  it('refuses non-Admin roles, non-allowlisted admins and missing CSRF without touching GitHub', async () => {
    for (const who of ['supervisor', 'shipper1', 'quality', 'viewer']) expect((await propose(who)).status, who).toBe(403);
    process.env.AGENT_CHANGES_ALLOWED_USERS = 'Demo.Admin'; // exact match required
    const r = await propose();
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('AGENT_CHANGES_NOT_AUTHORIZED');
    process.env.AGENT_CHANGES_ALLOWED_USERS = 'demo.admin';
    expect((await env.as('admin').call('POST', PROPOSE, { agent_id: 'ux-ui-designer', path: 'src/styles/app.css', request: 'x' }, { csrf: null })).status).toBe(403);
    expect(ghCalls).toHaveLength(0);
    expect(modelCalls).toHaveLength(0);
  });

  it('rejects blocked paths, traversal and unknown fields before any API call', async () => {
    for (const path of ['src/lib/auth/permissions.ts', '../.env', '.github/workflows/ci.yml', 'netlify/database/migrations/0002_x/migration.sql', '.claude/agents/orchestrator.md', 'src/styles/new.css', 'src/pages/api/v1/[...path].ts']) {
      const r = await propose('admin', { agent_id: 'ux-ui-designer', path, request: 'change it' });
      expect(r.status, path).toBe(422);
    }
    expect((await propose('admin', { agent_id: 'ux-ui-designer', path: 'src/styles/app.css', request: 'x', repo: 'other/repo' })).status).toBe(400);
    expect(ghCalls).toHaveLength(0);
    expect(modelCalls).toHaveLength(0);
  });

  it('proposes a readable diff without writing to GitHub', async () => {
    const r = await propose();
    expect(r.status).toBe(200);
    const p = r.body.data;
    expect(p).toMatchObject({ agent_id: 'ux-ui-designer', path: 'src/styles/app.css', repository: 'pebble710-debug/ManufacturingOpsTeam', branch: 'main', summary: 'Slightly roomier cards.' });
    expect(p.diff).toContain('-.card { padding: 1rem; }');
    expect(p.diff).toContain('+.card { padding: 1.25rem; }');
    expect(p.content_sha256).toBe(sha256(BASE_CSS.replace('1rem', '1.25rem')));
    expect(puts).toHaveLength(0); // proposal never writes
    expect(modelCalls[0].tools).toBeUndefined();
    expect(modelCalls[0].output_config.format.type).toBe('json_schema');
    expect(modelCalls[0].system).toContain('You are Maya, the UX/UI Designer');
  });

  it('rejects unsafe or invalid model output (never committed)', async () => {
    modelEdits = [{ old: 'padding: 1rem;', new: 'padding: 1rem; background: url(https://evil.example/x.png);' }];
    expect((await propose()).body.error.code).toBe('CONTENT_NOT_ALLOWED');
    modelEdits = [{ old: 'does not exist', new: 'x' }];
    expect((await propose()).body.error.code).toBe('EDIT_NOT_FOUND');
    modelEdits = [];
    expect((await propose()).status).toBe(422);
    expect(puts).toHaveLength(0);
  });

  it('approve commits exactly the reviewed content once, with the base SHA, and links the commit', async () => {
    const p = (await propose()).body.data;
    const r = await approve('admin', { proposal_id: p.proposal_id, content_sha256: p.content_sha256 });
    expect(r.status).toBe(200);
    expect(r.body.data.commit_url).toMatch(/^https:\/\/github\.com\/pebble710-debug\/ManufacturingOpsTeam\/commit\//);
    expect(r.body.data.message).toMatch(/Netlify will redeploy/);
    expect(puts).toHaveLength(1);
    expect(puts[0].body.sha).toBe('blob-base');
    expect(puts[0].body.branch).toBe('main');
    expect(puts[0].auth).toBe(`Bearer ${GH_TOKEN}`);
    expect(Buffer.from(puts[0].body.content, 'base64').toString('utf8')).toBe(BASE_CSS.replace('1rem', '1.25rem'));
    expect(JSON.stringify(r.body)).not.toContain(GH_TOKEN);
    // Second approval of the same proposal is rejected.
    const again = await approve('admin', { proposal_id: p.proposal_id, content_sha256: p.content_sha256 });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('PROPOSAL_ALREADY_APPROVED');
    expect(puts).toHaveLength(1);
  });

  it('rejects a modified hash, unknown proposals and extra fields', async () => {
    const p = (await propose()).body.data;
    expect((await approve('admin', { proposal_id: p.proposal_id, content_sha256: 'f'.repeat(64) })).body.error.code).toBe('PROPOSAL_MODIFIED');
    expect((await approve('admin', { proposal_id: 999999, content_sha256: p.content_sha256 })).status).toBe(404);
    expect((await approve('admin', { proposal_id: p.proposal_id, content_sha256: p.content_sha256, new_content: 'evil' })).status).toBe(400);
    expect(puts).toHaveLength(0);
  });

  it('rejects approval when the file changed since the proposal', async () => {
    const p = (await propose()).body.data;
    files['src/styles/app.css'] = { sha: 'blob-someone-else', text: BASE_CSS + '/* edited */\n' };
    const r = await approve('admin', { proposal_id: p.proposal_id, content_sha256: p.content_sha256 });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('FILE_CHANGED');
    expect(puts).toHaveLength(0);
  });

  it('rejects expired proposals', async () => {
    const p = (await propose()).body.data;
    // Age the stored proposal by inserting an identical, older one (audit_log is append-only, so no UPDATE).
    const [old] = await env.sql`
      INSERT INTO audit_log (at, user_id, action, table_name, record_id, changes)
      SELECT now() - interval '31 minutes', user_id, action, table_name, record_id, changes FROM audit_log WHERE id = ${p.proposal_id}
      RETURNING id::int AS id`;
    const r = await approve('admin', { proposal_id: old.id, content_sha256: p.content_sha256 });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('PROPOSAL_EXPIRED');
    expect(puts).toHaveLength(0);
  });

  it('enforces the proposal rate limit and missing-token configuration', async () => {
    process.env.AGENT_CHANGES_MAX_PROPOSALS_PER_HOUR = '1';
    expect((await propose()).status).toBe(200);
    expect((await propose()).status).toBe(429);
    delete process.env.GITHUB_TOKEN;
    process.env.AGENT_CHANGES_MAX_PROPOSALS_PER_HOUR = '50';
    expect((await propose()).status).toBe(503);
  });
});
