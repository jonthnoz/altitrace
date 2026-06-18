import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts', 'src/http.ts', 'src/stdio.ts'],
  format: ['esm'],
  dts: true,
  sourcemap: true,
  clean: true,
  splitting: false,
  treeshake: true,
  minify: false,
  target: 'es2022',
  outDir: 'dist',
  external: [
    '@altitrace/sdk',
    '@modelcontextprotocol/sdk',
    'cors',
    'express',
    'express-rate-limit',
    'zod',
  ],
  banner: {
    js: '#!/usr/bin/env node',
  },
})
