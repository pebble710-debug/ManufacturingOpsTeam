// The only module that reads process.env for mode decisions (ADR-003 D-13). Fail-safe: 'local' needs a positive signal.
export function appEnv(): 'local' | 'deployed' {
  const netlifyMarker = ['NETLIFY', 'SITE_ID', 'DEPLOY_ID', 'CONTEXT'].some((k) => !!process.env[k]);
  if (import.meta.env?.DEV === true) return 'local';
  if (process.env.APP_ENV === 'local' && !netlifyMarker) return 'local';
  return 'deployed';
}
export function isDemoResetEnabled(): boolean {
  return process.env.DEMO_RESET_ENABLED === 'true';
}
/** True only for the Astro dev server (build-time constant): selects the non-__Host- cookie name. */
export function isDevServer(): boolean {
  return import.meta.env?.DEV === true;
}

// ----------------------------------------------------------------------------- AI agent chat (paid API)
// Off by default. Enabled only when AGENT_CHAT_ENABLED is exactly "true"; usable only by Admin users whose
// username is listed in AGENT_CHAT_ALLOWED_USERS (comma-separated). ANTHROPIC_API_KEY is read only on the server.
export function isAgentChatEnabled(): boolean {
  return process.env.AGENT_CHAT_ENABLED === 'true';
}
export function agentChatAllowedUsers(): Set<string> {
  return new Set(
    (process.env.AGENT_CHAT_ALLOWED_USERS ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}
function intEnv(name: string, def: number, min: number, max: number): number {
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n >= min && n <= max ? n : def;
}
/** Spending limits (defaults are conservative for a class demo). */
export function agentChatLimits(): { perUserPerHour: number; globalPerDay: number } {
  return {
    perUserPerHour: intEnv('AGENT_CHAT_MAX_PER_USER_HOUR', 10, 1, 100),
    globalPerDay: intEnv('AGENT_CHAT_MAX_PER_DAY', 50, 1, 1000),
  };
}

// ----------------------------------------------------------------------------- Agent code-change proposals
// Off by default. Enabled only when AGENT_CHANGES_ENABLED is exactly "true"; usable only by Admin users whose
// username EXACTLY matches an entry in AGENT_CHANGES_ALLOWED_USERS (comma-separated). GITHUB_TOKEN and
// ANTHROPIC_API_KEY are read only on the server.
export function isAgentChangesEnabled(): boolean {
  return process.env.AGENT_CHANGES_ENABLED === 'true';
}
export function agentChangesAllowedUsers(): Set<string> {
  return new Set((process.env.AGENT_CHANGES_ALLOWED_USERS ?? '').split(',').map((s) => s.trim()).filter(Boolean));
}
export function agentChangesLimits(): { proposalsPerUserPerHour: number; approvalsPerDay: number } {
  return {
    proposalsPerUserPerHour: intEnv('AGENT_CHANGES_MAX_PROPOSALS_PER_HOUR', 5, 1, 50),
    approvalsPerDay: intEnv('AGENT_CHANGES_MAX_APPROVALS_PER_DAY', 5, 1, 50),
  };
}
