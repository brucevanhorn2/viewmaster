# Release pipeline through Homebrew (issue #12) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** CI builds a universal macOS DMG, signs and notarizes it on `v*` tags, publishes all platforms to a GitHub Release, verifies the DMG, writes `Casks/second-look.rb` in `brucevanhorn2/homebrew-tap`, smoke-tests the install, and offers a "Release" button that bumps the version and starts all of it.

**Architecture:** Two small, unit-tested Node helpers (tag/version guard, cask renderer) plus a cask template are the only code; everything else is GitHub Actions YAML in `.github/workflows/build.yml` (extended) and a new `.github/workflows/release.yml`. Signing and tap secrets live only in the `release` environment (allowed for `v*` tags only).

**Tech Stack:** GitHub Actions, electron-builder 26, Electron 43, Node 24 (ESM `.mjs` helpers), vitest, Homebrew.

**Spec:** `docs/superpowers/specs/2026-12-16-release-pipeline-homebrew-design.md`

## Global Constraints

- Use Node 24.24 / npm 11.21 locally: start shells with `source ~/.nvm/nvm.sh && nvm use 24`.
- Secrets `CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`, `HOMEBREW_TAP_TOKEN` exist **only** in the `release` environment (deployment policy: tags `v*`). Only jobs that run on a `v*` tag ref may declare `environment: release`. No repo-level secrets.
- DMG asset name: `second-look-${version}-universal.dmg`.
- Cask path in the tap: `Casks/second-look.rb`. Never read-modify-write or `git add` any other path in the tap (it also holds GoReleaser's `Casks/auphanim.rb`).
- Tap commit message: `Brew cask update for second-look version vX.Y.Z`.
- Cask URL: `https://github.com/brucevanhorn2/second-look/releases/download/v#{version}/second-look-#{version}-universal.dmg`.
- Prerelease = tag contains `-` (e.g. `v0.8.0-rc.1`): GitHub Release gets `--prerelease`; verify, cask and smoke-test jobs are skipped.
- On a `v*` tag, fail before building if tag-without-`v` ≠ `package.json` `version`.
- Never push tags or start releases from the agent; the owner does that after merge.

## Review Focus

- Re-running the release (or just the cask job) for a version already in the tap: must be a no-op, with no empty commit. Covered by `renderCask` determinism test (Task 1) + the "skip commit if unchanged" step (Task 3).
- Tag/version mismatch (`v0.7.1` tag, `package.json` says `0.7.0`): fails fast, before signing. Covered by `checkTagVersion` tests (Task 1).
- Prerelease tag: no cask change, Release marked prerelease. Covered by `isPrerelease` tests (Task 1) + job `if:` guards (Task 3).
- Release button started from a non-`master` branch, or for a version whose tag already exists: fails before pushing anything (Task 4 guard steps).
- A malformed sha256/version reaching the tap: `renderCask` throws (Task 1 tests), so the cask job fails instead of committing garbage.

---

### Task 1: Release helpers (tag guard + cask renderer) and cask template

**Files:**
- Create: `scripts/release/version.mjs`, `scripts/release/version.test.mjs`
- Create: `scripts/release/renderCask.mjs`, `scripts/release/renderCask.test.mjs`
- Create: `packaging/homebrew/second-look.rb`
- Modify: `vitest.config.ts` (add `'scripts/**/*.test.mjs'` to `test.include`)
- Modify: `electron-builder.yml` (`mac.artifactName`, `mac.minimumSystemVersion`)

**Interfaces:**
- Produces:
  - `isPrerelease(tag: string): boolean` — true iff the tag contains `-`.
  - `checkTagVersion(tag: string, pkgVersion: string): void` — throws `Error` with a message naming both values if `tag` isn't `v` + `pkgVersion`.
  - CLI: `node scripts/release/version.mjs check <tag>` (reads `package.json`, exit 1 with the error on mismatch); `node scripts/release/version.mjs prerelease <tag>` (prints `true`/`false`).
  - `renderCask(template: string, { version: string, sha256: string }): string` — replaces `{{VERSION}}` and `{{SHA256}}`; throws if `version` isn't `MAJOR.MINOR.PATCH` (no prerelease/`v`), if `sha256` isn't 64 lowercase hex chars, or if any `{{…}}` remains.
  - CLI: `node scripts/release/renderCask.mjs <version> <sha256>` prints the rendered `packaging/homebrew/second-look.rb` to stdout.

- [ ] **Step 1: Write failing tests**

`version.test.mjs`:
```js
expect(isPrerelease('v0.8.0-rc.1')).toBe(true)
expect(isPrerelease('v0.8.0')).toBe(false)
expect(() => checkTagVersion('v0.7.0', '0.7.0')).not.toThrow()
expect(() => checkTagVersion('v0.7.1', '0.7.0')).toThrow(/v0\.7\.1.*0\.7\.0/)
expect(() => checkTagVersion('0.7.0', '0.7.0')).toThrow()
```
`renderCask.test.mjs` (read the real template from `packaging/homebrew/second-look.rb`):
```js
const sha = 'a'.repeat(64)
const out = renderCask(tpl, { version: '0.7.0', sha256: sha })
expect(out).toContain('version "0.7.0"')
expect(out).toContain(`sha256 "${sha}"`)
expect(out).toContain('url "https://github.com/brucevanhorn2/second-look/releases/download/v#{version}/second-look-#{version}-universal.dmg"')
expect(out).toContain('app "Second Look.app"')
expect(out).toContain('~/Library/Application Support/Second Look')
expect(out).toContain('~/Library/Application Support/View Master')
expect(out).not.toMatch(/\{\{/)
expect(renderCask(tpl, { version: '0.7.0', sha256: sha })).toBe(out) // deterministic
expect(() => renderCask(tpl, { version: 'v0.7.0', sha256: sha })).toThrow()
expect(() => renderCask(tpl, { version: '0.8.0-rc.1', sha256: sha })).toThrow()
expect(() => renderCask(tpl, { version: '0.7.0', sha256: 'XYZ' })).toThrow()
expect(() => renderCask('{{OTHER}}', { version: '0.7.0', sha256: sha })).toThrow()
```

- [ ] **Step 2: Run to verify they fail** — `npx vitest run scripts/release` → FAIL (modules missing). Add the include glob first so vitest finds them.

- [ ] **Step 3: Implement** the two modules (ESM, no dependencies) and the template. Template stanzas, in Homebrew's required order: `version "{{VERSION}}"`, `sha256 "{{SHA256}}"`, `url` (Global Constraints), `name "Second Look"`, `desc` (≤80 chars, no leading article, from package.json's description, e.g. `"Read-only viewer for markdown, images, PDFs and branch diffs"`), `homepage "https://github.com/brucevanhorn2/second-look"`, `livecheck do url :url; strategy :github_latest end`, `depends_on macos: ">= :<codename>"` (Electron 43's minimum macOS — look it up in Electron's release notes/README and set the same value as `mac.minimumSystemVersion`), `app "Second Look.app"`, `zap trash: [...]` covering `~/Library/Application Support/Second Look`, `~/Library/Application Support/View Master`, `~/Library/Preferences/com.vanhorn.secondlook.plist`, `~/Library/Saved Application State/com.vanhorn.secondlook.savedState`, `~/Library/Logs/Second Look`.
  In `electron-builder.yml` under `mac:` add `artifactName: second-look-${version}-${arch}.dmg` (universal build yields `-universal`) and `minimumSystemVersion` as above.

- [ ] **Step 4: Run** `npm test` → all pass (existing 611 + new).

- [ ] **Step 5: Commit** — `feat(release): tag guard, cask renderer and Homebrew cask template (#12)`

---

### Task 2: macOS in the build matrix, tag-only signing, version guard

**Files:**
- Modify: `.github/workflows/build.yml`

**Interfaces:**
- Consumes: `scripts/release/version.mjs check|prerelease`, `scripts/release/renderCask.mjs` (Task 1).
- Produces: on every run, an artifact `second-look-macos-latest` containing `release/*.dmg`; on `v*` tag runs that DMG is signed + notarized. Later jobs (Task 3) rely on the existing `release` job attaching it.

- [ ] **Step 1: Matrix entry** `{ name: macOS, os: macos-latest, script: dist:mac }`.
- [ ] **Step 2: Version guard** — first step after `npm ci`, only `if: startsWith(github.ref, 'refs/tags/v')`: `node scripts/release/version.mjs check "$GITHUB_REF_NAME"`.
- [ ] **Step 3: Signing only on tags.** Give the build job `environment: ${{ matrix.name == 'macOS' && startsWith(github.ref, 'refs/tags/v') && 'release' || '' }}` (confirm an empty string means "no environment" in current Actions docs; if not, split the signed macOS build into its own tag-only job). On that path pass `CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` as env to the dist step. On every other macOS run, build with `npm run build && npx electron-builder --mac -c.mac.identity=null -c.mac.notarize=false --publish never` and set `CSC_IDENTITY_AUTO_DISCOVERY: false`.
- [ ] **Step 4: Template lint on macOS (all events):** `node scripts/release/renderCask.mjs 0.0.0 $(printf 0%.0s {1..64}) > /tmp/second-look.rb && brew style /tmp/second-look.rb`.
- [ ] **Step 5: Artifacts** — add `release/*.dmg` to the upload `path`.
- [ ] **Step 6: Release job** — pass `--prerelease` to `gh release create` when `node scripts/release/version.mjs prerelease "$GITHUB_REF_NAME"` prints `true` (needs a checkout step, or inline `[[ "$GITHUB_REF_NAME" == *-* ]]`).
- [ ] **Step 7: Verify** — run `actionlint` on the workflows (download the binary into the scratchpad: `bash <(curl -fsSL https://raw.githubusercontent.com/rhysd/actionlint/main/scripts/download-actionlint.bash)`) → no errors. Push is the owner's job; the PR's CI run will prove the unsigned macOS build + `brew style`.
- [ ] **Step 8: Commit** — `ci: build macOS DMG; sign and notarize only on v* tags (#12)`

---

### Task 3: Verify DMG → update cask → smoke test

**Files:**
- Modify: `.github/workflows/build.yml`

**Interfaces:**
- Consumes: the GitHub Release created by the `release` job; `renderCask.mjs` CLI (Task 1); `HOMEBREW_TAP_TOKEN` (env `release`).

All three jobs: `if: startsWith(github.ref, 'refs/tags/v') && !contains(github.ref_name, '-')`, chained with `needs:` in this order.

- [ ] **Step 1: `verify-dmg`** (`macos-latest`, `needs: release`, `permissions: contents: read`): `gh release download "$GITHUB_REF_NAME" -p '*.dmg'`; `xcrun stapler validate <dmg>`; `hdiutil attach -nobrowse -readonly`; `codesign --verify --deep --strict --verbose=2 "<mount>/Second Look.app"`; `spctl -a -vv -t exec "<mount>/Second Look.app"` must print `source=Notarized Developer ID` (grep it); detach.
- [ ] **Step 2: `update-cask`** (`ubuntu-latest`, `needs: verify-dmg`, `environment: release`, `permissions: contents: read`): checkout this repo; download the DMG; `sha256sum`; `node scripts/release/renderCask.mjs "${GITHUB_REF_NAME#v}" "$SHA"`; `git clone https://x-access-token:${HOMEBREW_TAP_TOKEN}@github.com/brucevanhorn2/homebrew-tap.git`; write `Casks/second-look.rb`; if `git diff --quiet -- Casks/second-look.rb` and the file was already tracked → print "cask already up to date" and exit 0; else `git add Casks/second-look.rb` (only that path), commit as `github-actions[bot]` with the Global Constraints message, push.
- [ ] **Step 3: `smoke-test`** (`macos-latest`, `needs: update-cask`): `brew tap brucevanhorn2/tap`; `brew audit --cask --strict --online brucevanhorn2/tap/second-look`; `brew install --cask brucevanhorn2/tap/second-look`; `spctl -a -vv -t exec "/Applications/Second Look.app"` contains `Notarized Developer ID`; `open -a "Second Look"`, wait ~10s, `pgrep -f "Second Look.app/Contents/MacOS"` succeeds; `osascript -e 'quit app "Second Look"'` (fallback `pkill`); `brew uninstall --zap --cask brucevanhorn2/tap/second-look`.
- [ ] **Step 4: Verify** — `actionlint` clean.
- [ ] **Step 5: Commit** — `ci: verify notarized DMG, update Homebrew cask, smoke-test install (#12)`

---

### Task 4: Release button

**Files:**
- Create: `.github/workflows/release.yml`

- [ ] **Step 1: Workflow** `name: Release`, `on: workflow_dispatch` with input `bump` (type `choice`, options `patch`, `minor`, `major`, `current`, default `patch`). One job on `ubuntu-latest`, `permissions: { contents: write, actions: write }`.
- [ ] **Step 2: Guards** — fail unless `github.ref == 'refs/heads/master'`; checkout with `fetch-depth: 0` and `fetch-tags: true`; setup-node 24.
- [ ] **Step 3: Bump/tag** — `git config user.name "github-actions[bot]"`, `user.email "41898282+github-actions[bot]@users.noreply.github.com"`. If `bump != current`: `npm version "$BUMP" -m "release: v%s"` (creates commit + tag; npm fails if the tag exists). If `current`: `V=v$(node -p "require('./package.json').version")`; fail if `git rev-parse -q --verify "refs/tags/$V"`; `git tag "$V"`. Capture the tag in `$GITHUB_OUTPUT`.
- [ ] **Step 4: Push and dispatch** — `git push origin HEAD:master` (only when bumped) and `git push origin "$TAG"` with the default `GITHUB_TOKEN`; then `gh workflow run build.yml --ref "$TAG"` with `GH_TOKEN: ${{ github.token }}`. Add a comment explaining why the dispatch is needed (GITHUB_TOKEN pushes don't trigger workflows; `workflow_dispatch` is the exception; dispatching at the tag makes `github.ref` the tag so the `release` environment policy passes).
- [ ] **Step 5: Verify** — `actionlint` clean; `build.yml` still has `workflow_dispatch:` in its `on:`.
- [ ] **Step 6: Commit** — `ci: add Release button that bumps, tags and starts the build (#12)`

---

### Task 5: Docs

**Files:**
- Modify: `README.md`, `website/index.html`

- [ ] **Step 1: README** — add an **Install** section near the top: `brew install --cask brucevanhorn2/tap/second-look` (and `brew tap brucevanhorn2/tap` + `brew install second-look`), plus "other platforms: download from the latest GitHub Release". Rewrite **Releasing (macOS)** into **Releasing**: Actions → Release → Run workflow (choose bump; `current` for the first release), or by hand `npm version <bump> && git push --follow-tags`; what CI then does (sign/notarize on tags only, Release, verify, cask, smoke test); secrets live in the `release` environment (tags `v*` only). Keep the local signing/unsigned-build instructions.
- [ ] **Step 2: Website** — show the Homebrew command next to the existing GitHub call-to-action in `website/index.html`, styled with existing classes.
- [ ] **Step 3: Verify** — `npm test` and `npm run build` still pass.
- [ ] **Step 4: Commit** — `docs: Homebrew install and release instructions (#12)`
