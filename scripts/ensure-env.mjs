// Creates local env files on first run so `npm run dev` works with no setup.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

mkdirSync('dist', { recursive: true });
if (!existsSync('.env.local')) copyFileSync('.env.example', '.env.local');
if (!existsSync('.dev.vars')) {
  const text = readFileSync('.dev.vars.example', 'utf8').replace(
    'replace-with-a-long-random-string',
    randomBytes(32).toString('hex'),
  );
  writeFileSync('.dev.vars', text);
  console.log('Created .dev.vars. Set ADMIN_EMAILS to your own address to unlock /admin.');
}
