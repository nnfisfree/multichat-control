# Microsoft Store

The Store copy is the same exe as the portable release, packed as MSIX by `npm run store`.
Microsoft signs it, so Store installs never show "Windows protected your PC".
When the exe runs from the package it keeps its data in the package's own folder
(`%LOCALAPPDATA%\Packages\<family>\LocalState`) and leaves updates to the Store.

## One-time setup

1. Sign up at https://developer.microsoft.com/store/register as an **Individual** (free).
2. Partner Center → Apps and games → New product → **MSIX or PWA app** → reserve the name.
3. That app → Product management → **Product identity**: copy these into `store/identity.json`
   - `Package/Identity/Name` → `name`
   - `Package/Identity/Publisher` → `publisher`
   - `Package/Properties/PublisherDisplayName` → `publisherDisplayName`
   - the reserved name → `displayName` (must match exactly)

## Each release

1. `npm run release -- --notes notes.md` as usual (or `--dry` to only build).
2. `npm run store` packs `release/Multichat-Control-<version>.msix` from that exe.
3. Partner Center → the app → new submission → Packages → upload the .msix. Don't sign it yourself.

The first submission also asks for a description, screenshots, an age rating questionnaire,
a privacy policy link, and a reason for the `runFullTrust` capability. Something like:
"A desktop app (Win32, built with Tauri) that connects to stream chat services; full trust is
needed because it is a regular desktop program, not a UWP app."

## Trying it on this PC

`npm run store -- --test` installs a test copy under a stand-in name (needs Windows
Developer Mode: Settings → System → For developers). `npm run store -- --remove` takes it off.
