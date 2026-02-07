import { resolve } from 'node:path'
import { resolveConfig } from './resolver.js'
import { checkFile } from './matcher.js'
import { extractFilePaths } from './bash-analyzer.js'
import type { HookInput, CheckResult } from './types.js'
import { Tier } from './types.js'

/**
 * Tool name → property that contains the file path.
 */
const TOOL_PATH_MAP: Record<string, string> = {
  Read: 'file_path',
  Edit: 'file_path',
  Write: 'file_path',
  MultiEdit: 'file_path',
  NotebookEdit: 'notebook_path',
}

/**
 * Tools where the path property is a directory scope (not a file).
 */
const DIRECTORY_SCOPE_TOOLS = new Set(['Grep', 'Glob'])

/**
 * Read all of stdin as a string.
 */
async function readStdin(): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of process.stdin) {
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks).toString('utf-8')
}

/**
 * Extract file paths from a hook input based on the tool being used.
 */
function extractPaths(input: HookInput): string[] {
  const { tool_name, tool_input, cwd } = input
  const paths: string[] = []

  // Direct file path tools
  if (tool_name in TOOL_PATH_MAP) {
    const key = TOOL_PATH_MAP[tool_name]
    const value = tool_input[key]
    if (typeof value === 'string' && value) {
      paths.push(resolve(cwd, value))
    }
    return paths
  }

  // Directory scope tools (Grep, Glob)
  if (DIRECTORY_SCOPE_TOOLS.has(tool_name)) {
    const pathValue = tool_input.path
    if (typeof pathValue === 'string' && pathValue) {
      paths.push(resolve(cwd, pathValue))
    }
    return paths
  }

  // Bash — analyze command for file paths
  if (tool_name === 'Bash') {
    const command = tool_input.command
    if (typeof command === 'string' && command) {
      return extractFilePaths(command, cwd)
    }
  }

  return paths
}

/**
 * Main hook entry point.
 * Reads stdin JSON, checks file paths against .agentignore rules.
 *
 * Exit codes:
 *   0 — allow (no match or no paths to check)
 *   2 — deny (path matched a rule)
 */
async function main(): Promise<void> {
  try {
    const raw = await readStdin()
    if (!raw.trim()) {
      process.exit(0)
    }

    const input: HookInput = JSON.parse(raw)
    const paths = extractPaths(input)

    if (paths.length === 0) {
      process.exit(0)
    }

    const config = resolveConfig(paths[0], input.cwd)

    // Check each extracted path
    for (const filePath of paths) {
      const result = checkFile(filePath, config, input.cwd)

      if (result.blocked) {
        process.stderr.write(result.message + '\n')
        process.exit(2)
      }
    }

    // All paths allowed
    process.exit(0)
  } catch {
    // Fail-open: never break the user's workflow
    process.exit(0)
  }
}

main()
