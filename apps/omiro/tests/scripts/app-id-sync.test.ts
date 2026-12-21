import crypto from 'node:crypto';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { planCapabilities, signToken } = require('../../scripts/lib/app-id-sync.js');

describe('planCapabilities', () => {
  it('reports what is missing and what no module declares', () => {
    expect(planCapabilities(['HEALTHKIT', 'SIRI'], ['SIRI', 'PUSH_NOTIFICATIONS'])).toEqual({
      missing: ['HEALTHKIT'],
      extra: ['PUSH_NOTIFICATIONS'],
    });
  });

  it('has nothing to do once the App ID matches, so a second run changes nothing', () => {
    expect(planCapabilities(['SIRI'], ['SIRI'])).toEqual({ missing: [], extra: [] });
  });
});

describe('signToken', () => {
  it('signs an ES256 token Apple can verify', () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const token = signToken({
      keyId: 'KEY123',
      issuerId: 'issuer-1',
      privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }),
      now: 1_000_000,
    });
    const [header, payload, signature] = token.split('.');

    expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toEqual({
      alg: 'ES256',
      kid: 'KEY123',
      typ: 'JWT',
    });
    expect(JSON.parse(Buffer.from(payload, 'base64url').toString())).toEqual({
      iss: 'issuer-1',
      iat: 1000,
      exp: 1600,
      aud: 'appstoreconnect-v1',
    });
    expect(
      crypto.verify(
        'SHA256',
        Buffer.from(`${header}.${payload}`),
        { key: publicKey, dsaEncoding: 'ieee-p1363' },
        Buffer.from(signature, 'base64url'),
      ),
    ).toBe(true);
  });
});
