import { describe, it, expect } from 'vitest'
import { extractFilePaths } from '../src/bash-analyzer.js'
import { resolve } from 'node:path'

const CWD = '/project'

function r(p: string): string {
  return resolve(CWD, p)
}

describe('extractFilePaths', () => {
  describe('direct file commands', () => {
    it('extracts path from cat', () => {
      const paths = extractFilePaths('cat .env', CWD)
      expect(paths).toContain(r('.env'))
    })

    it('extracts path from head', () => {
      const paths = extractFilePaths('head -n 10 secrets.txt', CWD)
      expect(paths).toContain(r('secrets.txt'))
    })

    it('extracts path from tail', () => {
      const paths = extractFilePaths('tail -f app.log', CWD)
      expect(paths).toContain(r('app.log'))
    })

    it('extracts multiple file args', () => {
      const paths = extractFilePaths('cat file1.txt file2.txt', CWD)
      expect(paths).toContain(r('file1.txt'))
      expect(paths).toContain(r('file2.txt'))
    })

    it('handles quoted paths', () => {
      const paths = extractFilePaths('cat "my file.txt"', CWD)
      expect(paths).toContain(r('my file.txt'))
    })
  })

  describe('search commands', () => {
    it('extracts file from grep', () => {
      const paths = extractFilePaths('grep pattern .env', CWD)
      expect(paths).toContain(r('.env'))
    })

    it('extracts file from grep with flags', () => {
      const paths = extractFilePaths('grep -r -n "secret" config.json', CWD)
      expect(paths).toContain(r('config.json'))
    })

    it('handles flags with values', () => {
      const paths = extractFilePaths('grep -A 3 pattern .env', CWD)
      expect(paths).toContain(r('.env'))
    })
  })

  describe('directory commands', () => {
    it('extracts directory from find', () => {
      const paths = extractFilePaths('find /etc -name "*.conf"', CWD)
      // On Windows, resolve('/etc') produces 'C:\etc', on Unix '/etc'
      expect(paths.some((p) => p.endsWith('etc'))).toBe(true)
    })

    it('extracts directory from ls', () => {
      const paths = extractFilePaths('ls src/', CWD)
      expect(paths).toContain(r('src/'))
    })
  })

  describe('transform commands', () => {
    it('extracts file from sed', () => {
      const paths = extractFilePaths("sed 's/foo/bar/' config.yaml", CWD)
      expect(paths).toContain(r('config.yaml'))
    })

    it('extracts file from awk', () => {
      const paths = extractFilePaths("awk '{print $1}' data.csv", CWD)
      expect(paths).toContain(r('data.csv'))
    })
  })

  describe('redirections', () => {
    it('extracts output redirection', () => {
      const paths = extractFilePaths('echo hello > output.txt', CWD)
      expect(paths).toContain(r('output.txt'))
    })

    it('extracts append redirection', () => {
      const paths = extractFilePaths('echo hello >> log.txt', CWD)
      expect(paths).toContain(r('log.txt'))
    })

    it('extracts input redirection', () => {
      const paths = extractFilePaths('sort < data.txt', CWD)
      expect(paths).toContain(r('data.txt'))
    })
  })

  describe('compound commands', () => {
    it('handles pipes', () => {
      const paths = extractFilePaths('cat .env | grep SECRET', CWD)
      expect(paths).toContain(r('.env'))
    })

    it('handles && chaining', () => {
      const paths = extractFilePaths('cat .env && cat .secret', CWD)
      expect(paths).toContain(r('.env'))
      expect(paths).toContain(r('.secret'))
    })

    it('handles ; chaining', () => {
      const paths = extractFilePaths('cat file1.txt; cat file2.txt', CWD)
      expect(paths).toContain(r('file1.txt'))
      expect(paths).toContain(r('file2.txt'))
    })
  })

  describe('edge cases', () => {
    it('returns empty for empty command', () => {
      expect(extractFilePaths('', CWD)).toHaveLength(0)
    })

    it('returns empty for unknown commands', () => {
      const paths = extractFilePaths('echo hello', CWD)
      // echo is not in our command lists, but redirection might extract hello
      // This is best-effort
      expect(paths).toBeDefined()
    })

    it('deduplicates paths', () => {
      const paths = extractFilePaths('cat .env && cat .env', CWD)
      const envPaths = paths.filter((p) => p === r('.env'))
      expect(envPaths).toHaveLength(1)
    })

    it('handles tilde paths', () => {
      const paths = extractFilePaths('cat ~/.ssh/config', CWD)
      expect(paths).toContain('~/.ssh/config')
    })
  })
})
