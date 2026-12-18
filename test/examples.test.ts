// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react'
import * as React from 'react'
import * as jsxRuntime from 'react/jsx-runtime'
import ts from 'typescript'
import { afterEach, beforeEach, describe, expect, inject, it, vi } from 'vitest'
import pkg from '../package.json'
import * as core from '../src/index'
import * as hooks from '../src/react'
import { fakeSensors, useFakeTime } from './helpers/sensors'

// Runs every JavaScript example in the docs and the README exactly as written: on a
// page that has the elements it asks for, with a fake phone that walks 12 steps east.

/** What each example has to show or print, as well as running without an error. */
const EXPECTED: Record<string, RegExp> = {
  'docs/index.html #start vanilla': /Walk: 12 steps, \d+\.\d m/,
  'docs/index.html #start react': /Walk: 12 steps, \d+\.\d m/,
  'docs/guide.html #first-walk vanilla': /12 steps, \d+\.\d m/,
  'docs/guide.html #first-walk react': /12 steps, \d+\.\d m/,
  'docs/guide.html #calibration vanilla': /Stride set from 12 steps/,
  'docs/guide.html #calibration react': /Stride set from 12 steps/,
  'docs/guide.html #direction vanilla': /90°/,
  'docs/guide.html #direction react': /90°/,
  'docs/guide.html #height vanilla': /11\.7 m/,
  'docs/guide.html #height react': /11\.7 m/,
  'docs/guide.html #permission react': /Allow motion sensors.*Start walking/s,
  'docs/api.html #createStepCounter': /Walked \d+\.\d m/,
  'docs/api.html #useSteps': /\d+ steps a minute/,
  'docs/api.html #useStride': /as a rough guess/,
  'docs/api.html #estimateWalk': /20 \d+\.\d 45/,
  'docs/api.html #walkSignal': /Steps at (\d+\.\d\d(, )?){10} seconds/,
  'docs/api.html #K_RANGE': /Starts at 0\.5, allowed from 0\.25 to 0\.95/,
  'docs/blog/motion-sensors-on-iphone.html #permission': /"z":/,
  'README.md js': /12 steps, \d+\.\d m/,
  'README.md jsx': /12 steps, \d+\.\d m/
}

const modules: Record<string, unknown> = {
  [pkg.name]: core,
  [`${pkg.name}/react`]: hooks,
  react: React,
  'react/jsx-runtime': jsxRuntime
}

function load(code: string) {
  const { outputText } = ts.transpileModule(code, {
    fileName: 'example.tsx',
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX
    }
  })
  const exports: Record<string, React.ComponentType> = {}
  const require = (name: string) => {
    if (name in modules) return modules[name]
    throw new Error(`an example imports "${name}", which readers may not have`)
  }
  new Function('require', 'exports', outputText)(require, exports)
  return exports
}

let phone: ReturnType<typeof fakeSensors>
beforeEach(() => {
  useFakeTime()
  phone = fakeSensors({ motion: 'granted', compass: 'granted' })
})
afterEach(() => {
  cleanup()
  phone.close()
  // Examples don't all clean up after themselves, and nobody would on a real page.
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
  localStorage.clear()
  sessionStorage.clear()
})

/** `console.log(x) // 32.8` is a promise to the reader, so hold the example to it. */
function checkComments(code: string, printed: unknown[][]) {
  const lines = code.split('\n').filter(line => line.startsWith('console.log('))
  lines.forEach((line, i) => {
    const comment = line.match(/\) \/\/ (.*)$/)?.[1]
    if (!comment) return
    const [value] = printed[i]
    if (comment.startsWith('null')) expect(value).toBeNull()
    else if (comment.startsWith('a number')) expect(value).toBeTypeOf('number')
    else {
      const number = comment.match(/-?\d+(?:\.(\d+))?/)!
      expect(Number(value), line).toBeCloseTo(Number(number[0]), number[1]?.length ?? 0)
    }
  })
}

describe('examples in the docs and the README', () => {
  const runnable = inject('examples').filter(({ language }) => /^(js|jsx|tsx)$/.test(language))

  it('finds them, and has no expectation for one that is gone', () => {
    expect(runnable.length).toBeGreaterThan(30)
    const names = runnable.map(example => example.name)
    expect(Object.keys(EXPECTED).filter(name => !names.includes(name))).toEqual([])
  })

  it.each(runnable)('$name', async ({ name, code }) => {
    const printed: unknown[][] = []
    vi.spyOn(console, 'log').mockImplementation((...args) => void printed.push(args))
    const complaints = vi.spyOn(console, 'error')
    for (const [, id] of code.matchAll(/querySelector\('#([\w-]+)'\)/g))
      if (!document.getElementById(id))
        document.body.append(Object.assign(document.createElement('button'), { id }))

    const seen: string[] = []
    const look = () => seen.push(document.body.textContent)
    const settle = () => act(() => vi.advanceTimersByTimeAsync(0))
    const exports = load(code)
    checkComments(code, printed)
    const [Component] = Object.values(exports)
    if (Component)
      render(React.createElement(React.StrictMode, null, React.createElement(Component)))
    look()

    // Press the button, walk, and press it again, unless there is a separate one for stopping.
    const start = () =>
      document.querySelector<HTMLElement>('#walk, #allow, #sight') ??
      document.querySelector('button')
    start()?.click()
    await settle()
    look()
    act(() =>
      phone.walk(core.simulateWalk({ steps: 12, heading: 90, noise: 0.1 }), () => ({
        alpha: 270,
        beta: 40,
        gamma: 0
      }))
    )
    await act(() => vi.advanceTimersByTimeAsync(400))
    look()
    ;(document.querySelector<HTMLElement>('#stop') ?? start())?.click()
    await settle()
    look()

    expect(complaints).not.toHaveBeenCalled()
    const output = [...seen, ...printed.map(args => args.map(show).join(' '))].join('\n')
    if (EXPECTED[name]) expect(output).toMatch(EXPECTED[name])
  })
})

const show = (value: unknown) =>
  typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value)
