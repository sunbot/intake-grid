# iOS development setup

Done after `bootstrap.sh` core and `mobile` modules. Steps marked **(you)** need a sign-in or a purchase.

1. **(you)** Install Xcode from the App Store, open it once, accept the licence, and install the iOS simulator runtime it offers.
   `sudo xcode-select -s /Applications/Xcode.app/Contents/Developer`
2. `./bootstrap.sh mobile`: watchman and CocoaPods, and a check that Xcode is present.
3. Build Intake Grid for the simulator (no Apple Developer membership needed):
   ```bash
   cd ~/dev/intake-grid/nutriplan/mobile
   npm ci
   npx expo run:ios            # generates ios/ locally, builds, opens the simulator
   ```
   Keep the generated `ios/` folder out of git unless you decide to commit native projects (the app uses Expo's prebuild).
4. **(you, $99/year, only when you're ready to put builds on a phone or TestFlight)** Apple Developer Program. Then:
   - Signing: let Xcode manage it for development; use EAS Build or Xcode archives for TestFlight.
   - The bundle id stays `com.nutriplan.app`, matching Android.
5. Optional: Expo EAS Build (free tier) for iOS builds without tying up the Mac.

## Keep the agent user away from signing

The `agent` macOS user never gets your Apple ID, signing certificates or App Store Connect keys. Agents can build for the
simulator; anything signed is done by you.

## Disk

Xcode, simulators and caches take 40–80 GB. Clean up with:
```bash
xcrun simctl delete unavailable
rm -rf ~/Library/Developer/Xcode/DerivedData/*
```
