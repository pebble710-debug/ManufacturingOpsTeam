// Agents page: propose -> review diff -> explicit Approve (authorized admins only; the server re-checks all).
// All server text is inserted with textContent. Approval sends only the proposal id and the SHA-256 of the
// content shown, so the server commits exactly the stored, reviewed change.
const proposeForm = document.getElementById('agent-change-form') as HTMLFormElement | null;
const approveForm = document.getElementById('agent-change-approve-form') as HTMLFormElement | null;
const proposeBtn = document.getElementById('agent-change-propose') as HTMLButtonElement | null;
const approveBtn = document.getElementById('agent-change-approve') as HTMLButtonElement | null;
const reviewed = document.getElementById('agent-change-reviewed') as HTMLInputElement | null;
const panel = document.getElementById('agent-change-proposal');
const summaryEl = document.getElementById('agent-change-summary');
const metaEl = document.getElementById('agent-change-meta');
const diffEl = document.getElementById('agent-change-diff');
const statusEl = document.getElementById('agent-change-status');
const resultEl = document.getElementById('agent-change-result');

let current: { proposal_id: number; content_sha256: string } | null = null;

function csrfOf(form: HTMLFormElement | null): string {
  return (form?.querySelector('input[name="_csrf"]') as HTMLInputElement | null)?.value ?? '';
}
function say(el: HTMLElement | null, text: string): void {
  if (el) el.textContent = text;
}
async function post(url: string, form: HTMLFormElement | null, body: unknown): Promise<{ ok: boolean; status: number; data: any }> {
  const res = await fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfOf(form) },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data };
}

reviewed?.addEventListener('change', () => {
  if (approveBtn) approveBtn.disabled = !(reviewed.checked && current);
});

proposeForm?.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (!proposeForm || !proposeBtn) return;
  const fd = new FormData(proposeForm);
  const request = String(fd.get('request') ?? '').trim();
  if (!request) return say(statusEl, 'Describe the change first.');
  current = null;
  if (panel) panel.hidden = true;
  if (reviewed) reviewed.checked = false;
  if (approveBtn) approveBtn.disabled = true;
  say(resultEl, '');
  proposeBtn.disabled = true;
  say(statusEl, 'Asking the agent for a proposal…');
  try {
    const r = await post('/api/v1/agents/changes/propose', proposeForm, { agent_id: fd.get('agent_id'), path: fd.get('path'), request });
    if (!r.ok || !r.data?.data) return say(statusEl, r.data?.error?.message ?? `The request failed (${r.status}).`);
    const p = r.data.data;
    current = { proposal_id: p.proposal_id, content_sha256: p.content_sha256 };
    say(summaryEl, `${p.agent}: ${p.summary}`);
    say(metaEl, `Proposal #${p.proposal_id} · ${p.repository} · branch ${p.branch} · ${p.path} · expires ${new Date(p.expires_at).toLocaleTimeString()}`);
    say(diffEl, p.diff);
    if (panel) panel.hidden = false;
    say(statusEl, 'Proposal ready. Review the diff before approving.');
  } catch {
    say(statusEl, 'The network request failed. Try again.');
  } finally {
    proposeBtn.disabled = false;
  }
});

approveForm?.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (!current || !reviewed?.checked || !approveBtn) return;
  approveBtn.disabled = true;
  say(resultEl, 'Committing the reviewed change…');
  try {
    const r = await post('/api/v1/agents/changes/approve', approveForm, current);
    if (!r.ok || !r.data?.data) {
      say(resultEl, r.data?.error?.message ?? `Approval failed (${r.status}).`);
      return;
    }
    const d = r.data.data;
    if (resultEl) {
      resultEl.textContent = '';
      const p = document.createElement('p');
      p.textContent = `${d.message} `;
      const a = document.createElement('a');
      a.href = d.commit_url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = `View commit ${String(d.commit_sha).slice(0, 7)} on GitHub`;
      p.appendChild(a);
      resultEl.appendChild(p);
    }
    current = null; // a proposal can be approved only once
    if (reviewed) reviewed.checked = false;
  } catch {
    say(resultEl, 'The network request failed. Try again.');
    approveBtn.disabled = false;
  }
});

export {};
