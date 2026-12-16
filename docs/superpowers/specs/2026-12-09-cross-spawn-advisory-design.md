# Clear the cross-spawn advisory (issue #65) — design

**Status:** approved 2026-12-09. Small change.

## Intent
`npm audit` reports a critical advisory (GHSA-ghv9-86vm-4v8m) and two high ones
(GHSA-w3gc-668g-rf8f, GHSA-m6qr-m48x-3xhh) against `cross-spawn@7.0.6`. All are
Windows-only command/argument injection. Clear them without breaking the build
or packaging.

## Findings
- `cross-spawn` is transitive and build-time only: `electron-builder` →
  `builder-util` (`^7.0.6`) and `app-builder-lib` → `@electron/rebuild` →
  `@malept/cross-spawn-promise` (`^7.0.1`). All resolve to one deduped copy.
- Latest `electron-builder` (26.18.0) still declares `cross-spawn@^7.0.6`, so
  upgrading it does not, by itself, fix anything.
- Patched versions start at 7.1.1; 7.1.2 is the latest 7.x and is inside both
  declared ranges. The lockfile is simply pinned to a stale 7.0.6.
- `cross-spawn@8.0.0` is ESM-only and needs Node ≥22.13; these consumers
  `require()` it, so forcing 8.x would break them.

## Approaches
1. **Lockfile-only bump (chosen):** `npm update cross-spawn` → 7.1.2. No
   `package.json` change, nothing to remove later.
2. `overrides` entry pinning `cross-spawn`: works, but unnecessary since the
   ranges already allow a fixed version, and it lingers after upstream moves on.
3. Upgrade `electron-builder`: doesn't move `cross-spawn` on its own.

## Design
- Run `npm update cross-spawn` (npm 11.21+, Node 24.24). Only
  `package-lock.json` should change, and only the `cross-spawn` entry (plus any
  integrity/resolved fields for it).
- Verify: `npm ls cross-spawn` shows only ≥7.1.1; `npm audit` no longer lists
  `cross-spawn`; `npm test` and `npm run build` pass; `npm run dist:linux`
  still produces a package.

## Non-goals
The other 31 `npm audit` findings.

## Left to the builder
If `npm update` drags in unrelated lockfile changes, revert those and keep the
diff limited to `cross-spawn`.
