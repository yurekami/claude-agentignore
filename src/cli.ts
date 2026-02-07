import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { resolve, join, dirname } from 'node:path'
import { resolveConfig } from './resolver.js'
import { checkFile } from './matcher.js'
import { parseAgentignore } from './parser.js'
import { findRepoRoot } from './path-utils.js'
import { Tier } from './types.js'

const TEMPLATE_PATH = resolve(
  dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')),
  '..',
  'templates',
  'default.agentignore'
)

function printUsage(): void {
  console.log(`
agentignore — Universal .agentignore enforcement for AI coding agents

USAGE:
  agentignore <command> [args]

COMMANDS:
  init              Create .agentignore from template and configure hooks
  check <path>      Check if a file would be blocked (and which tier)
  status            List all active patterns with sources
  lint <file>       Validate .agentignore syntax

EXAMPLES:
  agentignore init
  agentignore check .env
  agentignore check src/secrets/key.pem
  agentignore status
  agentignore lint .agentignore
`.trim())
}

function cmdInit(): void {
  const cwd = process.cwd()
  const targetPath = join(cwd, '.agentignore')

  if (existsSync(targetPath)) {
    console.log('.agentignore already exists. Skipping creation.')
  } else {
    try {
      const template = readFileSync(TEMPLATE_PATH, 'utf-8')
      writeFileSync(targetPath, template, 'utf-8')
      console.log('Created .agentignore from template.')
    } catch {
      console.error('Could not read template file. Creating minimal .agentignore.')
      writeFileSync(
        targetPath,
        '# .agentignore — AI agent file access rules\n# See: https://github.com/yurekami/claude-agentignore\n\n# Ban sensitive files\n@ban .env\n@ban .env.*\n\n# Exclude private directories\n@exclude .ssh/\n',
        'utf-8'
      )
    }
  }

  // Configure hooks in .claude/settings.json
  const claudeSettingsDir = join(cwd, '.claude')
  const claudeSettingsPath = join(claudeSettingsDir, 'settings.json')

  try {
    if (!existsSync(claudeSettingsDir)) {
      mkdirSync(claudeSettingsDir, { recursive: true })
    }

    let settings: Record<string, unknown> = {}
    if (existsSync(claudeSettingsPath)) {
      settings = JSON.parse(readFileSync(claudeSettingsPath, 'utf-8'))
    }

    const hooks = (settings.hooks ?? {}) as Record<string, unknown[]>
    const preToolUse = (hooks.PreToolUse ?? []) as Array<Record<string, unknown>>

    // Check if our hook is already registered
    const alreadyRegistered = preToolUse.some((entry) => {
      const hooksList = (entry.hooks ?? []) as Array<Record<string, unknown>>
      return hooksList.some(
        (h) =>
          typeof h.command === 'string' &&
          h.command.includes('agentignore')
      )
    })

    if (!alreadyRegistered) {
      preToolUse.push({
        matcher: 'Read|Edit|Write|MultiEdit|Bash|Grep|Glob',
        hooks: [
          {
            type: 'command',
            command: 'npx claude-agentignore hook',
            timeout: 5,
          },
        ],
      })

      hooks.PreToolUse = preToolUse
      settings.hooks = hooks

      writeFileSync(
        claudeSettingsPath,
        JSON.stringify(settings, null, 2) + '\n',
        'utf-8'
      )
      console.log('Configured PreToolUse hook in .claude/settings.json')
    } else {
      console.log('Hook already registered in .claude/settings.json')
    }
  } catch (err) {
    console.error('Could not configure hooks:', err)
  }

  console.log('\nDone! Edit .agentignore to customize your rules.')
}

function cmdCheck(filePath: string): void {
  const cwd = process.cwd()
  const absPath = resolve(cwd, filePath)
  const config = resolveConfig(absPath, cwd)
  const result = checkFile(absPath, config, cwd)

  if (result.blocked) {
    const tierLabel = result.tier?.toUpperCase() ?? 'UNKNOWN'
    console.log(`BLOCKED [${tierLabel}]`)
    console.log(`  Path:    ${filePath}`)
    console.log(`  Pattern: ${result.pattern ?? 'unknown'}`)
    console.log(`  Source:  ${result.source ?? 'unknown'}`)
    console.log(`  Message: ${result.message}`)
    process.exit(1)
  } else {
    console.log(`ALLOWED`)
    console.log(`  Path: ${filePath}`)
    process.exit(0)
  }
}

function cmdStatus(): void {
  const cwd = process.cwd()
  // Use a dummy file in cwd to resolve config
  const dummyPath = join(cwd, '__check__')
  const config = resolveConfig(dummyPath, cwd)

  if (config.rules.length === 0) {
    console.log('No active rules found.')
    return
  }

  console.log('Active .agentignore rules:\n')

  const grouped: Record<string, typeof config.rules> = {
    exclude: [],
    ban: [],
    ignore: [],
  }

  for (const rule of config.rules) {
    grouped[rule.tier].push(rule)
  }

  for (const [tier, rules] of Object.entries(grouped)) {
    if (rules.length === 0) continue
    console.log(`  [${tier.toUpperCase()}] (${rules.length} rules)`)
    for (const rule of rules) {
      const neg = rule.negated ? ' (negated)' : ''
      console.log(`    ${rule.pattern}${neg}  ← ${rule.source}`)
    }
    console.log()
  }
}

function cmdLint(filePath: string): void {
  const absPath = resolve(process.cwd(), filePath)

  if (!existsSync(absPath)) {
    console.error(`File not found: ${filePath}`)
    process.exit(1)
  }

  const content = readFileSync(absPath, 'utf-8')
  const config = parseAgentignore(content, filePath)

  let warnings = 0

  for (const rule of config.rules) {
    // Check for common issues
    if (rule.pattern.includes('\\')) {
      console.warn(`  WARN ${rule.source}: Backslash in pattern '${rule.pattern}' — use forward slashes`)
      warnings++
    }
    if (rule.pattern.startsWith('/')) {
      console.warn(`  WARN ${rule.source}: Leading slash in '${rule.pattern}' — patterns are relative`)
      warnings++
    }
    if (rule.negated && (rule.tier === Tier.BAN || rule.tier === Tier.EXCLUDE)) {
      console.warn(`  WARN ${rule.source}: Negation in ${rule.tier} tier '${rule.pattern}' — negation only works within same config level`)
      warnings++
    }
  }

  const ruleCount = config.rules.length
  console.log(`Parsed ${ruleCount} rule(s) from ${filePath}`)

  if (warnings > 0) {
    console.log(`${warnings} warning(s) found.`)
    process.exit(1)
  } else {
    console.log('No issues found.')
    process.exit(0)
  }
}

// Main CLI entry
const args = process.argv.slice(2)
const command = args[0]

switch (command) {
  case 'init':
    cmdInit()
    break
  case 'check':
    if (!args[1]) {
      console.error('Usage: agentignore check <path>')
      process.exit(1)
    }
    cmdCheck(args[1])
    break
  case 'status':
    cmdStatus()
    break
  case 'lint':
    if (!args[1]) {
      console.error('Usage: agentignore lint <file>')
      process.exit(1)
    }
    cmdLint(args[1])
    break
  case 'hook':
    // Re-export hook functionality for `npx claude-agentignore hook`
    import('./hook.js')
    break
  case '--help':
  case '-h':
  case undefined:
    printUsage()
    break
  default:
    console.error(`Unknown command: ${command}`)
    printUsage()
    process.exit(1)
}
