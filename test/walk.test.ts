import { describe, expect, it } from 'vitest'
import {
  calibrate,
  circularMean,
  estimateWalk,
  K_RANGE,
  metresToFeet,
  sightedHeight,
  simulateWalk,
  walkSignal,
  weinbergLength,
  type WalkSample
} from '../src/index'

const count = (options: Parameters<typeof simulateWalk>[0]) =>
  estimateWalk(simulateWalk(options)).steps.length

describe('counting', () => {
  it.each([
    ['slow', 1.2],
    ['normal', 1.8],
    ['fast', 2.6]
  ])('counts every step at a %s pace', (_, cadence) => {
    for (let seed = 1; seed <= 10; seed++) expect(count({ steps: 30, cadence, seed })).toBe(30)
  })

  it('reports the pace', () => {
    expect(estimateWalk(simulateWalk({ cadence: 1.5 })).cadence).toBeCloseTo(1.5, 1)
  })

  it('counts through noise', () => {
    for (let seed = 1; seed <= 10; seed++) expect(count({ steps: 30, noise: 0.6, seed })).toBe(30)
  })

  it('counts when readings arrive unevenly', () => {
    for (let seed = 1; seed <= 10; seed++)
      expect(count({ steps: 30, jitter: 0.9, hz: 40, seed })).toBe(30)
  })

  it('counts a footfall with two humps once', () => {
    const trace = simulateWalk({ steps: 20, cadence: 1.2, hump: 0.8, noise: 0 })
    const { smoothed, peakThreshold, peaks } = walkSignal(trace)
    const humps = smoothed.filter(
      (v, i) => v > peakThreshold && v >= smoothed[i - 1] && v > smoothed[i + 1]
    )
    // Both humps are tall enough to count, or this test would prove nothing.
    expect(humps).toHaveLength(40)
    expect(peaks).toHaveLength(20)
  })

  it('counts nothing while standing still', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const walk = estimateWalk(simulateWalk({ steps: 0, standing: 10, seed }))
      expect(walk).toMatchObject({ steps: [], path: 0, straight: 0, reason: 'no-steps' })
    }
  })

  it('says when there are too few readings', () => {
    const trace = simulateWalk()
    expect(estimateWalk([]).reason).toBe('no-samples')
    expect(estimateWalk(trace.slice(0, 7)).reason).toBe('no-samples')
    expect(estimateWalk(trace.slice(0, 25)).reason).toBe('no-samples')
  })

  // Not what anyone wants, but it is how the original engine behaves. The average
  // that removes gravity is centred, so it reacts to the first dip before it comes.
  it('can count one extra step when a slow walk starts abruptly', () => {
    const trace: WalkSample[] = []
    for (let i = 0; i <= 12 * 50; i++) {
      const t = i / 50
      const moving = t >= 1 && t < 11
      trace.push({ t, mag: 9.81 - (moving ? 3 * Math.sin(2 * Math.PI * t) : 0), heading: null })
    }
    expect(estimateWalk(trace).steps).toHaveLength(11)
  })
})

describe('gaps', () => {
  const walk = simulateWalk({ steps: 20, cadence: 2, noise: 0.1, standing: 0 })
  const total = walk[walk.length - 1].t

  it('does not invent steps inside a gap', () => {
    // Stop part way up a footfall, so a straight line across the gap would be a ramp.
    const before = walk.filter(s => s.t < 3.3)
    const after = walk.filter(s => s.t >= 3.3).map(s => ({ ...s, t: s.t + 60 }))
    const result = estimateWalk([...before, ...after])
    expect(result.interrupted).toBe(true)
    expect(result.steps.length).toBeGreaterThanOrEqual(19)
    expect(result.steps.length).toBeLessThanOrEqual(20)
    expect(result.steps.filter(s => s.t > 3.4 && s.t < 63.3)).toEqual([])
  })

  it('leaves the gap out of the pace', () => {
    const second = walk.map(s => ({ ...s, t: s.t + total + 30 }))
    expect(estimateWalk([...walk, ...second]).cadence).toBeCloseTo(2, 1)
  })

  it('carries on through a short hiccup', () => {
    const result = estimateWalk(walk.filter(s => s.t < 4 || s.t > 4.2))
    expect(result.interrupted).toBe(false)
    expect(result.steps).toHaveLength(20)
  })

  it('ignores scraps too short to hold a step', () => {
    const scraps = [0, 10, 20].flatMap(at =>
      [0, 0.1, 0.2].map(t => ({ t: at + t, mag: 9 + t * 30, heading: null }))
    )
    expect(estimateWalk(scraps).steps).toEqual([])
  })
})

describe('direction', () => {
  it('follows a straight walk', () => {
    const walk = estimateWalk(simulateWalk({ heading: 90, noise: 0.1 }))
    expect(walk.bearing).toBeCloseTo(90, 0)
    expect(walk.straight).toBeCloseTo(walk.path, 1)
    expect(walk.direction).toBe('north')
    expect(walk.track).toHaveLength(21)
  })

  it('cuts the corner of an L', () => {
    const walk = estimateWalk(
      simulateWalk({ steps: 40, noise: 0, heading: i => (i < 20 ? 0 : 90) })
    )
    expect(walk.straight / walk.path).toBeCloseTo(Math.SQRT1_2, 1)
    expect(walk.bearing).toBeGreaterThan(40)
    expect(walk.bearing).toBeLessThan(50)
  })

  it('ends near zero after walking out and back', () => {
    const walk = estimateWalk(
      simulateWalk({ steps: 40, noise: 0, heading: i => (i < 20 ? 30 : 210) })
    )
    expect(walk.path).toBeGreaterThan(20)
    expect(walk.straight).toBeLessThan(1)
  })

  it('averages headings on both sides of north', () => {
    const walk = estimateWalk(simulateWalk({ noise: 0, heading: i => (i % 2 ? 1 : 359) }))
    expect(Math.cos((walk.bearing! * Math.PI) / 180)).toBeGreaterThan(0.999)
    expect(walk.straight).toBeCloseTo(walk.path, 1)
  })

  it('measures along the path when there is no compass', () => {
    const walk = estimateWalk(simulateWalk({ heading: null }))
    expect(walk).toMatchObject({ bearing: null, direction: 'none', track: [[0, 0]] })
    expect(walk.straight).toBe(walk.path)
  })

  it('shapes the track from relative headings without claiming a bearing', () => {
    const trace = simulateWalk({ steps: 40, noise: 0, heading: i => (i < 20 ? 0 : 90) })
    const north = estimateWalk(trace)
    const relative = estimateWalk(trace, { absolute: false })
    expect(relative).toMatchObject({ bearing: null, direction: 'relative' })
    expect(relative.track).toEqual(north.track)
    expect(relative.straight).toBe(north.straight)
  })
})

describe('calibration', () => {
  it('recovers a known K', () => {
    const trace = simulateWalk({ steps: 14 })
    const metres = estimateWalk(trace, { k: 0.43 }).path
    const k = calibrate(estimateWalk(trace), metres)!
    expect(k).toBeCloseTo(0.43, 10)
    expect(estimateWalk(trace, { k }).path).toBeCloseTo(metres, 10)
  })

  it('refuses a walk of fewer than 4 steps', () => {
    const walk = estimateWalk(simulateWalk({ steps: 3 }))
    expect(walk.steps).toHaveLength(3)
    expect(calibrate(walk, walk.path)).toBeNull()
  })

  it('refuses a distance that no stride fits', () => {
    const walk = estimateWalk(simulateWalk({ steps: 20 }))
    expect(calibrate(walk, 1)).toBeNull()
    expect(calibrate(walk, 100)).toBeNull()
    expect(calibrate(walk, 0)).toBeNull()
    expect(calibrate(walk, NaN)).toBeNull()
    expect(calibrate(walk, walk.weinbergSum * K_RANGE[0] * 1.001)).not.toBeNull()
    expect(calibrate(walk, walk.weinbergSum * K_RANGE[1] * 1.001)).toBeNull()
  })

  it('refuses a walk with a gap in it', () => {
    const walk = estimateWalk(simulateWalk())
    expect(calibrate({ ...walk, interrupted: true }, walk.path)).toBeNull()
  })
})

describe('small helpers', () => {
  it('finds the length of one step', () => {
    expect(weinbergLength(16, 0.5)).toBe(1)
    expect(weinbergLength(-1, 0.5)).toBe(0)
  })

  it('averages directions', () => {
    expect(Math.sin((circularMean([359, 1])! * Math.PI) / 180)).toBeCloseTo(0, 10)
    expect(circularMean([80, 100])).toBeCloseTo(90, 10)
    expect(circularMean([0, 180])).toBeNull()
    expect(circularMean([])).toBeNull()
  })

  it('finds a height from a distance and an angle', () => {
    expect(sightedHeight(10, 45, 1.5)).toBeCloseTo(11.5, 10)
    expect(sightedHeight(10, 2, 1.5)).toBeNull()
    expect(sightedHeight(10, 81, 1.5)).toBeNull()
    expect(sightedHeight(0, 45, 1.5)).toBeNull()
  })

  it('converts to feet', () => {
    expect(metresToFeet(0.3048)).toBe(1)
  })

  it('explains a bad k', () => {
    for (const k of [-1, 0, NaN, Infinity, '0.5' as unknown as number])
      expect(() => estimateWalk([], { k })).toThrow(/k must be a number above 0/)
    expect(estimateWalk(simulateWalk(), { k: undefined }).steps).toHaveLength(20)
  })
})

describe('walkSignal', () => {
  it('shows each stage, with peaks where the steps are', () => {
    const trace = simulateWalk()
    const signal = walkSignal(trace)
    const walk = estimateWalk(trace)
    expect(signal.peaks.map(i => signal.t[i])).toEqual(walk.steps.map(s => s.t))
    for (const stage of ['raw', 'detrended', 'smoothed'] as const)
      expect(signal[stage]).toHaveLength(signal.t.length)
    const mean = signal.detrended.reduce((a, b) => a + b) / signal.t.length
    expect(mean).toBeCloseTo(0, 1)
  })

  it('is empty for an empty trace', () => {
    expect(walkSignal([])).toMatchObject({ t: [], peaks: [] })
  })
})

describe('simulateWalk', () => {
  it('gives the same trace for the same seed', () => {
    expect(simulateWalk({ seed: 3 })).toEqual(simulateWalk({ seed: 3 }))
    expect(simulateWalk({ seed: 3 })).not.toEqual(simulateWalk({ seed: 4 }))
  })

  it('explains bad options', () => {
    expect(() => simulateWalk({ cadence: 0 })).toThrow(/cadence/)
  })
})
