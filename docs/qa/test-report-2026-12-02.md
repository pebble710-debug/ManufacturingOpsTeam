# QA test report - 2026-12-02 (T-036, classroom-readiness)

**Owner:** Quinn (qa-tester) · **Build:** main @ 310a26a plus working tree · **Environment:** local, `astro dev --ignore-lock --port 4321` (Netlify DB emulator), Chromium, fictional seed data only. Deployed Netlify site was not tested.

## Commands and totals

| Command | Result |
|---------|--------|
| `npm run test:e2e` (global setup runs `npm run db:migrate` and `npm run db:reset-seed`) | **71 passed, 0 unexpected failures, 0 skipped** (4.2 min). One of the 71 is an expected failure (`test.fail`) that documents BUG-001; it will report "unexpected pass" once BUG-001 is fixed. |
| `npm test` (run once, at the end) | 19 files, **233 passed**, 0 failed |
| `npm run check` | 0 errors, 0 warnings, 9 hints |
| `npm run lint` | ok |
| `npm run build` | ok |

## Results per workflow

| Workflow | Spec | Tests | Result |
|----------|------|-------|--------|
| Health | `00-health.spec.ts` | 1 | Pass |
| 1 Login and logout, Viewer read-only, Admin not operational | `01-auth.spec.ts` | 11 | Pass (7 roles sign in and out; wrong password; 401; Viewer 8 forced POSTs = 403; Admin 7 forced POSTs = 403) |
| 2 Shipment flow | `02-shipment-flow.spec.ts` | 13 | Pass, plus 1 expected failure (BUG-001). Covers create with 2 lines, ready, pack (shipper1), verifier = packer refused (UI and forced POST 403), shipper2 fail with note, ship and reopen gates 409, error (severity, category), rework start and complete, Shipping reopen 403, Quality reopen, re-pack, re-verify, late reason required, Shipped locked (API PATCH 409), Supervisor correction audited, Shipping correct 403 |
| 3 Inventory | `03-inventory.spec.ts` | 7 | Pass (invalid receipt refused; receipt in on-hand; transfer; lot trace; blind count; approval; accuracy tile changes; counter-approver refused 403; Receiving 403) |
| 4 Dashboard | `04-dashboard.spec.ts` | 2 | Pass (reporting-date label, 6 tiles with values, 3 canvases drawn, 3 data tables, invalid period message); KPI change after shipping is in workflow 2 |
| 5 Reports | `05-reports.spec.ts` | 7 | Pass (R1, R3, R4, R7 render, CSV text/csv + attachment, download; formula guard; R7 without lot; unknown report 404) |
| 6 Resources, links, mobile, a11y | `06-navigation-a11y.spec.ts` | 23 | Pass (Resources 20+ links incl. GitHub; menu links 200 for 7 roles; 390 px no horizontal scroll on 9 pages; structural a11y on 6 pages) |
| 7 Security spot checks | `07-security.spec.ts` | 7 | Pass (SEC-01 encoded admin paths not 200 for Viewer; unauthenticated redirect/401; no CSRF = 403; cross-origin = 403; JSON to form route = 415; GET /logout = 405; nosniff, CSP, HttpOnly cookie) |

Acceptance matrix: `docs/qa/acceptance-matrix.md` (criteria 1-7, 11, 13 pass; 8 pass locally; 9 and 12 partial; 10 not verifiable locally).

## Bugs

| ID | Severity | Title | Owner |
|----|----------|-------|-------|
| BUG-001 | Medium | `POST /shipments/{no}/edit` on a Shipped (or Cancelled) shipment returns **200** with the "can't be edited" page instead of **409**. No data changes (verified), and `PATCH /api/v1/shipments/{no}` correctly returns 409. Scope AC 12(b) says direct requests get 409. | Felix (route `src/pages/shipments/[no]/edit.astro`: when `locked` and method is POST, set `Astro.response.status = 409`) |

Repro: sign in as demo.shipper1, open any Shipped shipment (for example SH-1279), take the `_csrf` value from the page, `POST /shipments/SH-1279/edit` with form body `_csrf=...&customer_po=X` and an `Origin` header equal to the site. Expected 409, actual 200. Automated: `02-shipment-flow.spec.ts` "AC12b (BUG-001)".

## Not tested or limited (honest gaps)

1. **axe-core:** `@axe-core/playwright` is not installed and no dependency was added, so there are no automated axe scans. I ran structural a11y checks instead (title, one `main h1`, landmarks, skip link first on Tab, labelled controls, table headers) on dashboard, shipments list, new shipment, shipment detail, on-hand, R1. Criterion 9 "no critical or serious automated findings" is therefore unverified. Tablet widths and a full manual keyboard pass were not done.
2. **Hosted checks** (criterion 10, deployed Admin reset): need the user's Netlify account.
3. The e2e suite reseeds the database at start, so run it only against the local emulator (it refuses non-local hosts via `reset-seed`).
4. Quality/Supervisor "contain" success path was not clicked through (403 for Shipping is covered); admin settings and lookup pages are reached by the menu-link test only.

## Observations (not bugs)

- Two `astro dev` servers were running during this task (my port 4321, plus one on 4330 that I did not start). They share one emulator database. At one point `POST /login` returned 503 on my server after repeated reseeds; restarting my server cleared it and it did not recur in the final runs. I could not tell whether the second server was the cause; if the 503 shows up again, restart the dev server after a reseed.
- In dev mode the Astro dev toolbar adds extra `h1` elements to some pages; the a11y spec counts `main h1` to avoid this. It does not exist in the production build.
- Creating a cycle count for a location with no stock leaves the form in place (no new count); not examined further.
- Test data tips: the new-shipment form needs a registered lot for the part (seeded part 1 / lot L2639-001, part 2 / lot L2640-001), an order date on or before the promise date, and the Lot checklist item cannot pass if a line has no lot.

## Recommendation: **GO for a classroom demo**, with conditions

Rationale: all main workflows (login per role, shipment flow with gates, inventory and counts, dashboard, reports and CSV, Resources, navigation, security spot checks) pass end to end, and `npm test`, check, lint and build are green. Open items are not demo-blocking: BUG-001 is Medium (no data can change; the refusal page is shown), and the missing axe scan is a coverage gap rather than a known defect. Fix BUG-001 and install axe-core before calling the build "release-ready" against criteria 9 and 12; criterion 10 still needs the hosted check by the user.

## Files

- `tests/e2e/00-health.spec.ts` ... `07-security.spec.ts`, `tests/e2e/helpers.ts`, `tests/e2e/global-setup.ts`
- `playwright.config.ts` (added `globalSetup` and a 60 s test timeout)
- `docs/qa/acceptance-matrix.md`, this report

## Addendum (orchestrator, 2026-12-02, after fixes)
- BUG-001 fixed (`src/pages/shipments/[no]/edit.astro` returns 409 for a locked shipment); `test.fail` removed.
- SEC-09, SEC-10 (npm audit fix + `tar` override 8.0.5) and SEC-11 fixed.
- Re-run after the fixes: `npm test` 19 files / 233 passed; `npm run test:e2e` 71 passed; `astro check` 0 errors;
  lint ok; `npm run build` complete; `npm audit --audit-level=high` exit 0 (9 moderate, accepted H-6).
- AC 12 now passes in full. Still open: axe-core automated scan (not installed), hosted checks (AC 10).
