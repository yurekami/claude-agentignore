import { readFileSync, existsSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { parseAgentignore, createEmptyConfig, mergeConfigs } from './parser.js'
import { getDefaultBanPatterns, getDefaultExcludePatterns, getDefaultRules } from './defaults.js'
import { findRepoRoot, getGlobalConfigPath, collectAgentignoreFiles } from './path-utils.js'
import { Tier, type AgentignoreConfig } from './types.js'
import ignore from 'ignore'

/**
 * Build the Level 0 config from hardcoded defaults.
 * These patterns are IMMUTABLE and cannot be overridden.
 */
function buildDefaultsConfig(): AgentignoreConfig {
  const config = createEmptyConfig()
  const rules = getDefaultRules()

  for (const rule of rules) {
    config.rules.push(rule)
    if (rule.tier === Tier.BAN) {
      config.ban.add(rule.pattern)
    } else if (rule.tier === Tier.EXCLUDE) {
      config.exclude.add(rule.pattern)
    }
  }

  return config
}

/**
 * Load and parse a single .agentignore file.
 * Returns null if file doesn't exist or can't be read.
 */
function loadConfigFile(filePath: string): AgentignoreConfig | null {
  try {
    if (!existsSync(filePath)) {
      return null
    }
    const content = readFileSync(filePath, 'utf-8')
    return parseAgentignore(content, filePath)
  } catch {
    return null
  }
}

/**
 * Resolve the full AgentignoreConfig for a given file path.
 *
 * Hierarchy (highest → lowest precedence for ignore-tier):
 *   Level 0: Hardcoded defaults (IMMUTABLE)
 *   Level 1: Global ~/.agentignore
 *   Level 2: Repo root .agentignore
 *   Level 3: Subdirectory .agentignore files (closest to file wins)
 *   Level 4: .claudeignore fallback
 *
 * Security invariant: ban/exclude patterns are additive-only across levels.
 */
export function resolveConfig(filePath: string, cwd: string): AgentignoreConfig {
  const configs: AgentignoreConfig[] = []

  // Level 0: Hardcoded defaults (always first)
  configs.push(buildDefaultsConfig())

  // Level 1: Global config
  const globalPath = getGlobalConfigPath()
  const globalConfig = loadConfigFile(globalPath)
  if (globalConfig) {
    configs.push(globalConfig)
  }

  // Find repo root
  const repoRoot = findRepoRoot(cwd)

  if (repoRoot) {
    // Level 2 + 3: Repo root and subdirectory .agentignore files
    const agentignoreFiles = collectAgentignoreFiles(filePath, repoRoot)
    for (const file of agentignoreFiles) {
      const config = loadConfigFile(file)
      if (config) {
        configs.push(config)
      }
    }

    // Level 4: .claudeignore fallback (only if no repo-level .agentignore exists)
    const repoAgentignore = join(repoRoot, '.agentignore')
    if (!existsSync(repoAgentignore)) {
      const claudeignorePath = join(repoRoot, '.claudeignore')
      const claudeignoreConfig = loadConfigFile(claudeignorePath)
      if (claudeignoreConfig) {
        configs.push(claudeignoreConfig)
      }
    }
  }

  return mergeConfigs(configs)
}
