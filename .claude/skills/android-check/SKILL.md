---
name: android-check
description: Use when a daemon-zero change could affect the Android build or native behaviour (native or Expo packages, app.json/app.config.ts, permissions, storage, audio, back handling, layout on phones), or when you must state Android evidence in a PR or review. Covers what the hosted emulator journey already proves, its optional dispatches, local emulator checks, and how to name the kind of evidence.
---

# Check Android and state the evidence

References: TESTING.md "Hosted Android release emulator" and "Android runner timings";
RELEASE.md "Local Android release" and "Android permissions and size". Physical phone
qualification is tracked in #6 and is not done by agents.

## 1. What every PR already gets

The `Android release emulator` leg of `ci` (a required part of `verify`) builds a
test-signed release APK of the exact head on a hosted x86_64 runner, API 36 emulator, and:

- checks the merged permission list against RELEASE.md, the APK signature, the APK's
  `versionCode` and `versionName` against `app.json` ("APK version" in the step summary) and
  the packaged Hermes bytecode;
- installs without Metro, drives EXECUTE and the Kernel log, exports a save, takes three
  actions, exports again and cold-restarts, checking progress persisted;
- fails on any crash or ANR of the app (system ANRs of other processes are answered Wait,
  at most three times; `ci-triage`).

Its artifact (one-day retention) holds the journey report, logs, screenshots and the APK
with its SHA-256. Cite the run id and job id when you rely on it.

## 2. When to ask for more

| Change touches | Add |
|---|---|
| Save import, Phase 5, the ending, cold relaunch of an ending (#467, #442) | a dispatch with `import_and_ending` |
| Native warnings, PROC/ACK, enlarged text on phones (#610) | a separate dispatch with `warning_remedies` only |
| Permissions, native libraries, `app.json` blocked permissions | a local release build and `aapt2 dump permissions` (RELEASE.md) |
| Hardware Back, newer-save screen on Android | a local emulator run (no automation covers them; TESTING.md "A save from a newer build") |
| `versionCode`, `buildNumber`, `release-versions.json` | follow RELEASE.md "Native version codes (#753)"; `tests/release-versions.spec.ts` checks the ledger, the lane checks the APK; a downgrade needs `adb install -r -d` on an emulator (TESTING.md "A save from a newer build") |

Dispatch, if your token allows it (it may not; then ask the orchestrator or maintainer):

```bash
gh api -X POST repos/williamzujkowski/daemon-zero/actions/workflows/android-release-emulator.yml/dispatches \
  -f ref=<branch> -F 'inputs[import_and_ending]=true'
```

## 3. Local emulator (when available)

- Bootstrap with `scripts/bootstrap-ubuntu.sh --android`; KVM required.
- Release build: `mise exec -- make android-release` with a **test-only** keystore from the
  environment (`DAEMON_ANDROID_KEYSTORE`, passwords and alias; RELEASE.md). Never a debug
  key fallback; never commit or upload the keystore or passwords.
- Install with `adb install -r`, then check what the change needs: cold launch without
  Metro, a purchase, background/foreground, force-stop and relaunch, the specific screen.
- Use a fresh emulator profile; never touch a device or profile that may hold a real save.
- Keep screenshots and logs out of git; attach the final ones to the PR.
- Larger passes are written up as `docs/REVIEW-ANDROID-EMULATOR-<date>[-<sha>].md`, like
  the existing ones.

## 4. Name the evidence

Say exactly which kind you have, with identifiers:

- "Hosted CI Android release emulator, run <id>, job <id>, head <sha>, APK sha256 <...>"
- "Local emulator: API <n> <image>, test-signed release APK from <sha>"
- "Expo Go on an emulator" (development build, not the release)
- "Unit model of React Native behaviour" (for example the Back routing spec), not a device run
- "Not run on Android" when nothing above happened

Never write "tested on Android" or "works on device" for an emulator or a unit model.
Physical-device and screen-reader results come only from a person with the device.
