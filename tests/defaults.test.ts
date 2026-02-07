import { describe, it, expect } from 'vitest'
import ignore from 'ignore'
import { getDefaultBanPatterns, getDefaultExcludePatterns, getDefaultRules } from '../src/defaults.js'
import { Tier } from '../src/types.js'

describe('getDefaultBanPatterns', () => {
  it('includes private key extensions', () => {
    const patterns = getDefaultBanPatterns()
    expect(patterns).toContain('*.pem')
    expect(patterns).toContain('*.key')
    expect(patterns).toContain('*.p12')
    expect(patterns).toContain('*.pfx')
    expect(patterns).toContain('*.jks')
    expect(patterns).toContain('*.keystore')
  })

  it('includes SSH key patterns', () => {
    const patterns = getDefaultBanPatterns()
    expect(patterns).toContain('id_rsa')
    expect(patterns).toContain('id_ed25519')
    expect(patterns).toContain('id_ecdsa')
    expect(patterns).toContain('id_dsa')
  })

  it('matches real key files', () => {
    const ig = ignore()
    ig.add(getDefaultBanPatterns())

    expect(ig.ignores('server.pem')).toBe(true)
    expect(ig.ignores('cert.key')).toBe(true)
    expect(ig.ignores('keystore.p12')).toBe(true)
    expect(ig.ignores('id_rsa')).toBe(true)
    expect(ig.ignores('id_rsa.pub')).toBe(true)
    expect(ig.ignores('id_ed25519')).toBe(true)
  })

  it('does not match normal files', () => {
    const ig = ignore()
    ig.add(getDefaultBanPatterns())

    expect(ig.ignores('readme.md')).toBe(false)
    expect(ig.ignores('index.ts')).toBe(false)
    expect(ig.ignores('package.json')).toBe(false)
  })

  it('returns a copy (immutable)', () => {
    const a = getDefaultBanPatterns()
    const b = getDefaultBanPatterns()
    a.push('custom')
    expect(b).not.toContain('custom')
  })
})

describe('getDefaultExcludePatterns', () => {
  it('includes .ssh and .gnupg', () => {
    const patterns = getDefaultExcludePatterns()
    expect(patterns).toContain('.ssh/')
    expect(patterns).toContain('.gnupg/')
  })

  it('matches files inside .ssh/', () => {
    const ig = ignore()
    ig.add(getDefaultExcludePatterns())

    expect(ig.ignores('.ssh/id_rsa')).toBe(true)
    expect(ig.ignores('.ssh/config')).toBe(true)
    expect(ig.ignores('.gnupg/keys')).toBe(true)
  })
})

describe('getDefaultRules', () => {
  it('returns rules with correct tiers', () => {
    const rules = getDefaultRules()
    const banRules = rules.filter((r) => r.tier === Tier.BAN)
    const excludeRules = rules.filter((r) => r.tier === Tier.EXCLUDE)

    expect(banRules.length).toBeGreaterThan(0)
    expect(excludeRules.length).toBeGreaterThan(0)
  })

  it('all rules have hardcoded:defaults source', () => {
    const rules = getDefaultRules()
    for (const rule of rules) {
      expect(rule.source).toBe('hardcoded:defaults')
    }
  })

  it('no rules are negated', () => {
    const rules = getDefaultRules()
    for (const rule of rules) {
      expect(rule.negated).toBe(false)
    }
  })
})
