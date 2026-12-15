// Put one TestFlight build in the External Beta group and send it for Beta App Review,
// through the App Store Connect API (no browser sign-in, no two-factor code).
//
// Used by .github/workflows/external-beta.yml (started by hand). It waits for Apple to
// finish processing the build, sets "What to Test", adds the build to the group and
// submits it. Safe to run twice: each step skips what is already done.
//
// Env in: ASC_KEY_P8 (contents of the .p8), ASC_KEY_ID, ASC_ISSUER_ID, BUILD_NUMBER, NOTES,
// DESCRIPTION (optional: the beta's English description), PRIVACY_URL (optional: the App Store
// Privacy Policy URL; Arabic listings get ?lang=ar). With no BUILD_NUMBER only those are done.

import { createPrivateKey, sign } from 'node:crypto';

const need = (name) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
};

const APP_ID = '6805379060';
const GROUP_ID = 'e8fe459c-4818-45f2-bb6b-132b65103263'; // External Beta
const API = 'https://api.appstoreconnect.apple.com/v1';
const KEY = createPrivateKey(need('ASC_KEY_P8'));
const KEY_ID = need('ASC_KEY_ID');
const ISSUER_ID = need('ASC_ISSUER_ID');
const BUILD_NUMBER = (process.env.BUILD_NUMBER ?? '').trim();
const DESCRIPTION = (process.env.DESCRIPTION ?? '').trim();
const PRIVACY_URL = (process.env.PRIVACY_URL ?? '').trim();
if (!BUILD_NUMBER && !DESCRIPTION && !PRIVACY_URL) throw new Error('Give BUILD_NUMBER, DESCRIPTION or PRIVACY_URL');
const NOTES = (process.env.NOTES ?? '').trim();

const b64url = (input) => Buffer.from(input).toString('base64url');
function token() {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'ES256', kid: KEY_ID, typ: 'JWT' }));
  const payload = b64url(
    JSON.stringify({ iss: ISSUER_ID, iat: now, exp: now + 15 * 60, aud: 'appstoreconnect-v1' }),
  );
  const signature = sign('sha256', Buffer.from(`${header}.${payload}`), {
    key: KEY,
    dsaEncoding: 'ieee-p1363',
  });
  return `${header}.${payload}.${b64url(signature)}`;
}

async function asc(method, path, body, okStatuses = []) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok && !okStatuses.includes(res.status)) {
    throw new Error(`${method} ${path} → ${res.status}\n${text}`);
  }
  return { status: res.status, json: text ? JSON.parse(text) : {} };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 0. The beta's description (what testers read on the join page and in TestFlight).
if (DESCRIPTION) {
  const { json } = await asc('GET', `/apps/${APP_ID}/betaAppLocalizations`);
  const en = (json.data ?? []).find((l) => l.attributes.locale?.startsWith('en'));
  if (en) {
    await asc('PATCH', `/betaAppLocalizations/${en.id}`, {
      data: { type: 'betaAppLocalizations', id: en.id, attributes: { description: DESCRIPTION } },
    });
  } else {
    await asc('POST', '/betaAppLocalizations', {
      data: {
        type: 'betaAppLocalizations',
        attributes: { locale: 'en-US', description: DESCRIPTION },
        relationships: { app: { data: { type: 'apps', id: APP_ID } } },
      },
    });
  }
  console.log('Description: updated');
}
// 0b. The App Store Privacy Policy URL, on every listing language Apple lets us edit now.
if (PRIVACY_URL) {
  const { json: infos } = await asc('GET', `/apps/${APP_ID}/appInfos`);
  for (const info of infos.data ?? []) {
    const { json: locs } = await asc('GET', `/appInfos/${info.id}/appInfoLocalizations`);
    for (const l of locs.data ?? []) {
      const url = l.attributes.locale?.startsWith('ar') ? `${PRIVACY_URL}?lang=ar` : PRIVACY_URL;
      const r = await asc('PATCH', `/appInfoLocalizations/${l.id}`, {
        data: { type: 'appInfoLocalizations', id: l.id, attributes: { privacyPolicyUrl: url } },
      }, [409]);
      console.log(`Privacy URL ${l.attributes.locale} (${info.attributes?.state ?? info.attributes?.appStoreState ?? 'info'}): ${r.status === 409 ? 'locked by Apple for this version' : 'set'}`);
    }
  }
}
if (!BUILD_NUMBER) process.exit(0);

// 1. The build, once Apple has processed it (up to 30 minutes).
let build;
for (let i = 0; i < 60; i++) {
  const { json } = await asc(
    'GET',
    `/builds?filter[app]=${APP_ID}&filter[version]=${encodeURIComponent(BUILD_NUMBER)}&limit=5`,
  );
  build = json.data?.[0];
  const state = build?.attributes?.processingState ?? 'not uploaded yet';
  console.log(`Build ${BUILD_NUMBER}: ${state}`);
  if (state === 'VALID') break;
  if (state === 'FAILED' || state === 'INVALID') throw new Error(`Build ${BUILD_NUMBER} is ${state}`);
  build = undefined;
  await sleep(30_000);
}
if (!build) throw new Error(`Build ${BUILD_NUMBER} was not ready after 30 minutes`);

// 2. Export compliance (the app declares no non-exempt encryption).
if (build.attributes.usesNonExemptEncryption == null) {
  await asc('PATCH', `/builds/${build.id}`, {
    data: { type: 'builds', id: build.id, attributes: { usesNonExemptEncryption: false } },
  });
  console.log('Export compliance: no non-exempt encryption');
}

// 3. What to Test (English).
if (NOTES) {
  const { json } = await asc('GET', `/builds/${build.id}/betaBuildLocalizations`);
  const en = (json.data ?? []).find((l) => l.attributes.locale?.startsWith('en'));
  if (en) {
    await asc('PATCH', `/betaBuildLocalizations/${en.id}`, {
      data: { type: 'betaBuildLocalizations', id: en.id, attributes: { whatsNew: NOTES } },
    });
  } else {
    await asc('POST', '/betaBuildLocalizations', {
      data: {
        type: 'betaBuildLocalizations',
        attributes: { locale: 'en-US', whatsNew: NOTES },
        relationships: { build: { data: { type: 'builds', id: build.id } } },
      },
    });
  }
  console.log('What to Test: set');
}

// 4. Into the External Beta group.
// Apple can list a build as VALID minutes before its tester side knows it, and answers 404
// "no resource of type 'builds'" until then (build 445, 15 Dec 2026): wait, up to 25 minutes.
for (let i = 0; ; i++) {
  const add = await asc('POST', `/betaGroups/${GROUP_ID}/relationships/builds`, {
    data: [{ type: 'builds', id: build.id }],
  }, i < 50 ? [404] : []);
  if (add.status !== 404) break;
  const detail = add.json.errors?.[0]?.detail ?? '';
  if (!detail.includes(build.id)) throw new Error(`External Beta group: ${detail || '404'}`);
  console.log('Waiting for Apple to make the build available to testers');
  await sleep(30_000);
}
console.log('Added to External Beta');

// 5. Beta App Review (skipped when already submitted).
const sub = await asc('POST', '/betaAppReviewSubmissions', {
  data: {
    type: 'betaAppReviewSubmissions',
    relationships: { build: { data: { type: 'builds', id: build.id } } },
  },
}, [409, 422]);
if (sub.status >= 400) {
  console.log(`Review submission: already submitted or not needed (${sub.status})`);
} else {
  console.log(`Submitted for Beta App Review: ${sub.json.data?.attributes?.betaReviewState ?? 'WAITING_FOR_REVIEW'}`);
}

const { json: detail } = await asc('GET', `/builds/${build.id}/buildBetaDetail`);
console.log(`External state: ${detail.data?.attributes?.externalBuildState ?? 'unknown'}`);
