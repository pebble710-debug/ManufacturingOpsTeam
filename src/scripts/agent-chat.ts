// Agents page chat (authorized administrators only; the server enforces every check again).
// Sends JSON to POST /api/v1/agents/chat with the session's CSRF token. All text is inserted with
// textContent (never HTML). The conversation lives only in this page's memory and is limited in size.
const form = document.getElementById('agent-chat-form') as HTMLFormElement | null;
const agentSel = document.getElementById('agent-chat-agent') as HTMLSelectElement | null;
const msg = document.getElementById('agent-chat-message') as HTMLTextAreaElement | null;
const send = document.getElementById('agent-chat-send') as HTMLButtonElement | null;
const clear = document.getElementById('agent-chat-clear') as HTMLButtonElement | null;
const log = document.getElementById('agent-chat-log') as HTMLOListElement | null;
const statusEl = document.getElementById('agent-chat-status');

type Turn = { role: 'user' | 'assistant'; content: string };
const MAX_HISTORY = 6;
let chatHistory: Turn[] = [];

function addEntry(who: string, text: string, kind: 'user' | 'agent' | 'error'): void {
  if (!log) return;
  const li = document.createElement('li');
  li.className = kind === 'error' ? 'alert alert--error' : 'card';
  const head = document.createElement('p');
  const strong = document.createElement('strong');
  strong.textContent = who;
  head.appendChild(strong);
  const body = document.createElement('p');
  body.className = 'pre-line';
  body.textContent = text;
  li.append(head, body);
  log.appendChild(li);
  li.scrollIntoView({ block: 'nearest' });
}

function reset(): void {
  chatHistory = [];
  if (log) log.textContent = '';
  if (statusEl) statusEl.textContent = '';
}

agentSel?.addEventListener('change', reset);
clear?.addEventListener('click', reset);

form?.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (!form || !agentSel || !msg || !send) return;
  const text = msg.value.trim();
  if (!text) {
    if (statusEl) statusEl.textContent = 'Type a message first.';
    msg.focus();
    return;
  }
  const csrf = (form.querySelector('input[name="_csrf"]') as HTMLInputElement | null)?.value ?? '';
  const agentLabel = agentSel.options[agentSel.selectedIndex]?.text ?? agentSel.value;
  addEntry('You', text, 'user');
  send.disabled = true;
  send.setAttribute('aria-busy', 'true');
  if (statusEl) statusEl.textContent = `Waiting for ${agentLabel}…`;
  try {
    const res = await fetch('/api/v1/agents/chat', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
      body: JSON.stringify({ agent_id: agentSel.value, message: text, history: chatHistory.slice(-MAX_HISTORY) }),
    });
    const data = (await res.json().catch(() => null)) as
      | { data?: { agent: string; reply: string; model: string; truncated: boolean }; error?: { message?: string } }
      | null;
    if (!res.ok || !data?.data) {
      const m = data?.error?.message ?? `The request failed (${res.status}).`;
      addEntry('Error', m, 'error');
      if (statusEl) statusEl.textContent = '';
      return;
    }
    const r = data.data;
    addEntry(`${r.agent} (${r.model})`, r.reply + (r.truncated ? '\n[Answer shortened]' : ''), 'agent');
    chatHistory.push({ role: 'user', content: text }, { role: 'assistant', content: r.reply });
    if (chatHistory.length > MAX_HISTORY) chatHistory = chatHistory.slice(-MAX_HISTORY);
    msg.value = '';
    if (statusEl) statusEl.textContent = 'Answer received.';
  } catch {
    addEntry('Error', 'The network request failed. Try again.', 'error');
    if (statusEl) statusEl.textContent = '';
  } finally {
    send.disabled = false;
    send.removeAttribute('aria-busy');
  }
});

export {};
