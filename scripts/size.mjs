// Prints the gzipped size of what people actually download. The docs quote these numbers.
//
//   npm run size
import { gzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { build } from 'esbuild'

const kb = bytes => `${(bytes / 1000).toFixed(1)} kB`

async function bundle(code) {
  const { outputFiles } = await build({
    stdin: { contents: code, resolveDir: '.' },
    bundle: true,
    minify: true,
    format: 'esm',
    external: ['react'],
    write: false
  })
  return gzipSync(outputFiles[0].contents, { level: 9 }).length
}

export async function measure() {
  return {
    'steps.min.js, everything': gzipSync(readFileSync('dist/steps.min.js'), { level: 9 }).length,
    'createStepCounter only': await bundle("export { createStepCounter } from './dist/index.js'"),
    'estimateWalk only': await bundle("export { estimateWalk } from './dist/index.js'"),
    'useSteps and useStride': await bundle("export { useSteps, useStride } from './dist/react.js'")
  }
}

if (import.meta.filename === process.argv[1])
  for (const [name, bytes] of Object.entries(await measure()))
    console.log(`${name.padEnd(26)} ${kb(bytes)} gzipped`)
