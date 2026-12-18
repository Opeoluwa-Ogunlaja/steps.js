// Records what the original engine gives for a set of traces, so the tests can hold
// this library to the same numbers. The original lives in a private app, so only its
// maintainer can run this. Everyone else uses the saved file.
//
//   node scripts/record-parity.mjs <path to the original engine>
//
// The saved file is the reference. Don't run this again to make a failing test pass.
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const original = process.argv[2]
if (!original) {
  console.error('Pass the path to the original engine.')
  process.exit(1)
}

const load = async file => {
  const { outputFiles } = await build({
    entryPoints: [file],
    bundle: true,
    format: 'esm',
    write: false
  })
  return import(
    `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`
  )
}
const engine = await load(original)
const { simulateWalk } = await load('src/index.ts')

const traces = {
  'slow walk': { steps: 12, cadence: 1.2, heading: 45 },
  'normal walk': { steps: 20, cadence: 1.8, heading: 90 },
  'fast walk': { steps: 25, cadence: 2.6, heading: 200 },
  'very noisy walk': { steps: 16, cadence: 1.8, noise: 1.5, seed: 4 },
  'uneven sample times': { steps: 16, cadence: 1.7, jitter: 0.9, seed: 5 },
  'slow sensor': { steps: 14, cadence: 1.8, hz: 20, seed: 6 },
  'fast sensor': { steps: 10, cadence: 1.8, hz: 100, seed: 7 },
  'double hump': { steps: 12, cadence: 1.3, hump: 1, seed: 8 },
  'soft steps': { steps: 14, cadence: 1.6, bounce: 2.5, noise: 0.1, seed: 9 },
  'L shape': { steps: 20, heading: i => (i < 10 ? 0 : 90), seed: 10 },
  'out and back': { steps: 20, heading: i => (i < 10 ? 30 : 210), seed: 11 },
  'across north': { steps: 16, heading: i => (i % 2 ? 1 : 359), seed: 12 },
  'no compass': { steps: 12, heading: null, seed: 13 },
  'standing still': { steps: 0, standing: 5, seed: 14 },
  'too short': { steps: 0, standing: 0.2, seed: 15 }
}

/**
 * Bumps of every size at uneven times, some too small and some too close together.
 * Nobody walks like this. In a clear walk the limits never decide anything, so a
 * change to one would go unnoticed.
 */
function rough(seed) {
  let state = seed
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647
  const bumps = []
  for (let t = 0.5; t < 24; t += 0.16 + random() * 0.7)
    bumps.push({ t, height: 0.4 + random() ** 2 * 6, width: 0.05 + random() * 0.07 })
  return Array.from({ length: 1500 }, (_, i) => {
    const t = i / 60
    const push = bumps.reduce(
      (sum, b) => sum + b.height * Math.exp(-(((t - b.t) / b.width) ** 2)),
      0
    )
    return { t, mag: 9 + push, heading: (40 * Math.sin(t / 3) + 360) % 360 }
  })
}
// These were picked by search. Between them, moving any limit in the algorithm by a
// few percent, up or down, changes the result of at least one.
for (const [seed, scale] of [
  [1, 1],
  [163, 1],
  [58, 3],
  [250, 3]
])
  traces[`rough signal ${seed}`] = rough(seed).map(s => ({ ...s, mag: 9 + (s.mag - 9) * scale }))

const round = (value, places) => +value.toFixed(places)
const cases = Object.entries(traces).map(([name, options], i) => {
  const samples = (Array.isArray(options) ? options : simulateWalk(options)).map(s => ({
    t: round(s.t, 4),
    mag: round(s.mag, 3),
    heading: s.heading === null ? null : round(s.heading, 1)
  }))
  // A compass that comes and goes is worth covering too.
  if (name === 'slow sensor') samples.forEach((s, n) => n % 3 && (s.heading = null))
  const k = [0.5, 0.42, 0.61][i % 3]
  const result = engine.estimateWalk(samples, { k })
  return {
    name,
    k,
    samples: samples.map(s => [s.t, s.mag, s.heading]),
    result,
    calibrated: engine.calibrateK(result, result.path * 1.1)
  }
})

const sighted = [
  [10, 30, 1.5],
  [18, 45, 1.6],
  [5, 2.9, 1.5],
  [5, 80.1, 1.5],
  [0, 30, 1.5],
  [12.5, 80, -1]
].map(args => ({ args, height: engine.sightedHeight(...args) }))

writeFileSync(
  'test/fixtures/parity.json',
  JSON.stringify({ cases, sighted }).replaceAll('{"name"', '\n{"name"') + '\n'
)
console.log(
  cases
    .map(c => `${c.name}: ${c.result.steps.length} steps, ${c.result.straight.toFixed(2)} m`)
    .join('\n')
)
