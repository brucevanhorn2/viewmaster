import { describe, it, expect } from 'vitest'
import { join } from 'path'
import { repoId, pathHash, historyPaths } from './paths'

describe('history paths', () => {
  it('repoId is deterministic and 16 hex chars', () => {
    const a = repoId('/Users/x/repo')
    expect(a).toMatch(/^[0-9a-f]{16}$/)
    expect(repoId('/Users/x/repo')).toBe(a)
    expect(repoId('/Users/x/other')).not.toBe(a)
  })

  it('pathHash is deterministic per relPath', () => {
    expect(pathHash('src/app.ts')).toBe(pathHash('src/app.ts'))
    expect(pathHash('src/app.ts')).not.toBe(pathHash('src/other.ts'))
  })

  it('lays out dirs under baseDir/history/<repoId>', () => {
    const p = historyPaths('/base', '/Users/x/repo')
    const id = repoId('/Users/x/repo')
    const repoDir = join('/base', 'history', id)
    expect(p.repoDir).toBe(repoDir)
    expect(p.objectsDir).toBe(join(repoDir, 'objects'))
    expect(p.logsDir).toBe(join(repoDir, 'logs'))
    expect(p.stateFile).toBe(join(repoDir, 'state.json'))
    expect(p.logFile('src/app.ts')).toBe(join(repoDir, 'logs', `${pathHash('src/app.ts')}.jsonl`))
  })
})
