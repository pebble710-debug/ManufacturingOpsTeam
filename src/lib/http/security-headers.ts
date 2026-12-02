import { isDevServer } from '../env';
// Security headers (ADR-003 D-12). One CSP value, shared with netlify.toml (Sasha C-6; a unit test compares them).
export const CSP_BASE =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
export const CSP_DEPLOYED = `${CSP_BASE}; upgrade-insecure-requests`;
/** Local `astro dev` only: Vite injects component styles as inline <style> tags in dev, so style-src needs
 *  'unsafe-inline' there. Built and deployed output uses external /_astro/*.css (inlineStylesheets:'never'). */
export const CSP_DEV = CSP_BASE.replace("style-src 'self'", "style-src 'self' 'unsafe-inline'");

export function applySecurityHeaders(res: Response, opts: { deployed: boolean; requestId: string; noStore?: boolean }): Response {
  const h = res.headers;
  const set = (k: string, v: string) => h.set(k, v);
  set('Content-Security-Policy', opts.deployed ? CSP_DEPLOYED : isDevServer() ? CSP_DEV : CSP_BASE);
  set('X-Content-Type-Options', 'nosniff');
  set('Referrer-Policy', 'strict-origin-when-cross-origin');
  set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  set('Cross-Origin-Opener-Policy', 'same-origin');
  set('X-Frame-Options', 'DENY');
  set('X-Robots-Tag', 'noindex, nofollow');
  if (opts.deployed) set('Strict-Transport-Security', 'max-age=31536000');
  if (opts.noStore !== false) set('Cache-Control', 'no-store');
  set('X-Request-Id', opts.requestId);
  return res;
}
