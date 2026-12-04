// Pure policy for agent code-change proposals (no network, no database, never executes proposed content).
// Proposed changes are find-and-replace edits applied as TEXT to an existing, allow-listed file.
import { createHash } from 'node:crypto';

/**
 * The ONLY files an agent may change. Presentation-only stylesheets: they contain no executable code, cannot
 * reach the server, and the deployed CSP (`style-src 'self'`, no remote URLs) limits what CSS can do.
 * Everything else is blocked: any .ts/.astro/.js file (they run at build or request time), auth, permissions,
 * migrations, server functions, workflows, config, secrets, and agent instructions (.claude/, knowledge/).
 * Widening this list needs a security review (security-reviewer).
 */
export const ALLOWED_FILES: ReadonlySet<string> = new Set(['src/styles/app.css', 'src/styles/tokens.css']);

export const MAX_EDITS = 5;
export const MAX_EDIT_CHARS = 2000; // per old/new string
export const MAX_CHANGED_CHARS = 4000; // sum of all new strings
export const MAX_DIFF_LINES = 120;
export const MAX_FILE_BYTES = 80_000;
export const MAX_REQUEST_CHARS = 1000;
export const PROPOSAL_TTL_MINUTES = 30;

export class PolicyError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

/** Exact allowlist match after rejecting anything path-like that could be ambiguous. */
export function validatePath(path: unknown): string {
  if (typeof path !== 'string' || !path) throw new PolicyError('PATH_NOT_ALLOWED', 'A file path is required.');
  if (path.length > 200 || /[\\\0%]|\.\.|^\/|\/\/|\s/.test(path)) throw new PolicyError('PATH_NOT_ALLOWED', 'This path is not allowed.');
  if (!ALLOWED_FILES.has(path)) throw new PolicyError('PATH_NOT_ALLOWED', 'Only allow-listed stylesheet files can be changed.');
  return path;
}

/** Content rules for CSS: no remote loads, no legacy script hooks, no markup injection. */
const CSS_BLOCKED: Array<[RegExp, string]> = [
  [/@import\b/i, '@import is not allowed'],
  [/\burl\s*\(/i, 'url() is not allowed'],
  [/expression\s*\(/i, 'expression() is not allowed'],
  [/javascript\s*:/i, 'javascript: is not allowed'],
  [/-moz-binding|(?:^|[^-\w])behavior\s*:/i, 'script-binding properties are not allowed'], // IE `behavior:`, not `scroll-behavior:`
  [/<\/?\s*(style|script)\b/i, 'markup is not allowed'],
];
export function validateCss(text: string): void {
  for (const [re, why] of CSS_BLOCKED) if (re.test(text)) throw new PolicyError('CONTENT_NOT_ALLOWED', `Proposed content rejected: ${why}.`);
  if (text.includes('\u0000')) throw new PolicyError('CONTENT_NOT_ALLOWED', 'Proposed content rejected: control characters.');
}

/**
 * Validate a proposed change against the TRUSTED current file. The existing stylesheet may legitimately contain
 * lines that match a blocked pattern (app.css starts with `@import "./tokens.css";`), so checking the whole
 * resulting file would reject every proposal. Instead:
 *   1. every edit's new text must be free of blocked patterns (no new @import, url(), scripts, markup);
 *   2. every line of the resulting file that matches a blocked pattern must already exist, byte for byte, in the
 *      trusted file, no more often than before, so an existing line can't be repointed or split.
 */
export function validateCssChange(base: string, next: string, edits: Edit[] = []): void {
  for (const e of edits) validateCss(e.new);
  if (next.includes('\u0000')) throw new PolicyError('CONTENT_NOT_ALLOWED', 'Proposed content rejected: control characters.');
  const trusted = new Map<string, number>();
  for (const line of base.split('\n')) if (CSS_BLOCKED.some(([re]) => re.test(line))) trusted.set(line, (trusted.get(line) ?? 0) + 1);
  for (const line of next.split('\n')) {
    const hit = CSS_BLOCKED.find(([re]) => re.test(line));
    if (!hit) continue;
    const left = trusted.get(line) ?? 0;
    if (left <= 0) throw new PolicyError('CONTENT_NOT_ALLOWED', `Proposed content rejected: ${hit[1]}.`);
    trusted.set(line, left - 1);
  }
}

export interface Edit {
  old: string;
  new: string;
}

/** Validate edit shape and limits. */
export function validateEdits(edits: unknown): Edit[] {
  if (!Array.isArray(edits) || edits.length === 0) throw new PolicyError('NO_EDITS', 'The agent did not propose any edit.');
  if (edits.length > MAX_EDITS) throw new PolicyError('TOO_LARGE', `At most ${MAX_EDITS} edits are allowed.`);
  let changed = 0;
  const out: Edit[] = [];
  for (const e of edits) {
    const o = (e as Edit)?.old;
    const n = (e as Edit)?.new;
    if (typeof o !== 'string' || typeof n !== 'string' || !o) throw new PolicyError('BAD_EDIT', 'Each edit needs non-empty "old" text and a "new" text.');
    if (o.length > MAX_EDIT_CHARS || n.length > MAX_EDIT_CHARS) throw new PolicyError('TOO_LARGE', `Each edit is limited to ${MAX_EDIT_CHARS} characters.`);
    if (o === n) throw new PolicyError('BAD_EDIT', 'An edit does not change anything.');
    changed += n.length;
    out.push({ old: o, new: n });
  }
  if (changed > MAX_CHANGED_CHARS) throw new PolicyError('TOO_LARGE', `The change is limited to ${MAX_CHANGED_CHARS} new characters.`);
  return out;
}

/** Apply edits as plain text. Each "old" must occur exactly once in the current text. */
export function applyEdits(base: string, edits: Edit[]): string {
  let text = base;
  for (const e of edits) {
    const first = text.indexOf(e.old);
    if (first < 0) throw new PolicyError('EDIT_NOT_FOUND', 'An edit refers to text that is not in the file.');
    if (text.indexOf(e.old, first + 1) >= 0) throw new PolicyError('EDIT_AMBIGUOUS', 'An edit refers to text that appears more than once.');
    text = text.slice(0, first) + e.new + text.slice(first + e.old.length);
  }
  if (Buffer.byteLength(text, 'utf8') > MAX_FILE_BYTES) throw new PolicyError('TOO_LARGE', 'The resulting file is too large.');
  return text;
}

export function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** Unified diff (3 lines of context) between two texts, using an LCS over lines. */
export function unifiedDiff(path: string, a: string, b: string, context = 3): string {
  const A = a.split('\n');
  const B = b.split('\n');
  // Trim common prefix/suffix so the LCS table stays small for typical edits.
  let pre = 0;
  while (pre < A.length && pre < B.length && A[pre] === B[pre]) pre++;
  let suf = 0;
  while (suf < A.length - pre && suf < B.length - pre && A[A.length - 1 - suf] === B[B.length - 1 - suf]) suf++;
  const a1 = A.slice(pre, A.length - suf);
  const b1 = B.slice(pre, B.length - suf);
  const n = a1.length;
  const m = b1.length;
  if (n * m > 4_000_000) throw new PolicyError('TOO_LARGE', 'The change is too large to review.');
  const L: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a1[i] === b1[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  type Op = { t: ' ' | '-' | '+'; s: string; ai: number; bi: number };
  const ops: Op[] = [];
  for (let k = 0; k < pre; k++) ops.push({ t: ' ', s: A[k], ai: k, bi: k });
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a1[i] === b1[j]) { ops.push({ t: ' ', s: a1[i], ai: pre + i, bi: pre + j }); i++; j++; }
    else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) { ops.push({ t: '+', s: b1[j], ai: pre + i, bi: pre + j }); j++; }
    else { ops.push({ t: '-', s: a1[i], ai: pre + i, bi: pre + j }); i++; }
  }
  for (let k = 0; k < suf; k++) ops.push({ t: ' ', s: A[A.length - suf + k], ai: A.length - suf + k, bi: B.length - suf + k });

  const out = [`--- a/${path}`, `+++ b/${path}`];
  let k = 0;
  while (k < ops.length) {
    if (ops[k].t === ' ') { k++; continue; }
    const start = Math.max(0, k - context);
    let end = k;
    let lastChange = k;
    while (end < ops.length && (ops[end].t !== ' ' || end - lastChange <= context * 2)) {
      if (ops[end].t !== ' ') lastChange = end;
      end++;
    }
    end = Math.min(ops.length, lastChange + context + 1);
    const hunk = ops.slice(start, end);
    const aLen = hunk.filter((o) => o.t !== '+').length;
    const bLen = hunk.filter((o) => o.t !== '-').length;
    out.push(`@@ -${hunk[0].ai + 1},${aLen} +${hunk[0].bi + 1},${bLen} @@`);
    for (const o of hunk) out.push(`${o.t}${o.s}`);
    k = end;
  }
  const changedLines = out.filter((l) => /^[+-](?![+-]{2} )/.test(l)).length;
  if (changedLines > MAX_DIFF_LINES) throw new PolicyError('TOO_LARGE', `The change is limited to ${MAX_DIFF_LINES} changed lines.`);
  return out.join('\n');
}
