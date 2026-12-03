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
