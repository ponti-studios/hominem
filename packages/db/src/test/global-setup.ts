import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** Creates and migrates this checkout's test database before a suite runs. */
export default function setup() {
  // CI migrates its own database in a workflow step.
  if (process.env.GITHUB_ACTIONS) return;
  execFileSync('just', ['db', 'migrate', 'test'], {
    cwd: fileURLToPath(new URL('../../../../', import.meta.url)),
    stdio: ['ignore', 'ignore', 'inherit'],
  });
}
