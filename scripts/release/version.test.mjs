import { describe, it, expect } from 'vitest'
import { isPrerelease, checkTagVersion } from './version.mjs'

describe('isPrerelease', () => {
  it('is true when the tag contains a dash', () => {
    expect(isPrerelease('v0.8.0-rc.1')).toBe(true)
  })
  it('is false for a plain release tag', () => {
    expect(isPrerelease('v0.8.0')).toBe(false)
  })
})

describe('checkTagVersion', () => {
  it('accepts a matching tag', () => {
    expect(() => checkTagVersion('v0.7.0', '0.7.0')).not.toThrow()
  })
  it('names both values on mismatch', () => {
    expect(() => checkTagVersion('v0.7.1', '0.7.0')).toThrow(/v0\.7\.1.*0\.7\.0/)
  })
  it('rejects a tag without the v prefix', () => {
    expect(() => checkTagVersion('0.7.0', '0.7.0')).toThrow()
  })
})
