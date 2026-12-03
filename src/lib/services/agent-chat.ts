// E-54 Agents chat: a READ-ONLY conversation with one of the 12 project agents via the Anthropic API.
// Security (on top of the pipeline's session, CSRF, content-type, Admin role and AGENT_CHAT_ENABLED flag checks):
//   - the username must be in AGENT_CHAT_ALLOWED_USERS (explicit authorization for a paid feature);
//   - the system prompt is built on the server from the agent's own definition (src/lib/agents/brains.ts);
//     the browser sends only an agent id and user text, never instructions or a system prompt;
//   - no tools are offered to the model, so it cannot act on files, GitHub, the database or deployments;
//   - limits on input size, history, output tokens, per-user hourly and global daily requests, and time.
// ANTHROPIC_API_KEY is read only here, on the server; it is never logged or returned.
import Anthropic from '@anthropic-ai/sdk';
import type { Sql } from '../db';
import { audit } from '../audit';
import { agentChatAllowedUsers, agentChatLimits } from '../env';
import { HttpError, validation } from '../http/errors';
import { apiModelFor, buildSystemPrompt, findAgent } from '../agents/brains';
import type { Actor } from './common';

export const MAX_MESSAGE_CHARS = 2000;
export const MAX_HISTORY_MESSAGES = 6;
export const MAX_HISTORY_CHARS = 8000;
export const MAX_OUTPUT_TOKENS = 2000; // includes the model's thinking tokens
export const MAX_REPLY_CHARS = 6000;
export const TIMEOUT_MS = 45_000; // below the 60 s synchronous function limit

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}
export interface ChatInput {
  agent_id: string;
  message: string;
  history?: ChatTurn[];
}

/** The part of the SDK this service uses (lets tests inject a mock; never a real network call in tests). */
export type MessagesClient = Pick<Anthropic, 'beta'>;
let clientFactory: ((apiKey: string) => MessagesClient) | null = null;
export function setAgentChatClientFactoryForTests(f: ((apiKey: string) => MessagesClient) | null): void {
  clientFactory = f;
}
export function makeClient(apiKey: string): MessagesClient {
  if (clientFactory) return clientFactory(apiKey);
  return new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: 1 });
}

function str(v: unknown, field: string, max: number, fields: Record<string, string>): string {
  if (typeof v !== 'string' || !v.trim()) {
    fields[field] = 'is required';
    return '';
  }
  if (v.length > max) fields[field] = `must be at most ${max} characters`;
  return v.trim();
}

export function parseChatInput(raw: Record<string, unknown>): ChatInput {
  const allowed = new Set(['agent_id', 'message', 'history']);
  for (const k of Object.keys(raw)) if (!allowed.has(k)) throw new HttpError(400, 'UNKNOWN_FIELD', `Unknown field: ${k}`);
  const fields: Record<string, string> = {};
  const agent_id = str(raw.agent_id, 'agent_id', 64, fields);
  if (agent_id && !findAgent(agent_id)) fields.agent_id = 'is not one of the 12 project agents';
  const message = str(raw.message, 'message', MAX_MESSAGE_CHARS, fields);
  const history: ChatTurn[] = [];
  if (raw.history !== undefined) {
    if (!Array.isArray(raw.history) || raw.history.length > MAX_HISTORY_MESSAGES) {
      fields.history = `must be a list of at most ${MAX_HISTORY_MESSAGES} messages`;
    } else {
      let total = 0;
      raw.history.forEach((t, i) => {
        const turn = t as Record<string, unknown>;
        const expected = i % 2 === 0 ? 'user' : 'assistant'; // strict alternation, starting with the user
        if (!turn || typeof turn !== 'object' || turn.role !== expected || typeof turn.content !== 'string' || Object.keys(turn).some((k) => k !== 'role' && k !== 'content')) {
          fields.history = 'must alternate user/assistant turns with text content only';
          return;
        }
        total += turn.content.length;
        history.push({ role: expected, content: turn.content });
      });
      if (history.length % 2 !== 0) fields.history = 'must end with an assistant turn';
      if (total > MAX_HISTORY_CHARS) fields.history = `must be at most ${MAX_HISTORY_CHARS} characters in total`;
    }
  }
  if (Object.keys(fields).length) throw validation(fields);
  return { agent_id, message, history };
}

async function enforceLimits(sql: Sql, user: Actor): Promise<void> {
  const { perUserPerHour, globalPerDay } = agentChatLimits();
  const [r] = await sql<{ user_hour: number; day: number }[]>`
    SELECT count(*) FILTER (WHERE user_id = ${user.id} AND at > now() - interval '1 hour')::int AS user_hour,
           count(*) FILTER (WHERE at > now() - interval '1 day')::int AS day
    FROM audit_log WHERE action = 'AGENT_CHAT' AND at > now() - interval '1 day'`;
  if (r.user_hour >= perUserPerHour) {
    throw new HttpError(429, 'AGENT_CHAT_RATE_LIMITED', 'Agent chat limit reached for this hour. Try again later.', { headers: { 'Retry-After': '3600' } });
  }
  if (r.day >= globalPerDay) {
    throw new HttpError(429, 'AGENT_CHAT_DAILY_LIMIT', 'The daily agent chat limit has been reached. Try again tomorrow.', { headers: { 'Retry-After': '3600' } });
  }
}

export interface ChatReply {
  agent_id: string;
  agent: string;
  model: string;
  reply: string;
  truncated: boolean;
  stop_reason: string | null;
  usage: { input_tokens: number; output_tokens: number };
}

export async function chatWithAgent(sql: Sql, user: Actor, raw: Record<string, unknown>): Promise<ChatReply> {
  // 1. Explicit authorization for the paid feature (the pipeline already required the Admin role and the flag).
  if (!agentChatAllowedUsers().has(String(user.username).toLowerCase())) {
    throw new HttpError(403, 'AGENT_CHAT_NOT_AUTHORIZED', 'Your account is not authorized to use agent chat.');
  }
  const input = parseChatInput(raw);
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new HttpError(503, 'AGENT_CHAT_UNAVAILABLE', 'Agent chat is not configured.');
  await enforceLimits(sql, user);

  const agent = findAgent(input.agent_id)!;
  const system = buildSystemPrompt(agent.id);
  const model = apiModelFor(agent.id);
  if (!system || !model) throw new HttpError(503, 'AGENT_CHAT_UNAVAILABLE', 'Agent chat is not configured.');

  const messages: Anthropic.Beta.BetaMessageParam[] = [
    ...(input.history ?? []).map((t) => ({ role: t.role, content: t.content })),
    { role: 'user', content: input.message },
  ];

  // 2. Record the request before the paid call, so limits count attempts (no message text is stored).
  await audit(sql, { userId: user.id, action: 'AGENT_CHAT', table: 'agent', recordId: agent.id, changes: { model, chars: input.message.length, history: input.history?.length ?? 0 } });

  let res: Anthropic.Beta.BetaMessage;
  try {
    res = await makeClient(apiKey).beta.messages.create(
      {
        model,
        max_tokens: MAX_OUTPUT_TOKENS,
        output_config: { effort: 'low' },
        system,
        messages,
        // Read-only: no tools are passed. Refusal fallback per current API guidance.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      },
      { timeout: TIMEOUT_MS },
    );
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) throw new HttpError(429, 'AGENT_CHAT_PROVIDER_BUSY', 'The AI service is busy. Try again shortly.', { headers: { 'Retry-After': '60' } });
    if (e instanceof Anthropic.APIConnectionTimeoutError) throw new HttpError(504, 'AGENT_CHAT_TIMEOUT', 'The agent took too long to answer. Try a shorter question.');
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new HttpError(503, 'AGENT_CHAT_UNAVAILABLE', 'Agent chat is not configured.');
    if (e instanceof Anthropic.APIError) throw new HttpError(502, 'AGENT_CHAT_PROVIDER_ERROR', 'The AI service returned an error. Try again later.');
    throw new HttpError(502, 'AGENT_CHAT_PROVIDER_ERROR', 'The AI service could not be reached. Try again later.');
  }

  let reply = '';
  if (res.stop_reason === 'refusal') {
    reply = 'I can\'t help with that request.';
  } else {
    for (const block of res.content) if (block.type === 'text') reply += block.text;
    reply = reply.trim();
    if (!reply && res.stop_reason === 'max_tokens') reply = 'My answer was too long for this chat. Please ask a narrower question.';
  }
  const truncated = reply.length > MAX_REPLY_CHARS;
  if (truncated) reply = `${reply.slice(0, MAX_REPLY_CHARS)} …`;

  return {
    agent_id: agent.id,
    agent: `${agent.person} — ${agent.role}`,
    model: res.model ?? model,
    reply,
    truncated: truncated || res.stop_reason === 'max_tokens',
    stop_reason: res.stop_reason ?? null,
    usage: { input_tokens: res.usage?.input_tokens ?? 0, output_tokens: res.usage?.output_tokens ?? 0 },
  };
}
