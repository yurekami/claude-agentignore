import ignore from 'ignore'
import { Tier, type ParsedRule, type AgentignoreConfig } from './types.js'

const BAN_PREFIX = '@ban'
const EXCLUDE_PREFIX = '@exclude'

/**
 * Parse a .agentignore file content into an AgentignoreConfig.
 *
 * Syntax:
 *   - Lines starting with # are comments
 *   - Blank lines are skipped
 *   - `@ban PATTERN` → ban tier (hard block, no override)
 *   - `@exclude PATTERN` → exclude tier (invisible to agent)
 *   - `!PATTERN` → negation within the current tier
 *   - Everything else → ignore tier (soft block)
 */
export function parseAgentignore(
  content: string,
  source: string
): AgentignoreConfig {
  const banInstance = ignore()
  const excludeInstance = ignore()
  const ignoreInstance = ignore()
  const rules: ParsedRule[] = []

  const lines = content.split(/\r?\n/)

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]
    const trimmed = raw.trim()

    // Skip blank lines and comments
    if (trimmed === '' || trimmed.startsWith('#')) {
      continue
    }

    const lineRef = `${source}:${i + 1}`

    if (trimmed.startsWith(`${BAN_PREFIX} `) || trimmed === BAN_PREFIX) {
      const pattern = trimmed.slice(BAN_PREFIX.length).trim()
      if (pattern) {
        const negated = pattern.startsWith('!')
        rules.push({ pattern, tier: Tier.BAN, negated, source: lineRef })
        banInstance.add(pattern)
      }
    } else if (trimmed.startsWith(`${EXCLUDE_PREFIX} `) || trimmed === EXCLUDE_PREFIX) {
      const pattern = trimmed.slice(EXCLUDE_PREFIX.length).trim()
      if (pattern) {
        const negated = pattern.startsWith('!')
        rules.push({ pattern, tier: Tier.EXCLUDE, negated, source: lineRef })
        excludeInstance.add(pattern)
      }
    } else {
      const pattern = trimmed
      const negated = pattern.startsWith('!')
      rules.push({ pattern, tier: Tier.IGNORE, negated, source: lineRef })
      ignoreInstance.add(pattern)
    }
  }

  return {
    ban: banInstance,
    exclude: excludeInstance,
    ignore: ignoreInstance,
    rules,
  }
}

/**
 * Create an empty AgentignoreConfig with no rules.
 */
export function createEmptyConfig(): AgentignoreConfig {
  return {
    ban: ignore(),
    exclude: ignore(),
    ignore: ignore(),
    rules: [],
  }
}

/**
 * Merge multiple AgentignoreConfigs with additive-only semantics for ban/exclude.
 *
 * - Ban and exclude patterns are UNIONED across all configs (additive-only).
 * - Negation patterns in ban/exclude tiers only apply within the SAME config level.
 * - Ignore-tier patterns are combined (last-match-wins per gitignore spec).
 */
export function mergeConfigs(configs: AgentignoreConfig[]): AgentignoreConfig {
  const merged = createEmptyConfig()

  for (const config of configs) {
    // Add all ban patterns
    for (const rule of config.rules) {
      merged.rules.push(rule)
      switch (rule.tier) {
        case Tier.BAN:
          merged.ban.add(rule.pattern)
          break
        case Tier.EXCLUDE:
          merged.exclude.add(rule.pattern)
          break
        case Tier.IGNORE:
          merged.ignore.add(rule.pattern)
          break
      }
    }
  }

  return merged
}
