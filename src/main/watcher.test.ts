import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { shouldIgnore, watchRepo } from './watcher'

const root = join('/', 'repo')
const p = (rel: string): string => join(root, rel)

describe('shouldIgnore', () => {
  it('ignores node_modules', () => {
    expect(shouldIgnore(root, p('node_modules/react/index.js'))).toBe(true)
    expect(shouldIgnore(root, p('packages/app/node_modules/x.js'))).toBe(true)
  })

  it('watches regular project files', () => {
    expect(shouldIgnore(root, p('src/app.ts'))).toBe(false)
    expect(shouldIgnore(root, p('README.md'))).toBe(false)
  })

  it('watches the git refs that signal commits/stages/branch switches', () => {
    expect(shouldIgnore(root, p('.git'))).toBe(false)
    expect(shouldIgnore(root, p('.git/HEAD'))).toBe(false)
    expect(shouldIgnore(root, p('.git/index'))).toBe(false)
    expect(shouldIgnore(root, p('.git/refs/heads/main'))).toBe(false)
  })

  it('ignores noisy .git internals', () => {
    expect(shouldIgnore(root, p('.git/objects/ab/cdef123'))).toBe(true)
    expect(shouldIgnore(root, p('.git/hooks/pre-commit.sample'))).toBe(true)
    expect(shouldIgnore(root, p('.git/logs/HEAD'))).toBe(true)
  })
})

describe('watchRepo', () => {
  let dir: string
  const watchers: Array<{ close: () => void }> = []

  afterEach(() => {
    while (watchers.length) watchers.pop()!.close()
    if (dir) rmSync(dir, { recursive: true, force: true })
  })

  const nextEvent = (): Promise<string | null> =>
    new Promise((resolve, reject) => {
      const w = watchRepo(dir, resolve)
      watchers.push(w)
      setTimeout(() => reject(new Error('no event within timeout')), 3000)
    })

  it('emits the relative path of a changed file', async () => {
    dir = mkdtempSync(join(tmpdir(), 'vm-watch-'))
    const done = nextEvent()
    setTimeout(() => writeFileSync(join(dir, 'README.md'), 'hello'), 100)
    await expect(done).resolves.toBe('README.md')
  })

  it('does not emit for node_modules churn', async () => {
    dir = mkdtempSync(join(tmpdir(), 'vm-watch-'))
    mkdirSync(join(dir, 'node_modules'), { recursive: true })
    let fired = false
    const w = watchRepo(dir, () => {
      fired = true
    })
    watchers.push(w)
    writeFileSync(join(dir, 'node_modules', 'junk.js'), 'x')
    await new Promise((r) => setTimeout(r, 800))
    expect(fired).toBe(false)
  })
})
