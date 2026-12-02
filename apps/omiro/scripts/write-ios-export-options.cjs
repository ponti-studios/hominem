const { execFileSync } = require('node:child_process');
const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { distributionCertificateSha1 } = require('../config/ios-signing.json');

if (process.env.APP_ENV === 'production') {
  if (!/^[A-F0-9]{40}$/.test(distributionCertificateSha1)) {
    throw new Error('The iOS distribution certificate fingerprint must be a SHA-1 identity.');
  }
  const options = {
    method: 'app-store',
    signingStyle: 'manual',
    teamID: '3QHJ2KN8AL',
    signingCertificate: distributionCertificateSha1,
  };
  const ios = join(__dirname, '..', 'ios');
  mkdirSync(ios, { recursive: true });
  const plist = execFileSync('plutil', ['-convert', 'xml1', '-o', '-', '-'], {
    input: JSON.stringify(options),
  });
  writeFileSync(join(ios, 'eas-export-options.plist'), plist);
}
