import type Ignore from 'ignore'

export enum Tier {
  IGNORE = 'ignore',
  BAN = 'ban',
  EXCLUDE = 'exclude',
}

export interface ParsedRule {
  pattern: string
  tier: Tier
  negated: boolean
  source: string // file:line for debugging
}

export interface AgentignoreConfig {
  ban: Ignore.Ignore
  exclude: Ignore.Ignore
  ignore: Ignore.Ignore
  rules: ParsedRule[]
}

export interface HookInput {
  tool_name: string
  tool_input: Record<string, unknown>
  session_id?: string
  cwd: string
}

export interface CheckResult {
  blocked: boolean
  tier: Tier | null
  pattern: string | null
  source: string | null
  message: string
}
