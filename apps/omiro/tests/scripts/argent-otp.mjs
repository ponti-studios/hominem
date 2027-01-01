import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const mailbox =
  process.env.HOMINEM_SCRIPTED_MAILBOX || join(homedir(), '.hominem/scripted-mailbox.jsonl');
const lines = (await readFile(mailbox, 'utf8')).trim().split('\n');
const messages = lines.flatMap((line) => {
  try {
    return [JSON.parse(line)];
  } catch {
    return [];
  }
});
const message = messages
  .filter((entry) => entry.to === 'test@hominem.localhost' && /^\d{6}$/.test(entry.otp ?? ''))
  .at(-1);
if (
  !message ||
  !Number.isFinite(Date.parse(message.capturedAt)) ||
  Date.now() - Date.parse(message.capturedAt) > 120000
) {
  throw new Error('No recent OTP for the test account');
}
if (!process.env.ARGENT_DEVICE_ID) {
  throw new Error('A simulator device is required');
}
const result = spawnSync(
  fileURLToPath(new URL('../../node_modules/.bin/argent', import.meta.url)),
  [
    'run',
    'keyboard',
    '--udid',
    process.env.ARGENT_DEVICE_ID,
    '--text',
    '{{secret:OTP}}',
    '--delayMs',
    '150',
    '--json',
  ],
  { env: { ...process.env, ARGENT_SECRET_OTP: message.otp }, encoding: 'utf8', timeout: 30000 },
);
if (result.status !== 0) {
  throw new Error('Argent could not enter the OTP');
}
const report = JSON.parse(result.stdout);
if (report.keys !== 6 || report.verified === false) {
  throw new Error('OTP entry was incomplete');
}
