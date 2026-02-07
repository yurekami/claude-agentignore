import { defineConfig } from 'tsup'

export default defineConfig([
  {
    entry: { hook: 'src/hook.ts' },
    format: ['esm'],
    target: 'node18',
    platform: 'node',
    splitting: false,
    clean: true,
    sourcemap: true,
  },
  {
    entry: { cli: 'src/cli.ts' },
    format: ['esm'],
    target: 'node18',
    platform: 'node',
    splitting: false,
    clean: false,
    sourcemap: true,
    banner: {
      js: '#!/usr/bin/env node',
    },
  },
])
