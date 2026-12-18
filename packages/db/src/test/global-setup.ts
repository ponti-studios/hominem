import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export default function setup() {
  if (process.env.GITHUB_ACTIONS) return;
  execFileSync('just', ['db', 'migrate', 'test'], {
    cwd: fileURLToPath(new URL('../../../../', import.meta.url)),
    stdio: ['ignore', 'ignore', 'inherit'],
  });
}
