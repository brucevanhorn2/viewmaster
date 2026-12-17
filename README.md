<p align="center">
  <img src="img/second-look.png" alt="Second Look" width="320">
</p>

A read-only desktop viewer for **markdown documents**, **images and PDFs**, and
**branch diffs**.

Built to replace reaching for a full IDE just to read a rendered markdown file,
preview an image or PDF, or eyeball what changed on a branch. Second Look only
ever *views* — it never edits your files.

## Install

On macOS (12 Monterey or later), with [Homebrew](https://brew.sh):

```bash
brew install --cask brucevanhorn2/tap/second-look
```

Or tap once and install by name:

```bash
brew tap brucevanhorn2/tap
brew install --cask second-look
```

On other platforms (Windows `.exe`, Linux `.AppImage` / `.deb`) and for a manual
macOS `.dmg`, download from the
[latest GitHub Release](https://github.com/brucevanhorn2/second-look/releases/latest).

## Features

### Markdown viewing
- Renders markdown beautifully — no raw source.
- Renders embedded **mermaid** diagrams.
- Syntax-highlighted code fences.
- **Links between markdown documents navigate in-app** — a relative link
  jumps to the linked file, and a `#heading` link scrolls to that heading
  (in the current document, or after navigating to another one). External
  `http(s)` links still open in your default browser.

### Image & PDF viewing
- Click an **image** file (PNG, JPEG, GIF, WEBP, SVG) → rendered preview.
  SVG gets a **Rendered | Code** toggle to see the raw markup.
- Click a **PDF** → rendered pages via a canvas-based viewer, with
  Prev/Next navigation for multi-page documents.

### HTML viewing
- Click an **HTML** file (`.html`/`.htm`) → sandboxed rendered preview (no
  network access, no external requests), with a **Rendered | Code | Diff**
  toggle and an **Open in Default Browser** action.

### Branch diff viewing
- Left sidebar shows **only the files changed within the current branch** —
  committed, staged, or modified/untracked — collapsed to just the directories
  that contain changes.
- **Changed / Browse toggle** — flip to Browse to see the full folder tree
  (filtered by `.gitignore`), not just what changed. Files that are still
  git-changed keep their status coloring. Opening a folder that isn't a git
  repository always browses — there's nothing "changed" to show without git.
- File-type icons and status coloring (untracked / modified / staged / committed).
- Click a **markdown** file → rendered view, with a four-way toggle:
  **Rendered | Marks | Side-by-Side | Source**.
- **Editor's-marks diff (Marks)** — the branch's changes shown as proofreader's
  marks inline in the *rendered* output: insertions highlighted, deletions
  struck through. Changed code fences and mermaid diagrams appear as the old
  block (struck) followed by the new block.
- **Side-by-Side diff** — the old and new revisions rendered as two
  independently-rendered, scroll-synced markdown panes. The old (left) pane's
  links are inert (a link's target may not exist, or may mean something
  different, at that revision); the new (right) pane behaves exactly like
  Rendered mode, with full link interactivity.
- Click **any other file** → read-only, syntax-highlighted code with line numbers
  (VS Code's Monaco editor), with a **Diff toggle**.
- Diffs are **side-by-side** by default, with an inline toggle.
- **Right-click a file → Copy absolute path** (handy for pasting into AI chats).
- **Right-click a file, folder, or the root → Open location** — reveals it
  in your OS's file browser (Finder, Explorer, etc.).
- The change list and open file **auto-refresh** as files change on disk.

The "changed in this branch" baseline is the branch's fork point
(`git merge-base HEAD <default-branch>`), so you see everything the branch
introduced — not just what happens to differ from the tip of `main`.

### Code navigation
- **Find in Files** (`Cmd/Ctrl+Shift+F`) — full-text search across the open
  folder's documents, live against current on-disk content (no index to
  go stale).
- **Go to Definition / Find Usages** (`F12` / `Shift+F12`) — real semantic
  accuracy for TypeScript via Monaco's bundled language service, with a
  language-agnostic heuristic fallback for other languages.
- **Related Files** (`Cmd/Ctrl+Alt+R`) — see what the selected file
  imports, what imports it, and what references its declared symbols —
  even files untouched by the current branch.

### Upgrading from View Master
On first launch, Second Look copies your recent folders and local history from
View Master, its previous name. The old folder is left in place.

## Tech stack

Electron + TypeScript + React, with Monaco (code + diffs), markdown-it + mermaid +
shiki (rendered markdown), pdf.js (PDF rendering), and Allotment (resizable panes).
Dark mode only.

## Development

> Prerequisites: Node.js and the `git` CLI on your `PATH`.

```bash
npm install
npm run dev      # launch the app with hot reload
npm test         # run the test suite (vitest)
```

## Building

```bash
npm run build          # compile
npm run dist:mac       # build a macOS .dmg
npm run dist:linux     # build a Linux AppImage
npm run dist:win       # build a Windows .exe
```

## Releasing

Releases are cut from `master`. Either use the button:

1. Go to **Actions → Release → Run workflow** (on `master`).
2. Choose `bump`: `patch` (default), `minor`, or `major`. Choose `current` to
   tag the version already in `package.json` (use this for the first release,
   v0.7.0).

or tag by hand: `npm version <bump> && git push --follow-tags`.

The button pushes the bump commit and the tag, then dispatches the Build
workflow at the tag (pushes made with `GITHUB_TOKEN` do not trigger workflows).
If the tag was pushed but the build did not start, run **Actions → Build → Run
workflow** and pick the tag.

Pushing a `v*` tag makes CI (`build.yml`):

1. Fails early if the tag does not match the `package.json` version.
2. Builds Windows, Linux and a universal macOS DMG
   (`second-look-<version>-universal.dmg`). The DMG is signed and notarized
   on tags only; other builds are unsigned.
3. Creates the GitHub Release with the `.exe`, `.AppImage`, `.deb` and `.dmg`.
   A tag containing `-` (for example `v0.8.0-rc.1`) is marked a prerelease and
   stops here.
4. For normal releases: verifies the DMG (stapler, codesign, Gatekeeper),
   updates `Casks/second-look.rb` in `brucevanhorn2/homebrew-tap`, and
   smoke-tests `brew install`, launch and uninstall.

To confirm a release worked: the **Actions** tab shows the Build run for the tag
with every job green, the GitHub Release lists four files, and
`brucevanhorn2/homebrew-tap` has a "Brew cask update for second-look version
vX.Y.Z" commit. Then, on a Mac, `brew update && brew upgrade --cask second-look`
(or a fresh `brew install`).

### If a release fails

- **Before the Release is created** (tag mismatch, signing, notarization):
  nothing was published. Fix the problem on `master`, delete the tag
  (`git push --delete origin vX.Y.Z && git tag -d vX.Y.Z`), and release again.
- **After the Release, before the tap update** (`verify-dmg` failed): the tap is
  untouched. Delete the GitHub Release and the tag
  (`gh release delete vX.Y.Z --cleanup-tag`), fix, and release again.
- **`update-cask` failed** (usually an expired or wrong `HOMEBREW_TAP_TOKEN`):
  fix the secret, then **Re-run failed jobs** on that Build run. Re-running is
  safe: an unchanged cask makes no commit.
- **`smoke-test` failed:** the tap already points at the new version. Fix
  forward with a new patch release, or revert the tap commit by hand.
- **The button pushed the tag but no Build started:** run **Actions → Build →
  Run workflow** and pick the tag.

### Credentials (one-time setup, and renewal)

All release secrets live in the `release` **environment** (Settings →
Environments), which only `v*` tags can use. PR and branch builds can't read
them. None are stored at repo level. Set or replace one with:

```bash
gh secret set NAME --env release --repo brucevanhorn2/second-look
# for the certificate, pipe the file in base64-encoded:
base64 -w0 devid.p12 | gh secret set CSC_LINK --env release --repo brucevanhorn2/second-look
```

| Secret | What it is | Expires / renew |
|---|---|---|
| `CSC_LINK` | Base64 of the Developer ID Application `.p12` (private key + certificate + Apple's `DeveloperIDG2CA` intermediate) | The certificate is valid for 5 years. Make a new one as below |
| `CSC_KEY_PASSWORD` | The `.p12` export password | Changes with a new `.p12` |
| `APPLE_ID` | Apple ID email for the developer account | — |
| `APPLE_APP_SPECIFIC_PASSWORD` | From account.apple.com → Sign-In and Security → App-Specific Passwords | Revoked if you change your Apple ID password |
| `APPLE_TEAM_ID` | 10-character Team ID (developer.apple.com → Membership details) | — |
| `HOMEBREW_TAP_TOKEN` | Fine-grained PAT: only `brucevanhorn2/homebrew-tap`, **Contents: Read and write** | Whatever expiry you chose. When it lapses, `update-cask` fails |

Keep the originals (the `.p12`, its password, the token) in a password manager.
GitHub secrets can't be read back.

**Making the Developer ID certificate** (works on Linux, no Mac needed; only
the Apple Developer account holder can do it):

```bash
openssl genrsa -out devid.key 2048
openssl req -new -key devid.key -out devid.csr \
  -subj "/emailAddress=YOUR_APPLE_ID/CN=Your Name/C=US"
# developer.apple.com → Certificates → + → Developer ID Application (G2 Sub-CA)
# → upload devid.csr → download developerID_application.cer
curl -fsSLO https://www.apple.com/certificateauthority/DeveloperIDG2CA.cer
openssl x509 -inform DER -in developerID_application.cer -out devid.pem
openssl x509 -inform DER -in DeveloperIDG2CA.cer -out g2ca.pem
openssl pkcs12 -export -legacy -inkey devid.key -in devid.pem -certfile g2ca.pem \
  -name "Developer ID Application" -out devid.p12
```

`-legacy` is needed because the macOS keychain can't import OpenSSL 3's default
`.p12` encryption. When replacing a certificate, let the old one expire rather
than revoking it. Revoking can make Gatekeeper refuse older downloads signed with
it. Only revoke if the private key leaked.

### Building locally

Release DMGs are universal (Intel + Apple Silicon), signed with a Developer ID
Application certificate, and notarized by Apple so Gatekeeper opens them without
any right-click workaround.

One-time setup:

1. Install a **Developer ID Application** certificate in your login keychain.
   electron-builder discovers the signing identity automatically.
2. Create an app-specific password at [appleid.apple.com](https://appleid.apple.com).
3. Export the notarization credentials in your shell:

   ```bash
   export APPLE_ID="you@example.com"
   export APPLE_APP_SPECIFIC_PASSWORD="xxxx-xxxx-xxxx-xxxx"
   export APPLE_TEAM_ID="ABCDE12345"
   ```

Then build with `npm run dist:mac`. The signed, notarized DMG lands in `release/`.

In CI, supply the certificate with `CSC_LINK` (base64-encoded `.p12`) and
`CSC_KEY_PASSWORD` instead of a keychain, along with the three `APPLE_*`
variables above.

For a local build without signing or notarization (electron-builder packages
`out/` and does not compile, so build first):

```bash
npm run build
npx electron-builder --mac -c.mac.identity=null -c.mac.notarize=false
```

An unsigned build is blocked by Gatekeeper on first launch; right-click the app
and choose **Open** to run it.

Second Look shells out to the system `git`, so Git or the Xcode Command Line
Tools must be installed.

## Roadmap

- Configurable baseline (compare against an arbitrary branch or ref)
  ([#13](https://github.com/brucevanhorn2/second-look/issues/13)).

## Status

MVP in development. See
[`docs/superpowers/specs/2026-07-08-viewmaster-design.md`](docs/superpowers/specs/2026-07-08-viewmaster-design.md)
for the full design.
