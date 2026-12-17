# Release pipeline: signed macOS builds through to a Homebrew cask (issue #12) — design

**Status:** draft for approval, 2026-12-16.

## Intent
Mac users install Second Look with
`brew install --cask brucevanhorn2/tap/second-look` (or `brew install second-look`
after `brew tap brucevanhorn2/tap`). The app opens with no Gatekeeper block, and
every new release updates the cask with no manual step. Homebrew is the end goal;
signing, notarization and real GitHub Releases are the road to it.

## Current state
- `electron-builder.yml` already configures a universal `dmg`, hardened runtime,
  entitlements (`resources/entitlements.mac.plist`) and `notarize: true`.
- `.github/workflows/build.yml` builds Windows and Linux (matrix) on pushes to
  `master`, PRs and `v*` tags, uploads `*.exe`, `*.AppImage`, `*.deb` as
  artifacts, and on `v*` tags a `release` job creates a GitHub Release with them.
  There is no macOS job. No tags or releases exist yet; version is `0.7.0`.
- Repo secrets set: `CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`,
  `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`. `HOMEBREW_TAP_TOKEN` (write
  access to `brucevanhorn2/homebrew-tap` contents) is being added by the owner.
- `brucevanhorn2/homebrew-tap` exists and already holds `Casks/auphanim.rb`,
  written by GoReleaser from another repo (commit message style:
  "Brew cask update for auphanim version v0.3.0").
- The app migrates old "View Master" userData on first launch
  (`src/main/userDataMigration.ts`), so both data folders may exist on a Mac.
- The owner has no Mac of their own; they can test on a work Mac.

## Goals
1. CI builds a universal macOS DMG on every push/PR; on `v*` tags it is signed
   with the Developer ID certificate and notarized (stapled).
2. The GitHub Release for a `v*` tag carries the DMG alongside `.exe`,
   `.AppImage` and `.deb`.
3. After each stable release, CI writes `Casks/second-look.rb` in the tap with the
   new version and the DMG's sha256.
4. After the cask update, CI on a macOS runner proves the cask works: audit,
   install, Gatekeeper assessment, launch, uninstall.
5. README and website show the Homebrew install command.

## Non-goals
- Submitting to the official `homebrew/cask`.
- In-app "update available" notice (issue #70).
- Automatic changelogs / release-please.
- apt, winget, Chocolatey (separate issues).
- In-app auto-update.
- Windows code signing.

## Anti-goals (failure even if it "works")
- Signing secrets reachable from PR code (including fork PRs).
- The cask job ever modifying anything in the tap other than `Casks/second-look.rb`
  (auphanim's cask is GoReleaser's).
- The tap pointing at a DMG that is unsigned, un-notarized, or whose sha256 doesn't
  match the release asset.
- A prerelease tag (e.g. `v0.8.0-rc.1`) moving the stable cask.

## Approaches (for keeping the cask current)
1. **This repo writes the tap after each release — chosen.** A cask template lives
   in this repo; a job after `release` fills in version + sha256 and commits it to
   the tap with `HOMEBREW_TAP_TOKEN`. Immediate, zero per-release work, mirrors how
   GoReleaser already maintains auphanim. Cost: one narrowly scoped token here.
2. Tap-side scheduled `brew livecheck` + `brew bump-cask-pr`. No token in this repo,
   but up to a day late, produces PRs to merge, and must skip auphanim.
3. Hand-edit the cask per release. Simplest, but the manual step the owner wants
   gone.

Owner picked 1.

## Decided parts of the how
- **Secrets live in a GitHub Environment named `release`** (owner decision,
  2026-12-16). Its deployment policy allows only tags matching `v*`. It holds
  `CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`,
  `APPLE_TEAM_ID` and `HOMEBREW_TAP_TOKEN`; the repo-level copies are deleted.
  Only the signed macOS build step's job (on tags) and the cask update job declare
  `environment: release`. PR/branch builds cannot read these secrets at all, even
  if a branch edits the workflow.
- **Signing only on `v*` tags.** PR and `master` builds produce an unsigned DMG
  (`-c.mac.identity=null -c.mac.notarize=false`) with no signing secrets in the
  job's environment. (Deviates from the issue text, which also signed on `master`:
  keeps secrets away from non-release code and avoids notarization waits on every
  merge.)
- **macOS job** joins the existing build matrix on `macos-latest`; its DMG is
  uploaded as an artifact and picked up by the existing `release` job.
- **Stable DMG file name without spaces.** electron-builder's default
  (`Second Look-<version>-universal.dmg`) contains a space, which GitHub rewrites
  to a dot on upload. Set `mac.artifactName` so the asset is
  `second-look-${version}-universal.dmg`, and use that in the cask URL.
- **Cask template** at `packaging/homebrew/second-look.rb` with `version` and
  `sha256` placeholders. Contents: `name "Second Look"`, `desc` from
  `package.json`'s description, `homepage` = repo URL,
  `url "https://github.com/brucevanhorn2/second-look/releases/download/v#{version}/second-look-#{version}-universal.dmg"`,
  `livecheck` using GitHub latest release, `depends_on macos:` matching Electron
  43's minimum macOS, `app "Second Look.app"`, and a `zap trash:` list covering
  `~/Library/Application Support/Second Look`,
  `~/Library/Application Support/View Master`, and the `com.vanhorn.secondlook`
  preferences / saved-state files.
- **Verify before publishing (builder-check call):** a macOS job after `release`
  downloads the release DMG and runs `xcrun stapler validate` on it plus
  `spctl -a -vv` (and `codesign --verify --deep --strict`) on the mounted app. The
  cask update depends on it, so the tap is never written for a DMG that fails.
- **Prereleases (builder-check call):** tags containing `-` create the GitHub
  Release with `--prerelease` and skip the cask and smoke-test jobs.
- **Version guard (builder-check call):** on `v*` tags the build fails early if the
  tag (minus `v`) differs from `package.json`'s `version`, since the cask URL uses
  the tag and the DMG name uses the package version.
- **Cask update job** (`needs:` the verify job, only when the tag has no `-`): download the
  release DMG, compute sha256, render the template, and commit only
  `Casks/second-look.rb` to the tap's default branch with message
  `Brew cask update for second-look version vX.Y.Z`. Re-running for the same
  release is a no-op (no empty commit).
- **Smoke test job** (`needs:` the cask update, `macos-latest`): `brew tap`,
  `brew audit --cask --strict --online` on the tapped cask, `brew install --cask`,
  `spctl -a -vv` on `/Applications/Second Look.app` expecting a notarized Developer
  ID source, launch it and confirm the process is alive after a few seconds, quit,
  `brew uninstall --zap --cask`. If it fails, the run fails and reports it; the tap
  is not rolled back automatically (builder-check call: rollback would mean a
  second write to the tap with awkward first-release and re-run cases).
- **Release button (owner decision, 2026-12-16).** A new workflow
  `.github/workflows/release.yml`, started by hand from the Actions tab
  (`workflow_dispatch`), with one input `bump`: `patch` | `minor` | `major` |
  `current` (default `patch`; `current` releases the version already in
  `package.json` without bumping, for the first `v0.7.0` release). It:
  1. refuses to run unless started on `master`;
  2. runs `npm version <bump>` (skipped for `current`) as `github-actions[bot]`,
     creating the bump commit and the `vX.Y.Z` tag (for `current`, just the tag);
     fails if the tag already exists;
  3. pushes the commit (if any) to `master` and the tag, using the built-in
     `GITHUB_TOKEN` (`permissions: contents: write`);
  4. starts the build with `gh workflow run build.yml --ref vX.Y.Z`
     (`permissions: actions: write`).
  Why step 4: pushes made with `GITHUB_TOKEN` don't trigger other workflows, but
  `workflow_dispatch` events are the documented exception. Dispatching `build.yml`
  at the tag makes `github.ref` the tag, so the existing tag-gated jobs run and the
  `release` environment's `v*`-tag policy is satisfied. No extra token needed, and
  exactly one build runs per release. `master` has no branch protection, so the
  bump commit can be pushed directly.
  Hand-tagging (`npm version …` + `git push --follow-tags`, or `git tag` + push)
  keeps working through the normal tag-push trigger.
- **Knowing you're on the latest release:** for Homebrew users the cask's
  `livecheck` makes `brew outdated --cask` / `brew upgrade` work. An in-app
  update notice is filed separately as issue #70 and is out of scope here.
- **Docs:** README gets an "Install" section (Homebrew command) and its "Releasing
  (macOS)" section describes the tag-driven CI flow; `website/index.html` shows the
  install command. The README's "Releasing" section documents the release button
  and the hand-tag alternative.
- **First release** is `v0.7.0`, started by the owner after merge with the release
  button (`bump: current`) or by hand-tagging (the agent never pushes tags or
  starts releases). The owner then checks on the work Mac.

## Left to the builder
- Exact `depends_on macos:` value (look up Electron 43's minimum macOS).
- Exact zap paths beyond the two Application Support folders.
- How the template is rendered (sed vs. a tiny Node script) and how the tap commit
  is made (git clone with the token vs. the contents API), within the constraints
  above.
- How to express "signed only on tags" in the matrix (env + script switch).

## Verification
- PR build: macOS job produces an unsigned DMG artifact; no `CSC_*`/`APPLE_*` in
  its environment.
- Template: `brew style` passes on a rendered cask (can run on the macOS runner).
- After merge and `v0.7.0` tag: release has 4 assets including
  `second-look-0.7.0-universal.dmg`; tap has `Casks/second-look.rb` at 0.7.0 with
  matching sha256; smoke-test job green; `auphanim.rb` untouched.
- Owner installs on the work Mac with the command above and the app opens.
