# Clear the cross-spawn advisory (issue #65) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the locked `cross-spawn` from 7.0.6 to a patched 7.x (7.1.2) so `npm audit` no longer reports GHSA-ghv9-86vm-4v8m, GHSA-w3gc-668g-rf8f or GHSA-m6qr-m48x-3xhh.

**Architecture:** Lockfile-only change. Both consumers' declared ranges (`^7.0.6`, `^7.0.1`) already allow 7.1.2, so `npm update cross-spawn` re-resolves it without touching `package.json` or adding `overrides`.

**Tech Stack:** npm 11.21.3 / Node 24.24.0 (via nvm), electron-builder 26.x, vitest, electron-vite.

**Spec:** `docs/superpowers/specs/2026-12-09-cross-spawn-advisory-design.md`

## Global Constraints

- Use Node 24.24.0 / npm 11.21.3: start every shell with `source ~/.nvm/nvm.sh && nvm use 24`. Older npm (11.6.x) rewrites unrelated `libc`/`peer` fields in the lockfile.
- `package.json` must not change. No `overrides` entry.
- Do not use `cross-spawn@8` (ESM-only; consumers `require()` it).
- Other `npm audit` findings are out of scope.

## Review Focus

- Unrelated lockfile churn: the diff to `package-lock.json` should touch only the `node_modules/cross-spawn` entry (version/resolved/integrity). Anything else must be reverted.
- A second, nested `cross-spawn` copy still at <7.1.1 (e.g. under some package's own `node_modules`): `npm ls cross-spawn --all` must show no version below 7.1.1.
- Packaging regression: electron-builder spawns tools through `cross-spawn`, so `npm run dist:linux` must still produce an artifact in `dist/`.

---

### Task 1: Bump cross-spawn in the lockfile and verify

**Files:**
- Modify: `package-lock.json` (the `node_modules/cross-spawn` entry only)

**Interfaces:**
- Consumes: nothing.
- Produces: nothing other tasks use.

- [ ] **Step 1: Install dependencies in the worktree**

Run: `source ~/.nvm/nvm.sh && nvm use 24 && npm ci`
Expected: completes; `git status --porcelain` is empty afterwards.

- [ ] **Step 2: Confirm the advisory is present (the failing check)**

Run: `npm audit --json | node -e 'const a=JSON.parse(require("fs").readFileSync(0));console.log(a.vulnerabilities["cross-spawn"]?.severity ?? "absent")'`
Expected: `critical`

- [ ] **Step 3: Update cross-spawn**

Run: `npm update cross-spawn`

- [ ] **Step 4: Check the diff is limited**

Run: `git diff --stat && git diff package-lock.json`
Expected: only `package-lock.json` changed, and only the `node_modules/cross-spawn` block (`version` → `7.1.2`, plus its `resolved`/`integrity`). If other entries changed, revert those hunks (keep only the cross-spawn block), then run `npm install` and confirm `git diff` is unchanged by it. Do not `npm install cross-spawn@...` — that would add a direct dependency to `package.json`.

- [ ] **Step 5: Verify the advisory is gone**

Run: `npm ls cross-spawn --all` — expected: every `cross-spawn` is `7.1.2` (≥7.1.1).
Run the Step 2 command again — expected: `absent`.

- [ ] **Step 6: Verify tests, build and packaging**

Run: `npm test` — expected: all test files pass (611+ tests, a few skipped).
Run: `npm run build` — expected: ends with `✓ built in`.
Run: `npm run dist:linux` — expected: exits 0 and writes an artifact (AppImage/deb or similar) under `dist/`. If it fails for a reason unrelated to `cross-spawn` (missing system packaging tool), confirm the same failure happens on the unmodified lockfile (`git stash`, rerun, `git stash pop`) and note it in the commit body rather than blocking.

- [ ] **Step 7: Commit**

```bash
git add package-lock.json
git commit -m "fix(deps): bump cross-spawn to 7.1.2 for GHSA-ghv9-86vm-4v8m (#65)"
```
