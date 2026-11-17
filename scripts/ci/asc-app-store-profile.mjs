// Find or create the App Store provisioning profile CI signs with, and install it.
//
// Used by .github/workflows/testflight.yml. It ties the profile to the Apple
// Distribution certificate already imported from the .p12 secret, so CI never
// needs Xcode's automatic signing — which creates a new "Apple Development"
// certificate on every fresh runner until Apple's per-team limit is hit.
//
// This script never creates or revokes a certificate. It only reads
// certificates and bundle ids, and creates a profile when no usable one exists.
//
// Env in:  ASC_KEY_PATH, ASC_KEY_ID, ASC_ISSUER_ID, BUNDLE_ID,
//          SIGN_CERT_SHA1 (SHA-1 of the imported distribution certificate)
// Env out: PROFILE_NAME, PROFILE_UUID appended to $GITHUB_ENV

import { createHash, createPrivateKey, sign } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const need = (name) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
};

const KEY_PATH = need('ASC_KEY_PATH');
const KEY_ID = need('ASC_KEY_ID');
const ISSUER_ID = need('ASC_ISSUER_ID');
const BUNDLE_ID = need('BUNDLE_ID');
const CERT_SHA1 = need('SIGN_CERT_SHA1').toUpperCase();
const PROFILE_PREFIX = 'Prevelet CI App Store';
const API = 'https://api.appstoreconnect.apple.com/v1';

const b64url = (input) => Buffer.from(input).toString('base64url');

// ES256 JWT for the App Store Connect API (20-minute maximum lifetime).
function token() {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'ES256', kid: KEY_ID, typ: 'JWT' }));
  const payload = b64url(
    JSON.stringify({ iss: ISSUER_ID, iat: now, exp: now + 15 * 60, aud: 'appstoreconnect-v1' }),
  );
  const key = createPrivateKey(readFileSync(KEY_PATH, 'utf8'));
  const signature = sign('sha256', Buffer.from(`${header}.${payload}`), {
    key,
    dsaEncoding: 'ieee-p1363',
  });
  return `${header}.${payload}.${b64url(signature)}`;
}

const jwt = token();

async function asc(method, path, body) {
  const res = await fetch(path.startsWith('http') ? path : `${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}\n${text}`);
  return text ? JSON.parse(text) : {};
}

// Follows `links.next` so a long list is read in full.
async function all(path) {
  const data = [];
  const included = [];
  let next = path;
  while (next) {
    const page = await asc('GET', next);
    data.push(...(page.data ?? []));
    included.push(...(page.included ?? []));
    next = page.links?.next;
  }
  return { data, included };
}

// 1. The ASC record of the certificate in our keychain, matched by SHA-1 of its DER.
const certs = await all(
  '/certificates?filter[certificateType]=DISTRIBUTION,IOS_DISTRIBUTION&limit=200',
);
const cert = certs.data.find(
  (c) =>
    c.attributes.certificateContent &&
    createHash('sha1')
      .update(Buffer.from(c.attributes.certificateContent, 'base64'))
      .digest('hex')
      .toUpperCase() === CERT_SHA1,
);
if (!cert) {
  throw new Error(
    `The imported distribution certificate (SHA-1 ${CERT_SHA1}) is not an active certificate ` +
      'in App Store Connect. It was revoked or the .p12 secret is out of date.',
  );
}
console.log(
  `Distribution certificate: ${cert.attributes.name} (${cert.attributes.certificateType}), ` +
    `serial ${cert.attributes.serialNumber}, expires ${cert.attributes.expirationDate}`,
);

// 2. The bundle id record (the filter is not an exact match, so check it here).
const bundles = await all(
  `/bundleIds?filter[identifier]=${encodeURIComponent(BUNDLE_ID)}&limit=200`,
);
const bundle = bundles.data.find((b) => b.attributes.identifier === BUNDLE_ID);
if (!bundle) throw new Error(`Bundle id ${BUNDLE_ID} is not registered`);
console.log(`Bundle id: ${BUNDLE_ID} (${bundle.id})`);

// The entitlements the app asks for (app.json ios.entitlements). A profile made
// before a capability was switched on in the developer portal doesn't carry it,
// and Xcode then refuses to archive ("doesn't include the … entitlement").
const appJson = JSON.parse(readFileSync('app.json', 'utf8'));
const REQUIRED = Object.keys((appJson.expo ?? appJson).ios?.entitlements ?? {});
const missingEntitlements = (p) => {
  const plist = Buffer.from(p.attributes.profileContent ?? '', 'base64').toString('latin1');
  return REQUIRED.filter((k) => !plist.includes(`<key>${k}</key>`));
};
if (REQUIRED.length) console.log(`Entitlements the profile must carry: ${REQUIRED.join(', ')}`);

// 3. An active App Store profile for this bundle id that includes our certificate,
//    carries every required entitlement and is good for at least another week;
//    otherwise create one (Apple builds it from the App ID's current capabilities).
const weekFromNow = Date.now() + 7 * 24 * 3600 * 1000;
const profiles = await all(
  `/bundleIds/${bundle.id}/profiles?limit=200`,
);
let profile = null;
for (const p of profiles.data) {
  const a = p.attributes;
  if (a.profileType !== 'IOS_APP_STORE' || a.profileState !== 'ACTIVE') continue;
  if (new Date(a.expirationDate).getTime() < weekFromNow) continue;
  const missing = missingEntitlements(p);
  if (missing.length) {
    console.log(`Skipping profile "${a.name}": it lacks ${missing.join(', ')}`);
    continue;
  }
  const linked = await all(`/profiles/${p.id}/certificates?limit=200`);
  if (linked.data.some((c) => c.id === cert.id)) {
    profile = p;
    break;
  }
}

if (profile) {
  console.log(`Reusing profile "${profile.attributes.name}"`);
} else {
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  const name = `${PROFILE_PREFIX} ${stamp}`;
  console.log(`No usable App Store profile — creating "${name}"`);
  const created = await asc('POST', '/profiles', {
    data: {
      type: 'profiles',
      attributes: { name, profileType: 'IOS_APP_STORE' },
      relationships: {
        bundleId: { data: { type: 'bundleIds', id: bundle.id } },
        certificates: { data: [{ type: 'certificates', id: cert.id }] },
      },
    },
  });
  profile = created.data;
  const missing = missingEntitlements(profile);
  if (missing.length) {
    throw new Error(
      `The new profile still lacks ${missing.join(', ')}: switch the matching capability on for ` +
        `${BUNDLE_ID} in developer.apple.com → Identifiers → Capabilities, then re-run.`,
    );
  }
}

// 4. Install it where every recent Xcode looks (16+ moved the folder).
const { name, uuid, profileContent, expirationDate } = profile.attributes;
const content = Buffer.from(profileContent, 'base64');
for (const dir of [
  join(homedir(), 'Library/MobileDevice/Provisioning Profiles'),
  join(homedir(), 'Library/Developer/Xcode/UserData/Provisioning Profiles'),
]) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${uuid}.mobileprovision`), content);
}
console.log(`Installed "${name}" (${uuid}), expires ${expirationDate}`);

if (process.env.GITHUB_ENV) {
  appendFileSync(process.env.GITHUB_ENV, `PROFILE_NAME=${name}\nPROFILE_UUID=${uuid}\n`);
}
