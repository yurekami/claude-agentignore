import { existsSync } from 'node:fs'
import { resolve, relative, dirname, join, sep } from 'node:path'
import { homedir, platform } from 'node:os'

/**
 * Normalize a file path: backslashes → forward slashes, no trailing slash.
 */
export function normalizePath(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+$/, '')
}

/**
 * Convert an absolute path to a relative path for pattern matching.
 */
export function toRelative(filePath: string, basePath: string): string {
  const rel = relative(basePath, filePath)
  return normalizePath(rel)
}

/**
 * Find the git repository root by walking up from startDir.
 * Returns null if no .git directory found.
 */
export function findRepoRoot(startDir: string): string | null {
  let current = resolve(startDir)
  const root = dirname(current) === current ? current : null

  while (true) {
    if (existsSync(join(current, '.git'))) {
      return current
    }
    const parent = dirname(current)
    if (parent === current) {
      return null
    }
    current = parent
  }
}

/**
 * Get the platform-aware global config path.
 * - Windows: %APPDATA%\agentignore\config or ~/.agentignore
 * - Unix: ~/.agentignore
 */
export function getGlobalConfigPath(): string {
  if (platform() === 'win32') {
    const appdata = process.env.APPDATA
    if (appdata) {
      return join(appdata, 'agentignore', 'config')
    }
  }
  return join(homedir(), '.agentignore')
}

/**
 * Collect all .agentignore file paths from repo root down to the target file's directory.
 * Returns paths in order from root → deepest subdirectory.
 */
export function collectAgentignoreFiles(
  filePath: string,
  repoRoot: string
): string[] {
  const files: string[] = []
  const targetDir = resolve(dirname(filePath))
  const root = resolve(repoRoot)

  // Walk from repo root down to the target directory
  const relPath = relative(root, targetDir)
  if (relPath.startsWith('..')) {
    return files
  }

  // Check repo root first
  const rootFile = join(root, '.agentignore')
  if (existsSync(rootFile)) {
    files.push(rootFile)
  }

  // Walk subdirectories if the target is deeper
  if (relPath && relPath !== '.') {
    const parts = relPath.split(sep)
    let currentDir = root
    for (const part of parts) {
      currentDir = join(currentDir, part)
      const agentignoreFile = join(currentDir, '.agentignore')
      if (existsSync(agentignoreFile)) {
        files.push(agentignoreFile)
      }
    }
  }

  return files
}
