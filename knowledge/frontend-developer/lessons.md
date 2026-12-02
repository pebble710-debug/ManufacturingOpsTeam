# Lessons (Felix)

- 2026-11-26 T-026: Render .astro pages in a scratch test via `experimental_AstroContainer` + a throwaway vitest config using `getViteConfig` from astro/config (config file must live in the repo root to resolve `astro/config`; delete afterwards). Screenshot by `page.setContent` + `addStyleTag` of tokens.css+app.css (strip the @import).
- `import.meta.glob` lets a page reference a not-yet-written module (auth service) without breaking check/build; replace with a direct import when it exists.
- Type aria-* props with `as const` literals in spread objects or astro check fails.
- Screenshot taken right after load can catch CSS transitions mid-way (grey Sign out button); wait ~600 ms.
- 2026-12-02 T-033A: Form pages are .astro files that handle POST themselves via `submit()` in src/components/shipments/forms.ts (wraps handleForm; returns Response or FormState). Blank repeated rows vanish in decodeForm, so re-render rows from `values.lines` (compacted) to keep error indexes aligned. Playwright treats aria-disabled buttons as not enabled. In dev the app CSS did not apply in my screenshots (unstyled page, giant icons); not investigated.
