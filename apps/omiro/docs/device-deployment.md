> Migrated from Thames on the 2027-01-01 rip-up (branch `feat/thames-migration-rip-up`). Thames bundle/story specifics below are superseded by Omiro (`com.pontistudios.hakumi`); treat device-workflow facts as still-valid where they don't name Thames targets.

---
title: Deploy Thames to iPhone and Apple Watch
summary: Repeatable local build, install, launch, and verification procedure for paired physical iPhone and Watch devices.
type: runbook
status: active
owner: charlesponti
tags: [ios, watchos, xcode, deployment, device-testing]
related: [DEVICE_TEST_LOG.md, ARCHITECTURE.md]
updated: 2026-10-15
---

# Device deployment runbook

Use this runbook to get a known Xcode build onto the paired iPhone and Apple Watch. It distinguishes build, install, launch, and actual feature verification: none of those later stages is implied by an earlier one.

## How the Watch is reached

One CLI path puts a watchOS app on a physical Watch, and the script uses it (it is what Xcode's Run button does):

```sh
xcrun devicectl device install app --device <watch-udid> <ThamesWatch.app>
xcrun devicectl device process launch --device <watch-udid> <watch-bundle-id>
```

Two facts explain most failures:

- **A Watch has no network path of its own.** CoreDevice reaches it through the paired iPhone, over Wi-Fi, even when the iPhone is on a USB cable. `devicectl list devices` shows an idle Watch as `available (paired)`, not `connected`; `devicectl device info details --device <watch-udid>` then shows transport `localNetwork` and a disconnected or unavailable state. A recent `Last Connection Date` there means pairing is fine and the tunnel is only asleep.
- **Development builds do not sync from the iPhone.** The Watch app sits inside the iPhone app's `Watch/` folder, but installing the iPhone app does not push it. The Watch app is absent until `devicectl device install app --device <watch>` succeeds. Syncing happens only for App Store and TestFlight builds.

The only ways around the tunnel are the Available Apps fallback below (it uses the iPhone's own link) and TestFlight (distribution, not local iteration).

## The repeatable path

From the Thames repository root:

```sh
scripts/deploy-device.sh --preflight
scripts/deploy-device.sh --install --launch
```

The script finds the one paired Watch itself and defaults the iPhone to `ponti.phone`; override either with `--iphone` or `--watch`. It uses the `ios/Thames.xcworkspace`, the shared iPhone `Thames` scheme, one explicit ignored DerivedData directory, and exact output paths from the same build. It verifies platform, physical-device identity, Watch pairing, Developer Mode, app bundle IDs, Watch companion ID, signature, and reported installed versions. Each script build increments a local build counter stored inside the ignored DerivedData directory and passes it to all app targets, including both Watch bundles; device-reported build numbers can therefore distinguish successive script-built iterations even though code version remains `1.0`. The Watch install is retried for about two minutes (`WATCH_INSTALL_ATTEMPTS`, default 12 attempts 10 seconds apart), because a sleeping Watch drops its tunnel; install does not require a manual wake. Without `--install`, it only builds; without `--launch`, it leaves apps closed.

To build a Release configuration, use `--configuration Release`. There is one build folder for the whole repo (`scripts/derived-data.sh` names it, and the build scripts refuse to run if any other folder is in `ios/DerivedData`), so there is no option to move it. Never select a product using a wildcard, an old Xcode project-level DerivedData directory, or the newest folder by timestamp.

## Preconditions

1. **Use the Mac and Xcode used for local signing.** Check `xcode-select -p` and `xcodebuild -version`. The command line tools must point at a full Xcode installation.
2. **Connect the paired iPhone and Watch.** Unlock the iPhone and wake/unlock the Watch. For first setup, pair the iPhone in Xcode first, then pair the Watch through the iPhone. Both devices need Developer Mode enabled. Apple's Developer Mode procedure requires restarting and confirming the prompt on each device when it is first enabled ([Apple Developer Mode guide](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device)).
3. **Use the iPhone app scheme for the normal paired install.** `Thames` is the iOS scheme that embeds `ThamesWatch.app`; the Watch-only scheme is for Watch target diagnostics. “Mismatched platform” when selecting a Watch under the iPhone scheme is expected because an iPhone scheme cannot run as a Watch destination. Use `ios/Thames.xcworkspace`, not `ios/Thames.xcodeproj`, so CocoaPods and React Native headers are integrated.
4. **Check signing access.** Xcode must be signed into the Apple Developer team and automatic signing must be able to create/update development profiles for both registered devices. `-allowProvisioningUpdates` lets Xcode refresh signing assets during the build. If the latest Program License Agreement is pending, the Account Holder must accept it; stop and ask them to handle it. Never accept terms or supply passwords/passcodes on their behalf. Apple explains device registration and automatic development profiles in [Distributing your app to registered devices](https://developer.apple.com/documentation/xcode/distributing-your-app-to-registered-devices).
5. **Keep the Watch tunnel available for install.** `available (paired)` confirms pairing, not necessarily an active CoreDevice link. A disconnected Watch may need to be unlocked (the install retries until it connects; its charger or a 70-second Wake Duration helps), close to its paired iPhone, and on a reachable network. All of these must hold at once: iPhone unlocked, near the Watch, Bluetooth on; iPhone Wi-Fi on and on the same network as the Mac; Watch awake; Mac Internet Sharing off (it makes the Mac an access point away from the iPhone's network; the script reads `com.apple.nat.plist`, because a `bridge100` interface alone also appears with VMware or Parallels); Developer Mode on both devices; and, on the first install per team, the development certificate trusted on the Watch (Settings > General > Device Management). Wake Duration is at Watch > Settings > Display & Brightness; Internet Sharing is at Mac > System Settings > General > Sharing. Apple notes that pairing/device discovery can depend on local network access and Bonjour ([Xcode device pairing](https://developer.apple.com/documentation/xcode/pairing-your-devices-with-your-mac)).

## Procedure and evidence

### 1. Preflight

```sh
xcrun devicectl list devices
scripts/deploy-device.sh --preflight
```

**Expected:** the selected iPhone is a connected physical iOS device; the Watch is a connected physical watchOS device paired to the iPhone; Developer Mode is confirmed on both. A disconnected Watch tunnel fails preflight because a paired-but-offline Watch is not ready for install. A build-only run can still proceed with that warning.

**If it fails:** do not build against a simulator by accident. Wake/unlock both devices, connect the iPhone by cable if available, open Xcode → Window → Devices and Simulators, and wait for device preparation. Re-run `devicectl list devices`. Check Developer Mode on both devices. If Xcode reports a trust, signing, account, or agreement issue, resolve that exact issue in Xcode/account settings before retrying. Apple's [physical and simulated destination guide](https://developer.apple.com/documentation/Xcode/running-your-app-on-simulated-or-physical-devices) describes matching the scheme to its destination.

### 2. Build the installable phone + Watch pair

```sh
scripts/deploy-device.sh
```

**Expected:** Xcode reports `BUILD SUCCEEDED`; the script then confirms signed `Thames.app`, nested `ThamesWatch.app`, expected bundle IDs, the matching `WKCompanionAppBundleIdentifier`, and matching incremented build numbers. The counter starts at build `2` for a fresh DerivedData directory because the project baseline is build `1`. It is local to that DerivedData directory; keep using the default path to preserve the sequence. The canonical artifacts are:

```text
ios/DerivedData/ThamesDeviceDeploy/Build/Products/Debug-iphoneos/Thames.app
ios/DerivedData/ThamesDeviceDeploy/Build/Products/Debug-iphoneos/Thames.app/Watch/ThamesWatch.app
```

This is build evidence only. It does not mean either app has been installed or launched. The explicit DerivedData path is important: this repository has had multiple `Thames-*` DerivedData caches, and installing from a different cache previously left an older Watch design on-device.

**If it fails:** keep the full first error. Do not swap to another cached `.app`. For `React/RCTBridgeDelegate.h`, build from the workspace and confirm Pods are installed. For signing/profile errors, check team selection, device registration, Xcode account authentication, and the Watch UDID's inclusion in the development profile. Do not disable signing for a physical install. For `PLA Update available`, the Account Holder must accept the current Apple Developer Program License Agreement.

### 3. Install and verify both apps

```sh
scripts/deploy-device.sh --install
```

The script rebuilds at the pinned DerivedData path, installs the phone app, installs the Watch app from inside that same phone app, then queries each device for its bundle ID, version, and build number. Passing both install checks establishes that both device app registries report the expected products. It does not establish that WatchConnectivity is currently reachable or that the new UI is on-screen.

**If iPhone install fails:** confirm it remains connected/unlocked, inspect the exact `devicectl` error, and check profile/device registration. Re-run preflight before another install.

**If Watch install fails:** first inspect `xcrun devicectl list devices`. If the Watch is paired but disconnected, wake and unlock it, keep it near the paired iPhone, ensure the Mac can reach the devices over the local network, then wait for Xcode Devices and Simulators to reconnect it. Retry once with `scripts/deploy-device.sh --install`; it rebuilds to the same explicit path. If the same error recurs, stop and record it rather than looping. As a supported fallback, install the companion from the paired iPhone's Watch app: **My Watch → Available Apps → Thames → Install** ([Apple Watch app installation guide](https://support.apple.com/guide/watch/get-apps-apd99e3c6a68/watchos)). Then re-query the Watch's installed apps and confirm its bundle ID/version.

### 4. Launch and inspect

```sh
scripts/deploy-device.sh --install --launch
```

**Expected:** both `devicectl process launch` operations succeed. Open the Watch app manually if it is not foregrounded. Check the visible screen against the intended design. If an app crashes or the UI appears old, verify the installed build/version and process before changing source code.

Apple documents `xcodebuild`, `devicectl`, and `simctl` as separate command-line tools for build, device, and simulator workflows in its [Xcode command-line reference](https://developer.apple.com/documentation/xcode/xcode-command-line-tool-reference). Xcode's Run action combines build/install/launch for its selected destination, but the script separates and reports these gates for repeatability.

### 5. Verify the actual Watch/iPhone behavior

After launch, open Thames on iPhone and Watch, wait for **Connected**, and perform the relevant real-device interaction. For the core Watch flow, test recording, submission, progress-state changes, response playback, and interruption. A successful Watch install does not guarantee WatchConnectivity is reachable; a Watch screen saying Connected only verifies the app's current connection signal. Record feature outcomes separately in [the physical-device test log](DEVICE_TEST_LOG.md).

Simulator builds are useful for layout and state inspection, but Apple cautions that simulators do not reproduce every physical-device capability ([running on devices](https://developer.apple.com/documentation/Xcode/running-your-app-on-simulated-or-physical-devices)). Microphone permissions, Watch communication, background behavior, audio routing, and playback must be verified on the actual paired hardware.

## Failure map

| Symptom | Likely boundary | Next check |
| --- | --- | --- |
| Watch says “mismatched platform” in iPhone scheme | Destination does not match scheme | Select the paired iPhone for `Thames`; use Watch scheme only for Watch-target work. |
| Build succeeds, app still looks old | Wrong or stale product installed | Use this script's fixed DerivedData path; check installed version/build; install the embedded Watch product built in the same invocation. |
| iPhone installs, Watch does not | Watch tunnel, profile, or companion install | Wake/unlock Watch; inspect CoreDevice connection, signing error, and paired iPhone Watch app's Available Apps. Remember dev builds never sync, so the Watch app stays absent. |
| `RemotePairingError 1007` / `1034`, `ControlChannelConnectionError`, `CoreDeviceError 4` | Tunnel dropped or never came up (seen on this project) | Run the recovery steps below; the iPhone and Watch share one Wi-Fi path. |
| `CoreDeviceError 4000` / `RemotePairingError 1001`, `No route to host` (POSIX 65) | Same boundary, reported by others | Same recovery steps. |
| `CoreDeviceError 3002` / `IXRemoteErrorDomain 6` on install | Incomplete app bundle, usually disk full | Free disk, rebuild, reinstall. |
| Install succeeds but the Watch app starts in the background | Display was off at launch | Wake the Watch before launching. |
| Watch says Waiting for phone after app launches | Runtime connectivity, not installation | Open Thames on iPhone and Watch; check pairing/reachability separately. |
| `React/RCTBridgeDelegate.h` missing | Project opened without CocoaPods integration | Use `ios/Thames.xcworkspace`; install pods if absent. |
| `PLA Update available` | Developer account agreement gate | Account Holder accepts in Apple Developer account; then refresh signing assets and rebuild. |
| App installs but does not start | Launch/runtime/permission issue | Inspect device process/crash logs and app diagnostics; installation alone is not launch evidence. |

## Recovering a dropped tunnel

In order:

1. Put the Watch on its charger and set Wake Duration to 70 seconds. A charger keeps it awake; it is not a data path, so a Watch that is charging but unreachable still needs the next steps.
2. Unlock the iPhone, keep it near the Watch, and make sure its Wi-Fi is on and on the same (not guest or captive) network as the Mac.
3. Turn Internet Sharing off on the Mac.
4. Re-run `scripts/deploy-device.sh --launch`. It nudges the tunnel awake with `devicectl device info details` before each attempt and retries for about two minutes.
5. Still failing: toggle Developer Mode on the Watch off and on, then restart the Watch and iPhone together. This and the next row are reported fixes that we have **not reproduced** here; treat them as things to try, not as established.
6. A Watch that never appears as a run target at all is reported to be forced into discovery by iPhone Airplane Mode with Wi-Fi and Bluetooth turned back on. Also unreproduced.
7. If nothing connects, do not keep looping. Install from the iPhone's Watch app (Available Apps, above), or ship a TestFlight build, which syncs to the Watch on its own. Tell the user plainly which route was used.

## Reporting checklist

Report each as a separate result:

- Build: configuration, scheme, destination, and `BUILD SUCCEEDED` or exact failure.
- iPhone: install verified, expected bundle/version/build, launch result.
- Watch: install verified, expected bundle/version/build, launch result.
- Runtime: which screens and physical features were exercised; which were not.
- Any user action required: unlock/reconnect device, enable Developer Mode, grant permissions, or Account Holder signing action.

Never call a simulator pass a physical-device pass, and never claim audio or connectivity works solely because the app launches.
