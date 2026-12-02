# QA lessons (Quinn)

## 2026-11-26 — T-017 schema harness (spikes/schema-check)
- **Extract SQL from the design doc at run time** (heading + first ```sql block) instead of copying it. Parallel edits by the architect (T-016: generated `completed_business_date`, removed `approved_by <> submitted_by` CHECK) were caught on the very next run. A doc/heading change must fail loudly, not silently test a stale copy.
- Also extract the doc's oracle queries (schema.md §5, §8) and run them unmodified against fixtures; match them by a distinctive token and require exactly one match.
- PGlite specifics: `numeric` and some aggregates return strings (wrap with `Number()`); `bigint` counts come back as numbers; deferred constraint triggers fail at COMMIT, so negative tests must use autocommit statements or `db.transaction`; a rejected statement rolls back. One in-memory DB per fixture file (KPI views read all rows, so fixtures A/B/C must not share a database).
- Trigger order matters for error text: BEFORE triggers (history chain, R-4 guard) fire before CHECK and FK. Build test data so that only the rule under test can reject the row; assert SQLSTATE plus message.
- When a doc change legitimately alters a rule, update the test **and say so in the report** (old assertion, new assertion, who changed the rule). Never silently flip an assertion.
- Generated columns reject explicit values (`cannot insert a non-DEFAULT value into column`); test helpers must not supply them.
- npm quirk: a fresh `npm install` in a new spike dir crashed with `edgesOut`; `.npmrc legacy-peer-deps=true` + explicit `vite` fixed it. Check `npm ci` early in CI.
- Rules that live only in the API (role permissions, R-1 identity, G1/G2 rework gate, status = last history row) cannot be proven by DB tests; list them in the matrix as mandatory integration tests so nobody assumes DB coverage.
- Tool note: the shell safety check refuses `rm -f` on /tmp paths; use Write/Edit for file changes instead of deleting.

## 2026-12-02 - T-036 Playwright e2e against astro dev
- Global setup (`tests/e2e/global-setup.ts`) runs after the webServer is up: `db:migrate` then `db:reset-seed` (about 8 s). Spec files are numbered because the flow depends on order (alphabetical file order).
- Forms re-render after a failed submit WITHOUT the radio answers; re-check them before resubmitting. Click-then-`goto` races the form navigation: wait for load or a URL first.
- New shipment form: 3 rows by default, blank rows ignored; lot must be registered for the part (seed: part 1 / L2639-001, part 2 / L2640-001); order date must not be after promise date (set order date explicitly for late-promise tests); packer and verifier need a lot on every line to pass the Lot item.
- Forced POST helper: take `_csrf` from the page, send `Origin` = site origin, `maxRedirects: 0`. Content-type check runs before CSRF (JSON to a form route is 415 even without a token).
- R1 report lists only shipments with a ship date in the period, so a CSV formula-guard test must ship a shipment.
- Dev toolbar adds `h1`s: scope heading counts to `main h1`. Two dev servers sharing the emulator can produce 503 on login; restart the server.
- `npm run test:e2e` takes about 4 minutes; run it in the background.
- axe-core is not a dependency; ask before adding `@axe-core/playwright`.
