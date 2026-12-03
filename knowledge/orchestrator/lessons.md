# Lessons — Orchestrator (Olivia)

Durable coordination lessons from the Version 1 build (2026-11-25 → 2026-12-02). Sources: commit
history, `docs/plan/build-plan.md`, `docs/plan/status.md`, and agent hand-offs. Format: lesson →
what happened → what to do.

## Planning and scope
- **Bind user decisions in one table before delegating.** The ten user decisions (UD-1…UD-10) went
  into `docs/plan/build-plan.md` first, and every brief pointed there. Do this whenever the user
  settles open questions, so each agent reads the same rule.
- **Cut scope by labelling, not deleting.** Priya relabelled stories V1-CORE / DEFERRED instead of
  removing them. This kept traceability while shrinking 76 Must stories to 42 core cards.

## Parallel work
- **Assign file ownership before running agents in parallel.** The directory-ownership table in
  `build-plan.md` let Dana, Diego and Kenji (and later two Felix instances) work at the same time
  without overwriting each other. Split one large UI task by folder (shipments/quality vs
  inventory/reports/admin), never by layer.
- **Give parallel agents the shared interfaces up front.** Dana was told to create `src/lib/db.ts`
  (`getSql`, `setSqlForTests`) and `tests/helpers/testdb.ts` first, because Diego and Kenji imported them.
- **Relay findings between running agents with SendMessage.** Examples: Kenji's KPI-spec changes to
  Marcus, Priya's error codes to Marcus, Sasha's contract fixes to Marcus. Don't wait for a second round.
- **Keep to 2–3 concurrent agents.** Larger waves hit the five-hour usage limit mid-task several times.

## Usage limits and recovery
- **Resume interrupted agents instead of restarting them.** After a usage-limit stop, the work on
  disk was kept. Inspect `git status` and partial files, run the checks to see the real state, then
  SendMessage the same agent with "resume, here is what is on disk".
- **Checkpoint commits are fine, but label them.** The stop hook asks for commits while agents are
  still working. Commit those as `WIP: …` and follow with a final commit that states the test results.

## Integration and verification
- **Re-run the owner's checks yourself before accepting a hand-off.** Examples: the 17 PoC tests,
  the 82/92 schema-harness tests, `astro check`, lint, build. Report only what you re-ran.
- **Commit only the owner's paths** (`git add <their dirs>`) while other agents are mid-edit.
- **Deny-by-default routing means every new page needs a route-table entry** in
  `src/lib/auth/routes.ts`. Otherwise signed-in users get a 404 (a side effect of the SEC-01 fix).
  Tell UI agents this whenever they add pages.
- **Small integration fixes can be done directly.** Examples: wiring the demo reset to the seed
  library, the dev-only CSP for inline styles, BUG-001's 409, the SEC-09/SEC-11 hardening. Delegate
  anything larger.

## Environment gotchas (local)
- **Agents created mid-session are not registered** until the session reloads. Run them as
  general-purpose agents that read their own `.claude/agents/<name>.md` and skills.
- **Run only one `astro dev` server at a time.** Two servers break the local database emulator.
  Kill only your own PID, never `pkill -f "astro dev"`.
- **A stale `.netlify/db/postmaster.pid` stops the emulator from starting.** You see `state.json` = `{}`
  and a webServer timeout. Move the local DB folder aside, or delete the stale pid, then restart.
- **The strict CSP blocks Vite's inline styles under `astro dev`.** Unstyled pages in dev are not a
  production bug. The dev server now allows inline styles; built and deployed responses keep
  `style-src 'self'`.

## Production and cost
- **Use `[skip netlify]` on commits that don't change the deployed app** (docs, scripts) to save
  Free-plan credits.
- **Never run a destructive remote command without the user's approval.** Give the user a read-only
  `--check` first. The seed script now has `--check` (read-only transaction), `--init` (insert-only)
  and `--allow-overwrite`.
- **Hosted Netlify can differ from the local emulator.** The hosted `netlify.migrations` table has no
  `name` column. Never assume a platform-owned table's layout; read rows generically.
