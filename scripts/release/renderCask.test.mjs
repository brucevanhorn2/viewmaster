import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { renderCask } from './renderCask.mjs'

const tpl = readFileSync(new URL('../../packaging/homebrew/second-look.rb', import.meta.url), 'utf8')
const sha = 'a'.repeat(64)

describe('renderCask', () => {
  it('renders the template', () => {
    const out = renderCask(tpl, { version: '0.7.0', sha256: sha })
    expect(out).toContain('version "0.7.0"')
    expect(out).toContain(`sha256 "${sha}"`)
    expect(out).toContain(
      'url "https://github.com/brucevanhorn2/second-look/releases/download/v#{version}/second-look-#{version}-universal.dmg"'
    )
    expect(out).toContain('app "Second Look.app"')
    expect(out).toContain('~/Library/Application Support/Second Look')
    expect(out).toContain('~/Library/Application Support/View Master')
    expect(out).not.toMatch(/\{\{/)
  })
  it('is deterministic', () => {
    const a = renderCask(tpl, { version: '0.7.0', sha256: sha })
    expect(renderCask(tpl, { version: '0.7.0', sha256: sha })).toBe(a)
  })
  it('rejects malformed input', () => {
    expect(() => renderCask(tpl, { version: 'v0.7.0', sha256: sha })).toThrow()
    expect(() => renderCask(tpl, { version: '0.8.0-rc.1', sha256: sha })).toThrow()
    expect(() => renderCask(tpl, { version: '0.7.0', sha256: 'XYZ' })).toThrow()
    expect(() => renderCask('{{OTHER}}', { version: '0.7.0', sha256: sha })).toThrow()
  })
})
