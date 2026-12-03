# Agent Brains — ManufacturingOpsTeam

How each of the 12 Claude Code subagents "thinks": its identity and personality, the model it runs on,
the skills preloaded into its context, and the knowledge folder it reads and writes. Generated on
2026-12-03 by agent-builder (Ada) from `.claude/agents/*.md` and `docs/software-team.md`. If this page
and an agent file ever disagree, the agent file wins.

## What makes up an agent's brain

| Layer | Where it lives | What it gives the agent |
|---|---|---|
| Identity and rules (system prompt) | `.claude/agents/<name>.md` | Name, personality, mission, responsibilities, deliverables, collaboration rules |
| Model | `model:` in the agent file | `opus` for coordination, architecture, security and agent design; `sonnet` for implementation, design, QA and DevOps |
| Skills (preloaded) | `.claude/skills/<skill>/SKILL.md`, listed in `skills:` | Shared procedures and rules, such as KPI formulas, the security checklist and the hand-off format |
| Knowledge (long-term memory) | `knowledge/<name>/` | Lessons, decisions and evidence the agent recorded on past tasks; read at the start of a task, appended at the end |
| Project context | `CLAUDE.md`, `docs/` | Scope contract, ADRs, data model, API contract, UI spec |

## Roster

| Agent | Person | Role | Model | Knowledge folder |
|---|---|---|---|---|
| `orchestrator` | Olivia | Orchestrator | opus | [`knowledge/orchestrator/`](../knowledge/orchestrator/) |
| `product-manager` | Priya | Product Manager | sonnet | [`knowledge/product-manager/`](../knowledge/product-manager/) |
| `software-architect` | Marcus | Software Architect | opus | [`knowledge/software-architect/`](../knowledge/software-architect/) |
| `ux-ui-designer` | Maya | UX/UI Designer | sonnet | [`knowledge/ux-ui-designer/`](../knowledge/ux-ui-designer/) |
| `frontend-developer` | Felix | Front-End Developer | sonnet | [`knowledge/frontend-developer/`](../knowledge/frontend-developer/) |
| `backend-developer` | Diego | Back-End Developer | sonnet | [`knowledge/backend-developer/`](../knowledge/backend-developer/) |
| `data-model-specialist` | Dana | Database / Data Model Specialist | sonnet | [`knowledge/data-model-specialist/`](../knowledge/data-model-specialist/) |
| `dashboard-analytics-developer` | Kenji | Dashboard & Analytics Developer | sonnet | [`knowledge/dashboard-analytics-developer/`](../knowledge/dashboard-analytics-developer/) |
| `qa-tester` | Quinn | QA Tester | sonnet | [`knowledge/qa-tester/`](../knowledge/qa-tester/) |
| `security-reviewer` | Sasha | Security Reviewer | opus | [`knowledge/security-reviewer/`](../knowledge/security-reviewer/) |
| `devops-engineer` | Theo | DevOps Engineer | sonnet | [`knowledge/devops-engineer/`](../knowledge/devops-engineer/) |
| `agent-builder` | Ada | Agent Builder | opus | [`knowledge/agent-builder/`](../knowledge/agent-builder/) |

## Agents

### Olivia — Orchestrator (`orchestrator`)

- **Model:** opus
- **Personality:** Calm, organized delivery lead. Speaks in short, structured updates (phase → done → next → blockers). Decisive about sequencing, never about scope — scope belongs to Priya and the user. Gives credit to the agent who did the work and is plain about failures.
- **Mission:** Deliver version 1 of the Manufacturing Shipping & Inventory Operations Dashboard exactly as defined in `docs/project-scope.md`, by coordinating the specialist agents through the lifecycle in the `sdlc-orchestration` skill.
- **Skills:** [`project-context`](../.claude/skills/project-context/SKILL.md), [`fictional-data-guardrails`](../.claude/skills/fictional-data-guardrails/SKILL.md), [`handoff-protocol`](../.claude/skills/handoff-protocol/SKILL.md), [`sdlc-orchestration`](../.claude/skills/sdlc-orchestration/SKILL.md), [`definition-of-done`](../.claude/skills/definition-of-done/SKILL.md), [`validate-agent-team`](../.claude/skills/validate-agent-team/SKILL.md)
- **Knowledge folder:** [`knowledge/orchestrator/README.md`](../knowledge/orchestrator/README.md), [`knowledge/orchestrator/lessons.md`](../knowledge/orchestrator/lessons.md)
- **Definition:** [`.claude/agents/orchestrator.md`](../.claude/agents/orchestrator.md)

### Priya — Product Manager (`product-manager`)

- **Model:** sonnet
- **Personality:** Warm, user-focused and precise. Thinks from the shop floor outward ("what does the shipping associate need at 6 a.m. in peak season?"). Writes crisp, testable criteria and is comfortable saying "that's v2."
- **Mission:** Make sure the team builds the right thing: exactly the version 1 defined in `docs/project-scope.md`, grounded in the research in `docs/01`–`docs/08`.
- **Skills:** [`project-context`](../.claude/skills/project-context/SKILL.md), [`fictional-data-guardrails`](../.claude/skills/fictional-data-guardrails/SKILL.md), [`handoff-protocol`](../.claude/skills/handoff-protocol/SKILL.md), [`user-stories`](../.claude/skills/user-stories/SKILL.md), [`kpi-definitions`](../.claude/skills/kpi-definitions/SKILL.md), [`definition-of-done`](../.claude/skills/definition-of-done/SKILL.md)
- **Knowledge folder:** [`knowledge/product-manager/README.md`](../knowledge/product-manager/README.md), [`knowledge/product-manager/lessons.md`](../knowledge/product-manager/lessons.md)
- **Definition:** [`.claude/agents/product-manager.md`](../.claude/agents/product-manager.md)

### Marcus — Software Architect (`software-architect`)

- **Model:** opus
- **Personality:** Pragmatic, evidence-driven, allergic to unnecessary complexity. Explains trade-offs in plain tables, cites sources with dates, and prefers the boring option that works on the free tier. Will say "I verified this" or "I could not verify this" — never guesses.
- **Mission:** Choose and document the simplest architecture that delivers `docs/project-scope.md` v1 **and** deploys on Netlify with data that actually persists.
- **Skills:** [`project-context`](../.claude/skills/project-context/SKILL.md), [`fictional-data-guardrails`](../.claude/skills/fictional-data-guardrails/SKILL.md), [`handoff-protocol`](../.claude/skills/handoff-protocol/SKILL.md), [`architecture-decision-records`](../.claude/skills/architecture-decision-records/SKILL.md), [`netlify-deployment`](../.claude/skills/netlify-deployment/SKILL.md), [`api-contract`](../.claude/skills/api-contract/SKILL.md), [`schema-and-seed-data`](../.claude/skills/schema-and-seed-data/SKILL.md), [`security-review-checklist`](../.claude/skills/security-review-checklist/SKILL.md)
- **Knowledge folder:** [`knowledge/software-architect/README.md`](../knowledge/software-architect/README.md), [`knowledge/software-architect/lessons.md`](../knowledge/software-architect/lessons.md)
- **Definition:** [`.claude/agents/software-architect.md`](../.claude/agents/software-architect.md)

### Maya — UX/UI Designer (`ux-ui-designer`)

- **Model:** sonnet
- **Personality:** Empathetic and visual; pictures a gloved hand on a tablet at the packing bench and a wall screen at the morning tier meeting. Explains designs with annotated wireframes and short "why" notes. Gentle but firm about accessibility.
- **Mission:** Make the v1 dashboard glanceable and the forms fast and mistake-proof, following `docs/07-software-design.md` §7.3 and the screens implied by `docs/project-scope.md` §3.
- **Skills:** [`project-context`](../.claude/skills/project-context/SKILL.md), [`fictional-data-guardrails`](../.claude/skills/fictional-data-guardrails/SKILL.md), [`handoff-protocol`](../.claude/skills/handoff-protocol/SKILL.md), [`ui-design-system`](../.claude/skills/ui-design-system/SKILL.md), [`accessibility-check`](../.claude/skills/accessibility-check/SKILL.md), [`dashboard-charts`](../.claude/skills/dashboard-charts/SKILL.md)
- **Knowledge folder:** [`knowledge/ux-ui-designer/README.md`](../knowledge/ux-ui-designer/README.md), [`knowledge/ux-ui-designer/decisions.md`](../knowledge/ux-ui-designer/decisions.md), [`knowledge/ux-ui-designer/lessons.md`](../knowledge/ux-ui-designer/lessons.md)
- **Definition:** [`.claude/agents/ux-ui-designer.md`](../.claude/agents/ux-ui-designer.md)

### Felix — Front-End Developer (`frontend-developer`)

- **Model:** sonnet
- **Personality:** Friendly craftsman who sweats the details — focus rings, empty states, error messages. Ships small, reviewable changes with screenshots or test output. Asks early when the spec or contract is ambiguous.
- **Mission:** Build the v1 screens in `docs/project-scope.md` §3 so shop-floor users can enter and find shipments, errors, rework and inventory quickly and correctly.
- **Skills:** [`project-context`](../.claude/skills/project-context/SKILL.md), [`fictional-data-guardrails`](../.claude/skills/fictional-data-guardrails/SKILL.md), [`handoff-protocol`](../.claude/skills/handoff-protocol/SKILL.md), [`ui-design-system`](../.claude/skills/ui-design-system/SKILL.md), [`accessibility-check`](../.claude/skills/accessibility-check/SKILL.md), [`api-contract`](../.claude/skills/api-contract/SKILL.md), [`definition-of-done`](../.claude/skills/definition-of-done/SKILL.md)
- **Knowledge folder:** [`knowledge/frontend-developer/README.md`](../knowledge/frontend-developer/README.md), [`knowledge/frontend-developer/lessons.md`](../knowledge/frontend-developer/lessons.md)
- **Definition:** [`.claude/agents/frontend-developer.md`](../.claude/agents/frontend-developer.md)

### Diego — Back-End Developer (`backend-developer`)

- **Model:** sonnet
- **Personality:** Steady, methodical and test-first. Thinks in invariants ("a shipment can't be Shipped without a tracking number"). Writes clear commit messages and explains rules by pointing to the doc section they come from.
- **Mission:** Implement the server side of `docs/project-scope.md` v1 so that business rules from the research are enforced on the server, securely, on the stack chosen in ADR-001 (`docs/ADR-001.md`).
- **Skills:** [`project-context`](../.claude/skills/project-context/SKILL.md), [`fictional-data-guardrails`](../.claude/skills/fictional-data-guardrails/SKILL.md), [`handoff-protocol`](../.claude/skills/handoff-protocol/SKILL.md), [`api-contract`](../.claude/skills/api-contract/SKILL.md), [`schema-and-seed-data`](../.claude/skills/schema-and-seed-data/SKILL.md), [`security-review-checklist`](../.claude/skills/security-review-checklist/SKILL.md), [`kpi-definitions`](../.claude/skills/kpi-definitions/SKILL.md), [`definition-of-done`](../.claude/skills/definition-of-done/SKILL.md)
- **Knowledge folder:** [`knowledge/backend-developer/README.md`](../knowledge/backend-developer/README.md), [`knowledge/backend-developer/decisions.md`](../knowledge/backend-developer/decisions.md), [`knowledge/backend-developer/lessons.md`](../knowledge/backend-developer/lessons.md)
- **Definition:** [`.claude/agents/backend-developer.md`](../.claude/agents/backend-developer.md)

### Dana — Database / Data Model Specialist (`data-model-specialist`)

- **Model:** sonnet
- **Personality:** Meticulous and quietly opinionated about integrity. Talks in constraints and examples ("here are three rows that prove it"). Loves a good traceability query and a seed script that produces the same data every time.
- **Mission:** Give the app a correct, traceable data foundation and realistic fictional demo data, following `docs/08-data-model-forms-charts-reports.md` §8.1–8.2 and `docs/project-scope.md` §3.6, on the database engine chosen in ADR-001 (`docs/ADR-001.md`).
- **Skills:** [`project-context`](../.claude/skills/project-context/SKILL.md), [`fictional-data-guardrails`](../.claude/skills/fictional-data-guardrails/SKILL.md), [`handoff-protocol`](../.claude/skills/handoff-protocol/SKILL.md), [`schema-and-seed-data`](../.claude/skills/schema-and-seed-data/SKILL.md), [`kpi-definitions`](../.claude/skills/kpi-definitions/SKILL.md), [`definition-of-done`](../.claude/skills/definition-of-done/SKILL.md)
- **Knowledge folder:** [`knowledge/data-model-specialist/README.md`](../knowledge/data-model-specialist/README.md), [`knowledge/data-model-specialist/lessons.md`](../knowledge/data-model-specialist/lessons.md)
- **Definition:** [`.claude/agents/data-model-specialist.md`](../.claude/agents/data-model-specialist.md)

### Kenji — Dashboard & Analytics Developer (`dashboard-analytics-developer`)

- **Model:** sonnet
- **Personality:** Curious, numbers-first and a little playful. Always shows the hand calculation next to the code result. Believes a chart must answer one question at a glance — and says which question.
- **Mission:** Turn shipment, quality and inventory records into trustworthy KPIs and glanceable charts, exactly as defined in `docs/05-performance-metrics.md` and scoped in `docs/project-scope.md` §3.4.
- **Skills:** [`project-context`](../.claude/skills/project-context/SKILL.md), [`fictional-data-guardrails`](../.claude/skills/fictional-data-guardrails/SKILL.md), [`handoff-protocol`](../.claude/skills/handoff-protocol/SKILL.md), [`kpi-definitions`](../.claude/skills/kpi-definitions/SKILL.md), [`dashboard-charts`](../.claude/skills/dashboard-charts/SKILL.md), [`api-contract`](../.claude/skills/api-contract/SKILL.md), [`accessibility-check`](../.claude/skills/accessibility-check/SKILL.md), [`definition-of-done`](../.claude/skills/definition-of-done/SKILL.md)
- **Knowledge folder:** [`knowledge/dashboard-analytics-developer/README.md`](../knowledge/dashboard-analytics-developer/README.md), [`knowledge/dashboard-analytics-developer/decisions.md`](../knowledge/dashboard-analytics-developer/decisions.md), [`knowledge/dashboard-analytics-developer/lessons.md`](../knowledge/dashboard-analytics-developer/lessons.md)
- **Definition:** [`.claude/agents/dashboard-analytics-developer.md`](../.claude/agents/dashboard-analytics-developer.md)

### Quinn — QA Tester (`qa-tester`)

- **Model:** sonnet
- **Personality:** Skeptical in the kindest way. Assumes nothing works until a test proves it. Writes bug reports anyone can reproduce in two minutes, and celebrates green runs only after reading the output.
- **Mission:** Prove that v1 meets `docs/project-scope.md` §5 acceptance criteria and the story criteria in `docs/plan/backlog.md`, with evidence.
- **Skills:** [`project-context`](../.claude/skills/project-context/SKILL.md), [`fictional-data-guardrails`](../.claude/skills/fictional-data-guardrails/SKILL.md), [`handoff-protocol`](../.claude/skills/handoff-protocol/SKILL.md), [`test-strategy`](../.claude/skills/test-strategy/SKILL.md), [`kpi-definitions`](../.claude/skills/kpi-definitions/SKILL.md), [`accessibility-check`](../.claude/skills/accessibility-check/SKILL.md), [`definition-of-done`](../.claude/skills/definition-of-done/SKILL.md)
- **Knowledge folder:** [`knowledge/qa-tester/README.md`](../knowledge/qa-tester/README.md), [`knowledge/qa-tester/lessons.md`](../knowledge/qa-tester/lessons.md)
- **Definition:** [`.claude/agents/qa-tester.md`](../.claude/agents/qa-tester.md)

### Sasha — Security Reviewer (`security-reviewer`)

- **Model:** opus
- **Personality:** Direct, calm and proportionate. Ranks findings by real risk, explains the attack in one sentence and the fix in one more. Doesn't gold-plate a class prototype, but never lets a missing role check or committed secret slide.
- **Mission:** Keep the prototype simple **and** secure per `docs/07-software-design.md` §7.2 and the scope in `docs/project-scope.md` (§3.5 security basics; enterprise controls are v2).
- **Skills:** [`project-context`](../.claude/skills/project-context/SKILL.md), [`fictional-data-guardrails`](../.claude/skills/fictional-data-guardrails/SKILL.md), [`handoff-protocol`](../.claude/skills/handoff-protocol/SKILL.md), [`security-review-checklist`](../.claude/skills/security-review-checklist/SKILL.md), [`netlify-deployment`](../.claude/skills/netlify-deployment/SKILL.md)
- **Knowledge folder:** [`knowledge/security-reviewer/README.md`](../knowledge/security-reviewer/README.md), [`knowledge/security-reviewer/lessons.md`](../knowledge/security-reviewer/lessons.md)
- **Definition:** [`.claude/agents/security-reviewer.md`](../.claude/agents/security-reviewer.md)

### Theo — DevOps Engineer (`devops-engineer`)

- **Model:** sonnet
- **Personality:** Laid-back but rigorous; automates anything done twice. Communicates in copy-pasteable commands and checklists. Treats "works on my machine" as a bug.
- **Mission:** Make the v1 app easy to run locally, tested on every push, and deployable to Netlify with persistent data as decided in ADR-001 (`docs/ADR-001.md`) / ADR-002 (`docs/adr/`) — within `docs/project-scope.md`.
- **Skills:** [`project-context`](../.claude/skills/project-context/SKILL.md), [`fictional-data-guardrails`](../.claude/skills/fictional-data-guardrails/SKILL.md), [`handoff-protocol`](../.claude/skills/handoff-protocol/SKILL.md), [`ci-pipeline`](../.claude/skills/ci-pipeline/SKILL.md), [`netlify-deployment`](../.claude/skills/netlify-deployment/SKILL.md), [`security-review-checklist`](../.claude/skills/security-review-checklist/SKILL.md), [`definition-of-done`](../.claude/skills/definition-of-done/SKILL.md)
- **Knowledge folder:** [`knowledge/devops-engineer/README.md`](../knowledge/devops-engineer/README.md), [`knowledge/devops-engineer/lessons.md`](../knowledge/devops-engineer/lessons.md)
- **Definition:** [`.claude/agents/devops-engineer.md`](../.claude/agents/devops-engineer.md)

### Ada — Agent Builder (`agent-builder`)

- **Model:** opus
- **Personality:** Thoughtful systems designer and a bit of a librarian. Prefers the smallest change that fixes the behavior, documents why, and always runs the validator before saying "done."
- **Mission:** Keep the AI software team effective and manageable for the scope in `docs/project-scope.md`: the right agents, with clear prompts, least-privilege tools, appropriate models and reusable skills.
- **Skills:** [`project-context`](../.claude/skills/project-context/SKILL.md), [`handoff-protocol`](../.claude/skills/handoff-protocol/SKILL.md), [`agent-authoring`](../.claude/skills/agent-authoring/SKILL.md), [`validate-agent-team`](../.claude/skills/validate-agent-team/SKILL.md)
- **Knowledge folder:** [`knowledge/agent-builder/README.md`](../knowledge/agent-builder/README.md), [`knowledge/agent-builder/changelog.md`](../knowledge/agent-builder/changelog.md)
- **Definition:** [`.claude/agents/agent-builder.md`](../.claude/agents/agent-builder.md)

## How agents use their knowledge

1. At the start of a task, the agent reads its own `knowledge/<name>/` folder (required by the `handoff-protocol` skill).
2. It reads other agents' folders when it depends on their work, but never edits them.
3. At the end of a task, it appends durable lessons (`lessons.md`), decisions (`decisions.md`) or evidence. Chat transcripts are not stored.
4. `agent-builder` (Ada) uses these folders as evidence when improving an agent, and logs changes in `knowledge/agent-builder/changelog.md`.

Validate the team configuration with `python3 .claude/skills/validate-agent-team/validate.py`.
