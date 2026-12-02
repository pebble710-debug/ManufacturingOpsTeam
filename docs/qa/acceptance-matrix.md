# Acceptance matrix - Version 1 (scope section 5, 13 criteria)

**Task:** T-036 · **Owner:** Quinn (qa-tester) · **Date:** 2026-12-02 · **Build:** main @ 310a26a plus working tree
**Replaces** the 2026-11-26 planning draft (11 criteria). Criteria 12 and 13 are new in the scope.
All data is fictional (Cobalt Ridge Components, Inc.).

## How results were produced (2026-12-02)

| Suite | Command | Result |
|-------|---------|--------|
| Playwright e2e (Chromium, `astro dev` on port 4321, migrate + reseed in global setup) | `npm run test:e2e` | 71 passed (includes 1 expected failure for BUG-001), 0 unexpected failures |
| Vitest (unit + integration + security) | `npm test` | 19 files, 233 tests passed |
| Type check | `npm run check` | 0 errors, 0 warnings, 9 hints |
| Lint | `npm run lint` | ok |
| Build | `npm run build` | ok |

Test IDs: `E2E:<file>` = Playwright spec in `tests/e2e/`; `VT:<path>` = Vitest file.

## Status per criterion

| # | Criterion (short) | Status | Evidence |
|---|-------------------|--------|----------|
| 1 | Shipment flow create, pack (A), verify (B), error, rework, re-pack, re-verify, ship; KPIs change; no Delivered status | **Pass** | `E2E:02-shipment-flow` (13 tests: full flow, dashboard on-time and OTIF tiles change, shipped list shows both new shipments); `VT:tests/integration/api/shipment-workflow.test.ts` |
| 2 | Ship gate: failed verification cannot reach Shipped without error + rework + passing re-verify (409) | **Pass** | `E2E:02` "gates" (forced ship in Rework = 409; forced reopen before error and rework = 409); `VT:tests/integration/api/shipment-workflow.test.ts` |
| 3 | Verifier is not the packer (UI and direct request) | **Pass** | `E2E:02` "AC3" (UI message plus forced POST = 403, status stays Packing); shipper2 (other Shipping user) verifies in the same flow; Quality and Supervisor verification covered by `VT:tests/unit/services/rules.test.ts` and the API tests |
| 4 | Receipt creates inventory; shipment consumes it; on-hand per lot; lot trace receipt to customer shipment | **Pass** | `E2E:03-inventory` (receipt, on-hand row, transfer, lot trace for seeded lot L2640-001 shows RC-nnnn and SH-nnnn); shipments in `E2E:02` ship from stocked lots |
| 5 | Blind cycle count with variance gives Supervisor-approved adjustment; accuracy updates; approver refused if counted or submitted | **Pass** | `E2E:03-inventory` (no System column for counter; submit; approve with reason; accuracy tile text changes; Supervisor who counted: UI message and forced POST = 403; Receiving approve/create = 403) |
| 6 | KPI-1 to KPI-7 unit tests against hand-calculated fixtures | **Pass** | `VT:tests/unit/kpi/` (fixture A, B, C, pure, seed comparison) and `VT:tests/integration/db/kpi-oracle.ts`; all green in the 233 |
| 7 | Secure role-based access: 403 for non-permitted roles, 401 or redirect when unauthenticated | **Pass** (spot-checked e2e; bulk matrix in Vitest) | `E2E:01-auth` (Viewer and Admin forced POST = 403 on 8 and 7 write routes; unauthenticated API = 401); `E2E:02` (Shipping reopen, contain, correct = 403; Quality reopen allowed); `E2E:07-security` (SEC-01 encoded paths, CSRF, cross-origin, 415, GET /logout = 405, headers, cookie flags); `VT:tests/security/`, `VT:tests/unit/services/permissions.test.ts`, `VT:tests/integration/api/auth-security.test.ts`. Contain by Quality or Supervisor (allowed path) not clicked through in e2e. |
| 8 | `npm run db:reset-seed` deterministic with 7 demo users; Admin-only reset on the deployed site | **Pass locally; deployed part not verifiable here** | `npm run db:reset-seed` run before every e2e run (same checksum `2f9e0567...` every time, 7 users); all 7 users log in (`E2E:01-auth`); `VT:tests/integration/api/demo-reset.test.ts`, `VT:tests/integration/db/seed.test.ts`. Hosted reset (DEP-04) needs the user's Netlify account. |
| 9 | Responsive and accessible: no horizontal scroll, status as text, no critical or serious automated a11y findings | **Partial** | No horizontal scroll at 390 px on dashboard, shipments list, detail, new shipment, on-hand, errors, R1, Resources and login (`E2E:06`). Structural a11y checks pass (title, one h1 in main, landmarks, skip link first on Tab, every control labelled, tables have headers). KPI tiles state Meets/Misses target as text. **axe-core is not installed, so the "no critical or serious automated findings" clause is NOT verified.** Tablet widths and a full manual keyboard pass not done. |
| 10 | Runs on Netlify; data persists across redeploys and cold starts; preview isolated from production | **Not verifiable locally** | Needs the user's Netlify account (DEP-01 to DEP-07). Local build passes. |
| 11 | Dashboard (six KPI cards, three charts) and reports R1, R3, R4, R7 with CSV; fixed reporting date label; non-empty default view; DEMO banner | **Pass** | `E2E:04-dashboard` (label "Reporting as of 25 Nov 2026" plus fixed-date note, 6 tiles all with values and target text, 3 canvases drawn, 3 data tables, DEMO banner); `E2E:05-reports` (R1, R3, R4, R7 render rows; CSV is text/csv with attachment header; browser download works; formula guard `'=2+2-E2E`) |
| 12 | (a) late reason required when ship date > promise date; (b) Shipped/Cancelled cannot be edited directly (409), Supervisor correction audited; (c) reopen and contain 403 except Supervisor and Quality; (d) severity Low/Medium/High/Critical | **Partial: 12b fails for the HTML form route (BUG-001)** | (a) `E2E:02` "AC12a" pass; (b) edit page refuses, API PATCH = 409, data unchanged, Supervisor correction needs reason (short reason refused), works, shows in audit log for Admin (SHIPMENT_CORRECT with new PO), Shipping correct = 403: pass; **but a forced form POST to `/shipments/{no}/edit` on a Shipped shipment returns 200, not 409** (`E2E:02` expected-failure test, BUG-001); (c) reopen 403 for Shipping, allowed for Quality; contain 403 for Shipping: pass; (d) Medium logged through the form; the full list of four values is covered by validation unit tests only |
| 13 | Resources page linked from header or footer, lists official docs, GitHub repo and project documents | **Pass** | `E2E:06` "Resources" (20+ external links; Astro, Netlify, PostgreSQL, Chart.js, Zod, Vitest, Playwright, OWASP, WCAG, GitHub repo URL and `docs/project-scope.md` link present; footer link on every page; external links have `rel=noopener`); every menu link returns 200 for all 7 roles |

## Other checks (not tied to one criterion)

| Check | Result |
|-------|--------|
| Every menu and footer link returns 200 for Admin, Supervisor, Shipping x2, Receiving, Quality, Viewer | Pass (7 tests) |
| Viewer sees no write control: every action button is `aria-disabled`, no New shipment link | Pass |
| Admin cannot do operational actions (POST to ship, receive, move, count, error = 403) | Pass |
| Wrong password refused, protected page redirects to login after sign out | Pass |

## Gaps that remain open

1. Criterion 9: automated axe scan, tablet widths, manual keyboard pass of the whole demo flow (add `@axe-core/playwright` as a devDependency, then add scans on login, dashboard, shipments list and new shipment).
2. Criterion 10: all hosted checks (user's Netlify account).
3. Criterion 8: Admin demo reset on the deployed site.
4. BUG-001 (criterion 12b).
