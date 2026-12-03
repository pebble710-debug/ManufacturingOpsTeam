import { describe, expect, it } from 'vitest';
import { agentDefinition, agentKnowledge, buildSystemPrompt, apiModelFor, KNOWLEDGE_CHAR_LIMIT } from '../../../src/lib/agents/brains';
import { agents } from '../../../src/components/agents-data';

describe('agent brains (server-only system prompts)', () => {
  it('loads a definition and safe knowledge for all 12 agents', () => {
    expect(agents).toHaveLength(12);
    for (const a of agents) {
      const def = agentDefinition(a.id);
      expect(def, a.id).toBeTruthy();
      expect(def!.startsWith('---')).toBe(false); // frontmatter stripped
      expect(def).toContain(a.person);
      const k = agentKnowledge(a.id);
      expect(k.files.length, a.id).toBeGreaterThan(0);
      expect(k.text.length).toBeLessThanOrEqual(KNOWLEDGE_CHAR_LIMIT + 60);
      expect(k.files.every((f) => /\/(lessons|decisions|changelog)\.md$/.test(f))).toBe(true); // no README or other docs
    }
  });
  it('builds a fixed identity prompt with read-only rules, and maps models', () => {
    const p = buildSystemPrompt('qa-tester')!;
    expect(p).toContain('You are Quinn, the QA Tester');
    expect(p).toMatch(/READ-ONLY/);
    expect(p).toMatch(/cannot run tools/);
    expect(p).toContain('## Your agent definition');
    expect(buildSystemPrompt('not-an-agent')).toBeNull();
    expect(apiModelFor('orchestrator')).toBe('claude-opus-5-5');
    expect(apiModelFor('frontend-developer')).toBe('claude-sonnet-5-5');
  });
});
