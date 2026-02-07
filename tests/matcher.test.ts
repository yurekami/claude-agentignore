import { describe, it, expect, beforeEach } from 'vitest'
import { checkFile } from '../src/matcher.js'
import { parseAgentignore, createEmptyConfig, mergeConfigs } from '../src/parser.js'
import { Tier, type AgentignoreConfig } from '../src/types.js'
import { getDefaultRules } from '../src/defaults.js'
import ignore from 'ignore'

function makeConfig(content: string): AgentignoreConfig {
  return parseAgentignore(content, 'test')
}

function makeConfigWithDefaults(content: string): AgentignoreConfig {
  const defaults = createEmptyConfig()
  for (const rule of getDefaultRules()) {
    defaults.rules.push(rule)
    if (rule.tier === Tier.BAN) defaults.ban.add(rule.pattern)
    if (rule.tier === Tier.EXCLUDE) defaults.exclude.add(rule.pattern)
  }
  const user = parseAgentignore(content, 'test')
  return mergeConfigs([defaults, user])
}

describe('checkFile', () => {
  it('allows files not matching any pattern', () => {
    const config = makeConfig('@ban .env')
    const result = checkFile('/project/src/index.ts', config, '/project')
    expect(result.blocked).toBe(false)
    expect(result.tier).toBeNull()
    expect(result.message).toBe('Allowed')
  })

  it('blocks files matching ignore tier', () => {
    const config = makeConfig('node_modules/')
    const result = checkFile('/project/node_modules/foo.js', config, '/project')
    expect(result.blocked).toBe(true)
    expect(result.tier).toBe(Tier.IGNORE)
    expect(result.message).toContain('agentignore')
    expect(result.message).toContain('Skipping')
  })

  it('blocks files matching ban tier', () => {
    const config = makeConfig('@ban .env')
    const result = checkFile('/project/.env', config, '/project')
    expect(result.blocked).toBe(true)
    expect(result.tier).toBe(Tier.BAN)
    expect(result.message).toContain('agentignore:ban')
    expect(result.message).toContain('banned')
  })

  it('blocks files matching exclude tier with fake 404', () => {
    const config = makeConfig('@exclude secret/')
    const result = checkFile('/project/secret/data.json', config, '/project')
    expect(result.blocked).toBe(true)
    expect(result.tier).toBe(Tier.EXCLUDE)
    expect(result.message).toContain('File not found')
    expect(result.message).not.toContain('agentignore')
  })

  it('exclude has highest precedence over ban', () => {
    const config = makeConfig(`@ban .env
@exclude .env`)
    const result = checkFile('/project/.env', config, '/project')
    expect(result.blocked).toBe(true)
    expect(result.tier).toBe(Tier.EXCLUDE)
  })

  it('ban has higher precedence than ignore', () => {
    const config = makeConfig(`*.log
@ban *.log`)
    const result = checkFile('/project/app.log', config, '/project')
    expect(result.blocked).toBe(true)
    expect(result.tier).toBe(Tier.BAN)
  })

  it('matches glob patterns', () => {
    const config = makeConfig('@ban *.key')
    const result = checkFile('/project/server.key', config, '/project')
    expect(result.blocked).toBe(true)
    expect(result.tier).toBe(Tier.BAN)
  })

  it('matches directory patterns', () => {
    const config = makeConfig('dist/')
    const result = checkFile('/project/dist/bundle.js', config, '/project')
    expect(result.blocked).toBe(true)
  })

  it('matches nested paths', () => {
    const config = makeConfig('@ban **/credentials.json')
    const result = checkFile('/project/config/credentials.json', config, '/project')
    expect(result.blocked).toBe(true)
  })

  it('returns pattern info in result', () => {
    const config = makeConfig('@ban .env')
    const result = checkFile('/project/.env', config, '/project')
    expect(result.pattern).toBe('.env')
    expect(result.source).toBe('test:1')
  })

  it('handles hardcoded defaults (*.pem always banned)', () => {
    const config = makeConfigWithDefaults('')
    const result = checkFile('/project/cert.pem', config, '/project')
    expect(result.blocked).toBe(true)
    expect(result.tier).toBe(Tier.BAN)
  })

  it('handles hardcoded defaults (.ssh/ always excluded)', () => {
    const config = makeConfigWithDefaults('')
    const result = checkFile('/project/.ssh/id_rsa', config, '/project')
    expect(result.blocked).toBe(true)
    expect(result.tier).toBe(Tier.EXCLUDE)
  })
})
