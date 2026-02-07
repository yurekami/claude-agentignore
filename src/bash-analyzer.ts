import { resolve } from 'node:path'

/**
 * Commands that take file arguments directly.
 * Maps command name → position of file args (0-indexed), or -1 for "last arg".
 */
const DIRECT_FILE_COMMANDS = new Set([
  'cat', 'head', 'tail', 'less', 'more', 'sort', 'wc', 'nl', 'od', 'xxd',
  'vim', 'vi', 'nano', 'code', 'open',
  'cp', 'mv', 'rm', 'chmod', 'chown',
  'source', '.',
])

const SEARCH_COMMANDS = new Set(['grep', 'rg', 'ag', 'ack', 'fgrep', 'egrep'])
const DIRECTORY_COMMANDS = new Set(['find', 'ls', 'tree', 'du'])
const TRANSFORM_COMMANDS = new Set(['sed', 'awk'])

/**
 * Extract file paths from a bash command string.
 * Best-effort parsing — catches ~80% of common patterns.
 */
export function extractFilePaths(command: string, cwd: string): string[] {
  const paths: string[] = []

  // Split on pipes, &&, ||, and ; to handle compound commands
  const segments = splitCommand(command)

  for (const segment of segments) {
    const trimmed = segment.trim()
    if (!trimmed) continue

    // Extract redirections first
    paths.push(...extractRedirections(trimmed, cwd))

    // Parse the command itself
    const tokens = tokenize(trimmed)
    if (tokens.length === 0) continue

    const cmd = getBaseCommand(tokens[0])
    const args = tokens.slice(1)

    if (DIRECT_FILE_COMMANDS.has(cmd)) {
      paths.push(...extractDirectFileArgs(args, cwd))
    } else if (SEARCH_COMMANDS.has(cmd)) {
      paths.push(...extractSearchArgs(cmd, args, cwd))
    } else if (DIRECTORY_COMMANDS.has(cmd)) {
      paths.push(...extractDirectoryArgs(cmd, args, cwd))
    } else if (TRANSFORM_COMMANDS.has(cmd)) {
      paths.push(...extractTransformArgs(cmd, args, cwd))
    }
  }

  // Deduplicate
  return [...new Set(paths)]
}

/**
 * Split a compound command into segments on |, &&, ||, ;
 */
function splitCommand(command: string): string[] {
  const segments: string[] = []
  let current = ''
  let inSingleQuote = false
  let inDoubleQuote = false
  let escaped = false

  for (let i = 0; i < command.length; i++) {
    const char = command[i]

    if (escaped) {
      current += char
      escaped = false
      continue
    }

    if (char === '\\') {
      escaped = true
      current += char
      continue
    }

    if (char === "'" && !inDoubleQuote) {
      inSingleQuote = !inSingleQuote
      current += char
      continue
    }

    if (char === '"' && !inSingleQuote) {
      inDoubleQuote = !inDoubleQuote
      current += char
      continue
    }

    if (!inSingleQuote && !inDoubleQuote) {
      if (char === '|' || char === ';') {
        segments.push(current)
        current = ''
        // Skip || and |
        if (char === '|' && command[i + 1] === '|') {
          i++
        }
        continue
      }
      if (char === '&' && command[i + 1] === '&') {
        segments.push(current)
        current = ''
        i++
        continue
      }
    }

    current += char
  }

  if (current.trim()) {
    segments.push(current)
  }

  return segments
}

/**
 * Simple tokenizer that respects quotes.
 */
function tokenize(command: string): string[] {
  const tokens: string[] = []
  let current = ''
  let inSingleQuote = false
  let inDoubleQuote = false
  let escaped = false

  // Strip redirections before tokenizing
  const stripped = command
    .replace(/>>?\s*\S+/g, ' ')
    .replace(/<\s*\S+/g, ' ')

  for (const char of stripped) {
    if (escaped) {
      current += char
      escaped = false
      continue
    }

    if (char === '\\') {
      escaped = true
      continue
    }

    if (char === "'" && !inDoubleQuote) {
      inSingleQuote = !inSingleQuote
      continue
    }

    if (char === '"' && !inSingleQuote) {
      inDoubleQuote = !inDoubleQuote
      continue
    }

    if (char === ' ' && !inSingleQuote && !inDoubleQuote) {
      if (current) {
        tokens.push(current)
        current = ''
      }
      continue
    }

    current += char
  }

  if (current) {
    tokens.push(current)
  }

  return tokens
}

/**
 * Get the base command name (strip path prefixes like /usr/bin/).
 */
function getBaseCommand(token: string): string {
  const parts = token.replace(/\\/g, '/').split('/')
  return parts[parts.length - 1]
}

/**
 * Check if a token looks like a flag (starts with -).
 */
function isFlag(token: string): boolean {
  return token.startsWith('-')
}

/**
 * Check if a token looks like a file path (not a flag, not empty).
 */
function looksLikePath(token: string): boolean {
  if (!token || isFlag(token)) return false
  // Heuristic: contains a dot, slash, or starts with a known path prefix
  if (token.includes('/') || token.includes('\\')) return true
  if (token.includes('.')) return true
  if (token.startsWith('~')) return true
  // Could be a plain filename
  return true
}

/**
 * Resolve a path argument relative to cwd.
 */
function resolvePath(arg: string, cwd: string): string {
  if (arg.startsWith('~')) {
    return arg // Keep home-relative paths as-is for matching
  }
  return resolve(cwd, arg)
}

/**
 * Extract file paths from direct file commands (cat, head, etc.).
 * Non-flag arguments after the command are treated as file paths.
 */
function extractDirectFileArgs(args: string[], cwd: string): string[] {
  const paths: string[] = []
  let skipNext = false

  for (const arg of args) {
    if (skipNext) {
      skipNext = false
      continue
    }
    // Some flags take a value (e.g., -n 10 for head)
    if (arg === '-n' || arg === '-c' || arg === '-b') {
      skipNext = true
      continue
    }
    if (!isFlag(arg) && looksLikePath(arg)) {
      paths.push(resolvePath(arg, cwd))
    }
  }

  return paths
}

/**
 * Extract file paths from grep-like commands.
 * Pattern: grep [flags] PATTERN [FILE...]
 */
function extractSearchArgs(cmd: string, args: string[], cwd: string): string[] {
  const paths: string[] = []
  let patternFound = false
  let skipNext = false

  // Flags that take a value argument
  const flagsWithValue = new Set(['-e', '-f', '-m', '--max-count', '-A', '-B', '-C', '--include', '--exclude'])

  for (const arg of args) {
    if (skipNext) {
      skipNext = false
      continue
    }

    if (flagsWithValue.has(arg)) {
      skipNext = true
      continue
    }

    if (isFlag(arg)) {
      continue
    }

    if (!patternFound) {
      // First non-flag, non-option arg is the pattern
      patternFound = true
      continue
    }

    // Subsequent non-flag args are files
    if (looksLikePath(arg)) {
      paths.push(resolvePath(arg, cwd))
    }
  }

  return paths
}

/**
 * Extract paths from directory commands (find, ls, tree).
 */
function extractDirectoryArgs(cmd: string, args: string[], cwd: string): string[] {
  const paths: string[] = []
  let skipNext = false

  // For find/ls, non-flag arguments are directories
  const flagsWithValue = new Set(['-name', '-iname', '-path', '-type', '-maxdepth', '-mindepth', '-exec'])

  for (const arg of args) {
    if (skipNext) {
      skipNext = false
      continue
    }

    if (flagsWithValue.has(arg)) {
      skipNext = true
      continue
    }

    if (isFlag(arg)) continue

    if (looksLikePath(arg)) {
      paths.push(resolvePath(arg, cwd))
    }
  }

  return paths
}

/**
 * Extract file paths from sed/awk commands.
 * Pattern: sed [flags] 'expression' [FILE...]
 *          awk [flags] 'program' [FILE...]
 */
function extractTransformArgs(cmd: string, args: string[], cwd: string): string[] {
  const paths: string[] = []
  let expressionFound = false
  let skipNext = false

  const flagsWithValue = new Set(['-e', '-f', '-i', '-F', '-v'])

  for (const arg of args) {
    if (skipNext) {
      skipNext = false
      continue
    }

    if (flagsWithValue.has(arg)) {
      skipNext = true
      continue
    }

    if (isFlag(arg)) continue

    if (!expressionFound) {
      expressionFound = true
      continue
    }

    if (looksLikePath(arg)) {
      paths.push(resolvePath(arg, cwd))
    }
  }

  return paths
}

/**
 * Extract file paths from redirections: < input, > output, >> append.
 */
function extractRedirections(command: string, cwd: string): string[] {
  const paths: string[] = []
  const patterns = [
    />>?\s*(\S+)/g,   // > file or >> file
    /<\s*(\S+)/g,      // < file
  ]

  for (const pattern of patterns) {
    let match: RegExpExecArray | null
    while ((match = pattern.exec(command)) !== null) {
      const path = match[1]
      if (path && !path.startsWith('&') && looksLikePath(path)) {
        paths.push(resolvePath(path, cwd))
      }
    }
  }

  return paths
}
