import { describe, expect, it } from 'vitest';
import { ALLOWED_FILES, PolicyError, applyEdits, sha256, unifiedDiff, validateCss, validateEdits, validatePath } from '../../../src/lib/agents/change-policy';

const code = (fn: () => unknown) => { try { fn(); return 'ok'; } catch (e) { return (e as PolicyError).code; } };

describe('agent change policy', () => {
  it('allows only the exact allow-listed stylesheets', () => {
    expect([...ALLOWED_FILES].sort()).toEqual(['src/styles/app.css', 'src/styles/tokens.css']);
    expect(validatePath('src/styles/app.css')).toBe('src/styles/app.css');
    for (const p of [
      '../src/styles/app.css', 'src/styles/../lib/auth/session.ts', '/src/styles/app.css', 'src\\styles\\app.css', 'src/styles/app.css%00',
      'src//styles/app.css', 'src/styles/new.css', '.env', '.github/workflows/ci.yml', 'netlify/database/migrations/0001_core_schema/migration.sql',
      'src/lib/auth/permissions.ts', 'src/middleware.ts', '.claude/agents/orchestrator.md', 'knowledge/orchestrator/lessons.md', 'netlify.toml',
      'src/pages/api/v1/[...path].ts', 'package.json', 'SRC/styles/app.css', 'src/styles/app.css ', '',
    ]) expect(code(() => validatePath(p)), p).toBe('PATH_NOT_ALLOWED');
    expect(code(() => validatePath(42))).toBe('PATH_NOT_ALLOWED');
  });

  it('blocks unsafe CSS content', () => {
    expect(code(() => validateCss('.a { color: red; }'))).toBe('ok');
    for (const bad of ['@import "x.css";', '.a{background:url(https://evil.example/x)}', '.a{width:expression(alert(1))}', '.a{b:javascript:1}', '.a{-moz-binding:x}', '</style><script>', '.a{behavior: x}'])
      expect(code(() => validateCss(bad)), bad).toBe('CONTENT_NOT_ALLOWED');
  });

  it('validates edits and their limits', () => {
    expect(code(() => validateEdits([]))).toBe('NO_EDITS');
    expect(code(() => validateEdits([{ old: '', new: 'x' }]))).toBe('BAD_EDIT');
    expect(code(() => validateEdits([{ old: 'a', new: 'a' }]))).toBe('BAD_EDIT');
    expect(code(() => validateEdits(Array.from({ length: 6 }, (_, i) => ({ old: `a${i}`, new: 'b' }))))).toBe('TOO_LARGE');
    expect(code(() => validateEdits([{ old: 'a', new: 'x'.repeat(2001) }]))).toBe('TOO_LARGE');
    expect(code(() => validateEdits([{ old: 'a', new: 'x'.repeat(1500) }, { old: 'b', new: 'y'.repeat(1500) }, { old: 'c', new: 'z'.repeat(1500) }]))).toBe('TOO_LARGE');
  });

  it('applies edits as plain text: exact, unique matches only', () => {
    const base = '.a { color: red; }\n.b { color: blue; }\n';
    expect(applyEdits(base, [{ old: 'color: red', new: 'color: green' }])).toBe('.a { color: green; }\n.b { color: blue; }\n');
    expect(code(() => applyEdits(base, [{ old: 'color: purple', new: 'x' }]))).toBe('EDIT_NOT_FOUND');
    expect(code(() => applyEdits(base, [{ old: 'color', new: 'x' }]))).toBe('EDIT_AMBIGUOUS');
  });

  it('produces a readable unified diff and a stable hash', () => {
    const a = Array.from({ length: 20 }, (_, i) => `.c${i} { margin: ${i}px; }`).join('\n');
    const b = a.replace('.c10 { margin: 10px; }', '.c10 { margin: 12px; }');
    const d = unifiedDiff('src/styles/app.css', a, b);
    expect(d).toContain('--- a/src/styles/app.css');
    expect(d).toContain('-.c10 { margin: 10px; }');
    expect(d).toContain('+.c10 { margin: 12px; }');
    expect(d).toMatch(/@@ -8,7 \+8,7 @@/);
    expect(sha256('x')).toMatch(/^[0-9a-f]{64}$/);
  });
});

// Regression (2026-12-04): live proposals for app.css failed with "@import is not allowed" because the validator
// checked the WHOLE resulting file, which always contains the trusted `@import "./tokens.css";` on line 1.
import { readFileSync } from 'node:fs';
import { validateCssChange } from '../../../src/lib/agents/change-policy';

describe('regression: existing trusted CSS vs newly introduced unsafe CSS', () => {
  const APP = readFileSync(new URL('../../../src/styles/app.css', import.meta.url), 'utf8');
  const TOKENS = readFileSync(new URL('../../../src/styles/tokens.css', import.meta.url), 'utf8');
  const apply = (base: string, old: string, neu: string) => ({ next: applyEdits(base, [{ old, new: neu }]), edits: [{ old, new: neu }] });
  const firstRule = (css: string) => css.split('\n').find((l) => /^\s*[a-z-]+\s*:\s*[^;]+;\s*$/i.test(l) && !/@import|url\(|behavior/i.test(l))!;

  it('reproduces the original bug: the whole-file check rejects the real app.css because of its existing @import', () => {
    expect(APP.split('\n')[0]).toBe('@import "./tokens.css";');
    expect(code(() => validateCss(APP))).toBe('CONTENT_NOT_ALLOWED');
  });

  it('accepts a harmless change to the real app.css (existing @import preserved)', () => {
    const line = firstRule(APP);
    const { next, edits } = apply(APP, line, line.replace(/;\s*$/, '; /* tweak */'));
    expect(code(() => validateCssChange(APP, next, edits))).toBe('ok');
  });

  it('accepts a harmless change to the real tokens.css (existing scroll-behavior preserved; not an IE behavior:)', () => {
    expect(TOKENS).toContain('scroll-behavior: auto');
    const line = firstRule(TOKENS);
    const { next, edits } = apply(TOKENS, line, line.replace(/;\s*$/, '; /* tweak */'));
    expect(code(() => validateCssChange(TOKENS, next, edits))).toBe('ok');
    expect(code(() => validateCss('html { scroll-behavior: smooth; }'))).toBe('ok');
    expect(code(() => validateCss('.x { behavior: url(x.htc); }'))).toBe('CONTENT_NOT_ALLOWED');
  });

  it('still rejects newly introduced unsafe CSS in the real app.css', () => {
    const line = firstRule(APP);
    const cases: Array<[string, string]> = [
      ['new @import', `${line}\n@import "https://evil.example/x.css";`],
      ['new url()', `${line}\n.x { background: url(https://evil.example/p.png); }`],
      ['javascript:', `${line}\n.x { b: javascript:alert(1); }`],
      ['markup', `${line}\n</style><script>alert(1)</script>`],
      ['expression()', `${line}\n.x { width: expression(alert(1)); }`],
    ];
    for (const [name, neu] of cases) {
      const { next, edits } = apply(APP, line, neu);
      expect(code(() => validateCssChange(APP, next, edits)), name).toBe('CONTENT_NOT_ALLOWED');
    }
  });

  it('rejects repointing or duplicating the existing @import even when the edit text itself looks harmless', () => {
    // Edit only the quoted target: the resulting @import line is not in the trusted file.
    const r1 = apply(APP, '"./tokens.css"', '"https://evil.example/x.css"');
    expect(code(() => validateCssChange(APP, r1.next, r1.edits))).toBe('CONTENT_NOT_ALLOWED');
    // Duplicate the trusted line: allowed once, not twice.
    const twice = `@import "./tokens.css";\n${APP}`;
    expect(code(() => validateCssChange(APP, twice, []))).toBe('CONTENT_NOT_ALLOWED');
    // Split the trusted line across lines.
    const split = APP.replace('@import "./tokens.css";', '@import\n"https://evil.example/x.css";');
    expect(code(() => validateCssChange(APP, split, []))).toBe('CONTENT_NOT_ALLOWED');
  });
});
