// Playwright global setup (Quinn, T-036): migrate and reseed the local emulator database before every e2e run.
// The webServer (astro dev) is already up here, so .netlify/state.json exists.
import { execSync } from 'node:child_process';

export default async function globalSetup() {
  execSync('npm run db:migrate', { stdio: 'inherit' });
  execSync('npm run db:reset-seed', { stdio: 'inherit' });
}
