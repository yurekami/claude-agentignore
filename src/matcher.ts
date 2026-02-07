import ignore from 'ignore'
import { Tier, type AgentignoreConfig, type CheckResult } from './types.js'
import { normalizePath, toRelative, findRepoRoot } from './path-utils.js'
import { resolve } from 'node:path'

/**
 * Check a file path against an AgentignoreConfig.
 * Checks in severity order: exclude → ban → ignore.
 * Returns the first match found.
 */
export function checkFile(
  filePath: string,
  config: AgentignoreConfig,
  basePath: string
): CheckResult {
  const absPath = resolve(basePath, filePath)
  const repoRoot = findRepoRoot(basePath)
  const base = repoRoot ?? basePath
  const relPath = toRelative(absPath, base)

  // Skip empty relative paths (checking the root itself)
  if (!relPath || relPath === '.') {
    return {
      blocked: false,
      tier: null,
      pattern: null,
      source: null,
      message: 'Allowed',
    }
  }

  // Check exclude tier first (highest severity — invisible)
  if (config.exclude.ignores(relPath)) {
    const rule = findMatchingRule(relPath, config, Tier.EXCLUDE)
    return {
      blocked: true,
      tier: Tier.EXCLUDE,
      pattern: rule?.pattern ?? null,
      source: rule?.source ?? null,
      message: `Error: File not found: ${filePath}`,
    }
  }

  // Check ban tier (hard block)
  if (config.ban.ignores(relPath)) {
    const rule = findMatchingRule(relPath, config, Tier.BAN)
    return {
      blocked: true,
      tier: Tier.BAN,
      pattern: rule?.pattern ?? null,
      source: rule?.source ?? null,
      message: `[agentignore:ban] Cannot access '${filePath}': banned from AI agent access`,
    }
  }

  // Check ignore tier (soft block)
  if (config.ignore.ignores(relPath)) {
    const rule = findMatchingRule(relPath, config, Tier.IGNORE)
    return {
      blocked: true,
      tier: Tier.IGNORE,
      pattern: rule?.pattern ?? null,
      source: rule?.source ?? null,
      message: `[agentignore] Skipping '${filePath}': excluded from AI context`,
    }
  }

  return {
    blocked: false,
    tier: null,
    pattern: null,
    source: null,
    message: 'Allowed',
  }
}

/**
 * Find the matching rule for a given path and tier (for diagnostics).
 * Returns the first non-negated rule in the tier that would match.
 */
function findMatchingRule(
  relPath: string,
  config: AgentignoreConfig,
  tier: Tier
) {
  const rulesForTier = config.rules.filter(
    (r) => r.tier === tier && !r.negated
  )

  for (const rule of rulesForTier) {
    const tester = ignore()
    tester.add(rule.pattern)
    if (tester.ignores(relPath)) {
      return rule
    }
  }

  return null
}
