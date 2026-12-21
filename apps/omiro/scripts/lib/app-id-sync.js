// Compare the App ID capabilities the local modules declare with what Apple has, and turn the gap
// into the calls that close it. Pure functions plus a tiny App Store Connect client, so the plan
// is testable without talking to Apple.
const crypto = require('node:crypto');

const API = 'https://api.appstoreconnect.apple.com/v1';

/** What's declared but not on the App ID yet, and what's on the App ID that no module declares. */
function planCapabilities(declared, live) {
  const have = new Set(live);
  const want = new Set(declared);
  return {
    missing: [...want].filter((c) => !have.has(c)).sort(),
    extra: [...have].filter((c) => !want.has(c)).sort(),
  };
}

/** ES256 token App Store Connect wants. Valid for 10 minutes, well under Apple's 20 minute cap. */
function signToken({ keyId, issuerId, privateKey, now = Date.now() }) {
  const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const iat = Math.floor(now / 1000);
  const unsigned = `${b64({ alg: 'ES256', kid: keyId, typ: 'JWT' })}.${b64({
    iss: issuerId,
    iat,
    exp: iat + 600,
    aud: 'appstoreconnect-v1',
  })}`;
  const signature = crypto.sign('SHA256', Buffer.from(unsigned), {
    key: privateKey,
    dsaEncoding: 'ieee-p1363',
  });
  return `${unsigned}.${signature.toString('base64url')}`;
}

async function request(token, path, init = {}) {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      ...init.headers,
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = (body.errors ?? []).map((e) => e.detail ?? e.title).join('; ');
    throw new Error(
      `App Store Connect ${init.method ?? 'GET'} ${path} -> ${response.status} ${detail}`,
    );
  }
  return body;
}

async function findBundleId(token, identifier) {
  const found = await request(
    token,
    `/bundleIds?filter[identifier]=${encodeURIComponent(identifier)}&filter[platform]=IOS&limit=200`,
  );
  // The identifier filter matches prefixes, so `com.x.hakumi` also returns `com.x.hakumi.dev`.
  const exact = found.data.find((entry) => entry.attributes.identifier === identifier);
  if (!exact) throw new Error(`No App ID named ${identifier} in App Store Connect.`);
  return exact.id;
}

async function liveCapabilities(token, bundleIdResource) {
  const result = await request(token, `/bundleIds/${bundleIdResource}/bundleIdCapabilities`);
  return result.data.map((entry) => entry.attributes.capabilityType);
}

async function enableCapability(token, bundleIdResource, capabilityType) {
  await request(token, '/bundleIdCapabilities', {
    method: 'POST',
    body: JSON.stringify({
      data: {
        type: 'bundleIdCapabilities',
        attributes: { capabilityType },
        relationships: { bundleId: { data: { type: 'bundleIds', id: bundleIdResource } } },
      },
    }),
  });
}

module.exports = {
  planCapabilities,
  signToken,
  findBundleId,
  liveCapabilities,
  enableCapability,
};
