# Releasing MintPDF

## One-time setup

1. **Updater signing key.** MintPDF's updates are signed so the app only installs genuine releases.
   The key pair was generated with `npx tauri signer generate`. The private key lives outside the repo
   (for example `~/.tauri/mintpdf-updater.key`); the public key is in `src-tauri/tauri.conf.json`.
   - In GitHub: **Settings → Secrets and variables → Actions → New repository secret**
   - Name: `TAURI_SIGNING_PRIVATE_KEY`, value: the full contents of the private key file.
   - If the key has a password, also add `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
   - Back up the private key somewhere safe. If it's lost, existing installs can't auto-update to builds
     signed with a new key; users would have to download the new version by hand once.
2. **Public repository.** Release downloads and auto-updates only work for people outside the repo once it
   is public.

## Each release

1. Describe the changes under `## [Unreleased]` in `CHANGELOG.md` and commit.
2. `npm run version:bump 2.0.1` — updates every version field, adds a changelog heading, commits, tags.
3. `git push && git push --tags` — starts the **Release** workflow (about 20–30 minutes).
   Or, after pushing the version bump, start it on GitHub: **Actions → Release → Run workflow** and type the version.
4. On GitHub, open **Releases**, check the draft (installers, `latest.json`, `SHA256SUMS.txt`), paste the
   changelog section into the notes, and **Publish**. Installed copies see the update within a day.

## Testing a build without releasing

Actions → **CI** → **Run workflow** builds unsigned installers for every platform and attaches them to the run.
These builds use paid runner minutes on a private repository (macOS counts 10x).

## Code signing (optional, not set up)

Builds are not code-signed, so Windows shows a SmartScreen warning and macOS asks users to allow the app
in Privacy & Security once. Options:

- **Windows:** [SignPath Foundation](https://signpath.org/) signs open-source projects for free (apply once the
  repo is public), or a paid certificate / Microsoft's signing service.
- **macOS:** notarization needs an Apple Developer account ($99/year). Builds are ad-hoc signed meanwhile,
  which Apple silicon requires.
