import { describe, it, expect } from 'vitest'
import { parseAgentignore, createEmptyConfig, mergeConfigs } from '../src/parser.js'
import { Tier } from '../src/types.js'

describe('parseAgentignore', () => {
  it('parses empty content', () => {
    const config = parseAgentignore('', 'test')
    expect(config.rules).toHaveLength(0)
  })

  it('skips comments and blank lines', () => {
    const content = `
# This is a comment
   # Indented comment

# Another comment
`
    const config = parseAgentignore(content, 'test')
    expect(config.rules).toHaveLength(0)
  })

  it('parses ignore-tier patterns (default)', () => {
    const content = `node_modules/
dist/
*.log`
    const config = parseAgentignore(content, 'test')
    expect(config.rules).toHaveLength(3)
    expect(config.rules[0]).toEqual({
      pattern: 'node_modules/',
      tier: Tier.IGNORE,
      negated: false,
      source: 'test:1',
    })
    expect(config.rules[2].pattern).toBe('*.log')
  })

  it('parses @ban patterns', () => {
    const content = `@ban .env
@ban *.key`
    const config = parseAgentignore(content, 'test')
    expect(config.rules).toHaveLength(2)
    expect(config.rules[0]).toEqual({
      pattern: '.env',
      tier: Tier.BAN,
      negated: false,
      source: 'test:1',
    })
    expect(config.rules[1].tier).toBe(Tier.BAN)
  })

  it('parses @exclude patterns', () => {
    const content = `@exclude .ssh/
@exclude private/`
    const config = parseAgentignore(content, 'test')
    expect(config.rules).toHaveLength(2)
    expect(config.rules[0]).toEqual({
      pattern: '.ssh/',
      tier: Tier.EXCLUDE,
      negated: false,
      source: 'test:1',
    })
  })

  it('parses negation patterns', () => {
    const content = `*.log
!important.log`
    const config = parseAgentignore(content, 'test')
    expect(config.rules).toHaveLength(2)
    expect(config.rules[1]).toEqual({
      pattern: '!important.log',
      tier: Tier.IGNORE,
      negated: true,
      source: 'test:2',
    })
  })

  it('parses negation in ban tier', () => {
    const content = `@ban !safe.key`
    const config = parseAgentignore(content, 'test')
    expect(config.rules[0].negated).toBe(true)
    expect(config.rules[0].tier).toBe(Tier.BAN)
  })

  it('handles mixed tiers', () => {
    const content = `# Security
@ban .env
@exclude .ssh/

# Noise
node_modules/
*.log`
    const config = parseAgentignore(content, 'test')
    expect(config.rules).toHaveLength(4)
    expect(config.rules[0].tier).toBe(Tier.BAN)
    expect(config.rules[1].tier).toBe(Tier.EXCLUDE)
    expect(config.rules[2].tier).toBe(Tier.IGNORE)
    expect(config.rules[3].tier).toBe(Tier.IGNORE)
  })

  it('skips @ban with no pattern', () => {
    const content = `@ban
@exclude`
    const config = parseAgentignore(content, 'test')
    expect(config.rules).toHaveLength(0)
  })

  it('handles CRLF line endings', () => {
    const content = '@ban .env\r\n@exclude .ssh/\r\nnode_modules/'
    const config = parseAgentignore(content, 'test')
    expect(config.rules).toHaveLength(3)
  })

  it('adds patterns to correct ignore instances', () => {
    const content = `@ban .env
@exclude .ssh/
node_modules/`
    const config = parseAgentignore(content, 'test')

    expect(config.ban.ignores('.env')).toBe(true)
    expect(config.ban.ignores('node_modules/')).toBe(false)

    expect(config.exclude.ignores('.ssh/foo')).toBe(true)
    expect(config.exclude.ignores('.env')).toBe(false)

    expect(config.ignore.ignores('node_modules/foo')).toBe(true)
    expect(config.ignore.ignores('.env')).toBe(false)
  })
})

describe('createEmptyConfig', () => {
  it('returns config with no rules', () => {
    const config = createEmptyConfig()
    expect(config.rules).toHaveLength(0)
  })
})

describe('mergeConfigs', () => {
  it('merges rules from multiple configs', () => {
    const a = parseAgentignore('@ban .env', 'a')
    const b = parseAgentignore('@ban .secret', 'b')
    const merged = mergeConfigs([a, b])

    expect(merged.rules).toHaveLength(2)
    expect(merged.ban.ignores('.env')).toBe(true)
    expect(merged.ban.ignores('.secret')).toBe(true)
  })

  it('merges different tiers', () => {
    const a = parseAgentignore('@ban .env', 'a')
    const b = parseAgentignore('@exclude .ssh/', 'b')
    const c = parseAgentignore('node_modules/', 'c')
    const merged = mergeConfigs([a, b, c])

    expect(merged.ban.ignores('.env')).toBe(true)
    expect(merged.exclude.ignores('.ssh/foo')).toBe(true)
    expect(merged.ignore.ignores('node_modules/foo')).toBe(true)
  })

  it('handles empty configs array', () => {
    const merged = mergeConfigs([])
    expect(merged.rules).toHaveLength(0)
  })
})
