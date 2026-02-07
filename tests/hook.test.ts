import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const TEST_DIR = join(tmpdir(), 'agentignore-test-hook-' + Date.now())
const HOOK_SCRIPT = resolve(__dirname, '..', 'dist', 'hook.js')

beforeEach(() => {
  mkdirSync(TEST_DIR, { recursive: true })
  mkdirSync(join(TEST_DIR, '.git'), { recursive: true })
})

afterEach(() => {
  if (existsSync(TEST_DIR)) {
    rmSync(TEST_DIR, { recursive: true, force: true })
  }
})

function runHook(input: object): { exitCode: number; stderr: string } {
  const json = JSON.stringify(input)
  const result = spawnSync('node', [HOOK_SCRIPT], {
    cwd: TEST_DIR,
    input: json,
    encoding: 'utf-8',
    timeout: 10000,
  })
  return {
    exitCode: result.status ?? 0,
    stderr: result.stderr ?? '',
  }
}

// These tests require `npm run build` to have been run first.
// They are integration tests that exercise the full hook pipeline.
describe('hook integration', () => {
  it('allows access to normal files (exit 0)', () => {
    const result = runHook({
      tool_name: 'Read',
      tool_input: { file_path: join(TEST_DIR, 'readme.md') },
      cwd: TEST_DIR,
    })
    expect(result.exitCode).toBe(0)
  })

  it('blocks Read of banned file (exit 2)', () => {
    writeFileSync(join(TEST_DIR, '.agentignore'), '@ban .env', 'utf-8')
    writeFileSync(join(TEST_DIR, '.env'), 'SECRET=foo', 'utf-8')

    const result = runHook({
      tool_name: 'Read',
      tool_input: { file_path: join(TEST_DIR, '.env') },
      cwd: TEST_DIR,
    })
    expect(result.exitCode).toBe(2)
    expect(result.stderr).toContain('agentignore:ban')
  })

  it('blocks Write to banned file (exit 2)', () => {
    writeFileSync(join(TEST_DIR, '.agentignore'), '@ban .env', 'utf-8')

    const result = runHook({
      tool_name: 'Write',
      tool_input: { file_path: join(TEST_DIR, '.env'), content: 'test' },
      cwd: TEST_DIR,
    })
    expect(result.exitCode).toBe(2)
  })

  it('blocks Edit of banned file (exit 2)', () => {
    writeFileSync(join(TEST_DIR, '.agentignore'), '@ban .env', 'utf-8')

    const result = runHook({
      tool_name: 'Edit',
      tool_input: { file_path: join(TEST_DIR, '.env'), old_string: 'a', new_string: 'b' },
      cwd: TEST_DIR,
    })
    expect(result.exitCode).toBe(2)
  })

  it('blocks excluded file with fake 404 (exit 2)', () => {
    writeFileSync(join(TEST_DIR, '.agentignore'), '@exclude secret/', 'utf-8')
    mkdirSync(join(TEST_DIR, 'secret'), { recursive: true })
    writeFileSync(join(TEST_DIR, 'secret', 'data.json'), '{}', 'utf-8')

    const result = runHook({
      tool_name: 'Read',
      tool_input: { file_path: join(TEST_DIR, 'secret', 'data.json') },
      cwd: TEST_DIR,
    })
    expect(result.exitCode).toBe(2)
    expect(result.stderr).toContain('File not found')
    // Exclude tier should NOT show [agentignore] prefix — just a fake 404
    expect(result.stderr).not.toContain('[agentignore')
  })

  it('blocks Bash cat of banned file (exit 2)', () => {
    writeFileSync(join(TEST_DIR, '.agentignore'), '@ban .env', 'utf-8')
    writeFileSync(join(TEST_DIR, '.env'), 'SECRET=foo', 'utf-8')

    const result = runHook({
      tool_name: 'Bash',
      tool_input: { command: 'cat .env' },
      cwd: TEST_DIR,
    })
    expect(result.exitCode).toBe(2)
  })

  it('blocks hardcoded defaults (*.pem)', () => {
    const result = runHook({
      tool_name: 'Read',
      tool_input: { file_path: join(TEST_DIR, 'server.pem') },
      cwd: TEST_DIR,
    })
    expect(result.exitCode).toBe(2)
    expect(result.stderr).toContain('ban')
  })

  it('allows non-matching files with .agentignore present', () => {
    writeFileSync(join(TEST_DIR, '.agentignore'), '@ban .env', 'utf-8')

    const result = runHook({
      tool_name: 'Read',
      tool_input: { file_path: join(TEST_DIR, 'src', 'index.ts') },
      cwd: TEST_DIR,
    })
    expect(result.exitCode).toBe(0)
  })

  it('handles empty stdin gracefully (exit 0)', () => {
    const result = spawnSync('node', [HOOK_SCRIPT], {
      cwd: TEST_DIR,
      input: '',
      encoding: 'utf-8',
      timeout: 10000,
    })
    expect(result.status).toBe(0)
  })
})
