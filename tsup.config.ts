import { defineConfig } from 'tsup'
import pkg from './package.json' with { type: 'json' }

export default defineConfig([
  {
    entry: { index: 'src/index.ts', react: 'src/react.ts' },
    // tsup splits the ES modules, so an app that imports both entries gets one copy
    // of the core. It leaves CommonJS whole, which keeps 'use client' at the top.
    format: ['esm', 'cjs'],
    target: 'es2020',
    // TypeScript 6 warns about a setting that tsup's type bundler adds for itself.
    dts: { compilerOptions: { ignoreDeprecations: '6.0' } },
    external: ['react']
  },
  {
    entry: { steps: 'src/index.ts' },
    format: ['iife'],
    globalName: 'Steps',
    target: 'es2020',
    minify: true,
    banner: { js: `/*! steps.js ${pkg.version}, ${pkg.license} licence, ${pkg.homepage} */` },
    outExtension: () => ({ js: '.min.js' })
  }
])
