// Packs the library, installs it in an empty project and uses it the ways people
// will: ES modules, CommonJS, TypeScript and a script tag.
//
//   npm run check:install
import { execSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import vm from 'node:vm'

const { name, devDependencies: versions } = JSON.parse(readFileSync('package.json', 'utf8'))
let tarball
const project = mkdtempSync(join(tmpdir(), 'steps-install-'))
const run = (command, cwd = project) =>
  execSync(command, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
const write = (file, text) => writeFileSync(join(project, file), text)

const use = `
const walk = estimateWalk(simulateWalk({ steps: 15 }))
if (walk.steps.length !== 15) throw new Error('counted ' + walk.steps.length)
if (createStepCounter().getSnapshot().status !== 'idle') throw new Error('not idle')
`
const render = `
const Page = () => createElement('p', null, useSteps({ k: useStride().k }).steps)
if (renderToString(createElement(Page)) !== '<p>0</p>') throw new Error('did not render')
`

try {
  const [{ filename, size, files }] = JSON.parse(run('npm pack --json', process.cwd()))
  console.log(`packed ${files.length} files, ${(size / 1000).toFixed(1)} kB`)
  tarball = join(process.cwd(), filename)
  write('package.json', JSON.stringify({ name: 'check', private: true }))
  run(`npm install --no-audit --no-fund --silent "${tarball}"`)

  // React isn't installed yet, so this fails if the core ever loads it.
  write(
    'core.mjs',
    `import { createStepCounter, estimateWalk, simulateWalk } from '${name}'\n${use}`
  )
  write(
    'core.cjs',
    `const { createStepCounter, estimateWalk, simulateWalk } = require('${name}')\n${use}`
  )
  run('node core.mjs')
  run('node core.cjs')
  console.log('ok  core without React, as an ES module and as CommonJS')

  const script = readFileSync(join(project, 'node_modules', name, 'dist/steps.min.js'), 'utf8')
  const page = vm.createContext({ console, setTimeout, clearTimeout, performance })
  vm.runInContext(script, page)
  vm.runInContext(
    `{ const { createStepCounter, estimateWalk, simulateWalk } = Steps; ${use} }`,
    page
  )
  console.log('ok  script tag, as the Steps global')

  for (const react of ['18', versions.react]) {
    run(`npm install --no-audit --no-fund --silent react@${react} react-dom@${react}`)
    write(
      'react.mjs',
      `import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { useSteps, useStride } from '${name}/react'\n${render}`
    )
    write(
      'react.cjs',
      `const { createElement } = require('react')
const { renderToString } = require('react-dom/server')
const { useSteps, useStride } = require('${name}/react')\n${render}`
    )
    run('node react.mjs')
    run('node react.cjs')
    console.log(`ok  hooks with React ${react}, as an ES module and as CommonJS`)
  }

  run(
    `npm install --no-audit --no-fund --silent typescript@${versions.typescript} @types/react@${versions['@types/react']}`
  )
  const typed = `import { createStepCounter, type StepState, type WalkResult } from '${name}'
import { useSteps, type UseSteps } from '${name}/react'
const counter = createStepCounter({ k: 0.5 })
const state: StepState = counter.getSnapshot()
const walk: WalkResult = counter.stop()
const bearing: number | null = walk.bearing
export const steps: UseSteps['steps'] = state.steps
export const pace = (): number | null => useSteps().cadence ?? bearing
// @ts-expect-error k is a number
createStepCounter({ k: '0.5' })
`
  write('types.mts', typed)
  write('types.cts', typed)
  for (const resolution of ['--module nodenext', '--module esnext --moduleResolution bundler'])
    run(`npx tsc --noEmit --strict --lib es2022,dom ${resolution} types.mts types.cts`)
  console.log('ok  TypeScript, with nodenext and bundler resolution')
} finally {
  rmSync(project, { recursive: true, force: true })
  if (tarball) rmSync(tarball, { force: true })
}
