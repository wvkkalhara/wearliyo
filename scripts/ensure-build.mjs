// Wrangler runs this before every deploy. Cloudflare's own builder starts from a fresh copy,
// so the site is built here if nothing has built it yet.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

if (!existsSync('dist/index.html')) {
  console.log('No built site found. Building it now.');
  process.exit(spawnSync('npm run build', { shell: true, stdio: 'inherit' }).status ?? 1);
}
