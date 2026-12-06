# Prevelet app: build copy

A snapshot of the Prevelet mobile app's code, kept here only to build the iOS app
for TestFlight. Development happens in a private repository. This copy is
refreshed before each build, and it is made public only while a build runs, so
GitHub's macOS minutes are free. Do not develop or commit here: every refresh
replaces all files.

## How it works

```mermaid
flowchart LR
  SRC["Private app repository<br/>main"] -->|release script:<br/>copy app paths, one snapshot commit| COPY["This repo<br/>main"]
  COPY -->|workflow_dispatch| TF["Prevelet TestFlight (build copy)<br/>macOS runner"]
  TF -->|archive, sign, upload| ASC["App Store Connect<br/>TestFlight"]
  COPY -->|workflow_dispatch| EB["External Beta<br/>Linux runner"]
  EB -->|App Store Connect API| ASC
```

1. The release script in the private repository clones this repo, deletes
   every file, and extracts only the app paths from the pushed source commit.
   It drops `__tests__` folders, sets the build number offset, writes this
   README, and pushes one commit named `Snapshot of <source sha>: <subject>`.
2. It then starts the **Prevelet TestFlight (build copy)** workflow and waits
   until the build is on TestFlight.
3. **External Beta** puts a finished build in External Beta and sends it for
   Beta App Review through the App Store Connect API.

Nothing runs on push. Both workflows run only by hand (Actions > Run workflow)
or through the GitHub dispatches API.

## What is in this copy

| Path | Content |
| --- | --- |
| `app/` | Expo Router screens |
| `components/`, `hooks/`, `lib/`, `stores/`, `services/` | App code |
| `theme/`, `constants/`, `types/`, `assets/` | Design tokens, constants, types, images and fonts |
| `modules/` | Local Expo native modules (band SDK bridges, alarm, RTL) |
| `patches/` | patch-package patches applied on install |
| `scripts/ci/` | Build helpers: SDK fetch scripts, App Store profile, manual signing, External Beta, PEM repair |
| `supabase/functions/_shared/` | Only the plain-data files the app imports: `notificationCopy.ts`, `doseRules.ts`, `review/conditions.ts` |
| `.github/workflows/testflight.yml` | Expo prebuild, archive, sign, upload |
| `.github/workflows/external-beta.yml` | External Beta and Beta App Review |
| `app.json`, `eas.json`, `package.json`, `package-lock.json` | Expo and npm config |
| `babel.config.js`, `metro.config.js`, `tailwind.config.js`, `global.css`, `tsconfig.json`, `app-entry.js` | Build config |

Server code, documentation, research files, tests, vendor SDKs and secrets are
never copied here.

## TestFlight workflow

Runs on `macos-26`:

1. Select Xcode, install the iOS device platform, `npm` install.
2. `expo prebuild` to generate `ios/`.
3. Fetch the Veepoo band SDK (`scripts/ci/fetch-veepoo-ios-sdk.sh`). The IWOWN
   SDK is absent from this copy, so the IWOWN band is off in builds made here.
4. Install CocoaPods.
5. Set the build number: **400 + workflow run number**.
6. Import the distribution certificate into a throwaway keychain, find or
   create the App Store provisioning profile with the App Store Connect API
   key, and switch the app target to manual signing.
7. Archive, export the IPA, upload to App Store Connect, delete the keychain.

Repository secrets used by the workflows (names only):

| Secret | Purpose |
| --- | --- |
| `APPLE_DISTRIBUTION_P12_BASE64` | Apple Distribution certificate and key (.p12, base64) |
| `APPLE_DISTRIBUTION_P12_PASSWORD` | Password for that .p12 |
| `APP_STORE_CONNECT_API_KEY_P8` | App Store Connect API key (.p8 contents) |
| `APP_STORE_CONNECT_KEY_ID` | API key id |
| `APP_STORE_CONNECT_ISSUER_ID` | API issuer id |

## How to use

From the private app repository, not here:

```bash
npm run release:ios                  # refresh this copy, build, wait for TestFlight
npm run release:ios -- --status      # show the last builds
npm run release:ios -- --dry-run     # check everything, start nothing
npm run release:ios -- --beta <build> --notes-file notes.txt   # External Beta + review
```

Or by hand: Actions > Prevelet TestFlight (build copy) > Run workflow.

## Notes

- This README is rewritten by the release script on every refresh. To change it
  for good, change the README text in that script.
- If the app imports a new shared file that is not in the copied paths, the
  build fails. Add it to the release script's path list, never by hand here.
- Build numbers here start at 400 so they stay above every earlier build route.
