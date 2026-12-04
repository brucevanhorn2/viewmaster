import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, rm, writeFile, chmod } from 'fs/promises'
import { tmpdir } from 'os'
import { join, dirname } from 'path'
import { browseFiles, listFolderTree, listGitTree, overlayStatus, toUnchangedFiles } from './browse'
import { makeRepo, type TestRepo } from '../git/testRepo'
import type { BaselineKind } from '@shared/types'

let dir: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'secondlook-folder-'))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

async function write(rel: string, content = ''): Promise<void> {
  const abs = join(dir, rel)
  await mkdir(dirname(abs), { recursive: true })
  await writeFile(abs, content)
}

describe('listFolderTree', () => {
  it('lists every file when there is no .gitignore', async () => {
    await write('a.md', 'a')
    await write('sub/b.md', 'b')

    expect(await listFolderTree(dir)).toEqual(['a.md', 'sub/b.md'])
  })

  it('excludes files matching a root .gitignore pattern', async () => {
    await write('.gitignore', '*.log\n')
    await write('keep.md', 'k')
    await write('debug.log', 'd')

    expect(await listFolderTree(dir)).toEqual(['.gitignore', 'keep.md'])
  })

  it('excludes an entire directory matched by a trailing-slash pattern', async () => {
    await write('.gitignore', 'node_modules/\n')
    await write('node_modules/pkg/index.js', 'x')
    await write('src/app.ts', 'y')

    expect(await listFolderTree(dir)).toEqual(['.gitignore', 'src/app.ts'])
  })

  it('always excludes .git even without a .gitignore', async () => {
    await write('.git/HEAD', 'ref: refs/heads/main')
    await write('README.md', 'r')

    expect(await listFolderTree(dir)).toEqual(['README.md'])
  })

  it('sorts results by path', async () => {
    await write('zebra.txt', 'z')
    await write('alpha.txt', 'a')
    await write('mid/beta.txt', 'b')

    expect(await listFolderTree(dir)).toEqual(['alpha.txt', 'mid/beta.txt', 'zebra.txt'])
  })

  it('throws an error when the root directory does not exist', async () => {
    const nonexistent = join(tmpdir(), 'nonexistent-folder-' + Math.random())
    await expect(listFolderTree(nonexistent)).rejects.toThrow()
  })

  // chmod can't revoke directory access on Windows.
  it.skipIf(process.platform === 'win32')('skips an unreadable subdirectory instead of failing the whole listing', async () => {
    await write('readable.md', 'r')
    await mkdir(join(dir, 'locked'))
    await writeFile(join(dir, 'locked', 'secret.md'), 's')
    await chmod(join(dir, 'locked'), 0o000)

    try {
      expect(await listFolderTree(dir)).toEqual(['readable.md'])
    } finally {
      // Restore permissions so the temp dir can be cleaned up in afterEach.
      await chmod(join(dir, 'locked'), 0o755)
    }
  })
})

describe('toUnchangedFiles', () => {
  it('maps paths to unchanged ChangedFile entries', () => {
    expect(toUnchangedFiles('/vault', ['a.md', 'sub/b.md'])).toEqual([
      { path: 'a.md', absPath: join('/vault', 'a.md'), status: 'unchanged' },
      { path: 'sub/b.md', absPath: join('/vault', 'sub/b.md'), status: 'unchanged' }
    ])
  })
})

describe('listGitTree', () => {
  let repo: TestRepo

  beforeEach(async () => {
    repo = await makeRepo()
  })

  afterEach(async () => {
    await repo.cleanup()
  })

  it('lists tracked and untracked-non-ignored files, excludes ignored ones', async () => {
    await repo.write('.gitignore', '*.log\n')
    await repo.write('a.txt', 'a')
    await repo.git('add', '.')
    await repo.git('commit', '-m', 'init')
    await repo.write('b.txt', 'b') // untracked
    await repo.write('debug.log', 'd') // untracked + ignored

    expect(await listGitTree(repo.root)).toEqual(['.gitignore', 'a.txt', 'b.txt'])
  })
})

describe('overlayStatus', () => {
  it('keeps the real status for changed paths and marks the rest unchanged', () => {
    const changed = [{ path: 'a.txt', absPath: '/r/a.txt', status: 'modified' as const }]

    expect(overlayStatus('/r', ['b.txt', 'a.txt'], changed)).toEqual([
      { path: 'a.txt', absPath: '/r/a.txt', status: 'modified' },
      { path: 'b.txt', absPath: join('/r', 'b.txt'), status: 'unchanged' }
    ])
  })

  it('appends a changed path absent from allPaths instead of dropping it', () => {
    // A file deleted relative to a custom baseline (issue #13) never
    // appears in a current-HEAD listing like listGitTree's, but is still a
    // real diff entry collectChanges reports -- it must survive the merge.
    const changed = [{ path: 'gone.txt', absPath: '/r/gone.txt', status: 'committed' as const }]

    expect(overlayStatus('/r', ['a.txt'], changed)).toEqual([
      { path: 'a.txt', absPath: join('/r', 'a.txt'), status: 'unchanged' },
      { path: 'gone.txt', absPath: '/r/gone.txt', status: 'committed' }
    ])
  })
})

describe('browseFiles', () => {
  let repo: TestRepo

  beforeEach(async () => {
    repo = await makeRepo()
  })

  afterEach(async () => {
    await repo.cleanup()
  })

  it('composes listGitTree + collectChanges + overlayStatus for a git repo', async () => {
    await repo.write('committed.txt', 'original')
    await repo.write('untouched.txt', 'same')
    await repo.git('add', '.')
    await repo.git('commit', '-m', 'init')
    await repo.write('committed.txt', 'edited') // committed-then-modified
    await repo.write('untracked.txt', 'new') // untracked, not ignored

    const baseline: BaselineKind = { kind: 'working-only', reason: 'no-baseline' }
    const files = await browseFiles(repo.root, baseline)

    expect(files).toEqual([
      { path: 'committed.txt', absPath: join(repo.root, 'committed.txt'), status: 'modified' },
      { path: 'untouched.txt', absPath: join(repo.root, 'untouched.txt'), status: 'unchanged' },
      { path: 'untracked.txt', absPath: join(repo.root, 'untracked.txt'), status: 'untracked' }
    ])
  })

  it('includes a file deleted relative to a custom baseline (regression)', async () => {
    await repo.write('gone.txt', 'still here at v1')
    await repo.write('stays.txt', 'unrelated')
    await repo.git('add', '.')
    await repo.git('commit', '-m', 'v1')
    await repo.git('tag', 'v1')
    await repo.git('rm', 'gone.txt')
    await repo.git('commit', '-m', 'remove gone.txt')

    const files = await browseFiles(repo.root, { kind: 'custom', ref: 'v1' })

    expect(files.map((f) => f.path)).toContain('gone.txt')
    expect(files.find((f) => f.path === 'gone.txt')?.status).toBe('committed')
  })
})
