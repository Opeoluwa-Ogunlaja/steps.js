import { describe, expect, it } from 'vitest'
import { calibrate, estimateWalk, sightedHeight, type WalkSample } from '../src/index'
import fixtures from './fixtures/parity.json'

// The numbers come from the engine this library was extracted from. If one of
// these fails, the algorithm changed. See "Changing the algorithm" in CONTRIBUTING.md.

type Row = [t: number, mag: number, heading: number | null]

describe('gives the same numbers as the original engine', () => {
  it.each(fixtures.cases)('$name', ({ k, samples, result: expected, calibrated }) => {
    const trace: WalkSample[] = (samples as Row[]).map(([t, mag, heading]) => ({ t, mag, heading }))
    const actual = estimateWalk(trace, { k })

    expect(actual.steps).toHaveLength(expected.steps.length)
    actual.steps.forEach((step, i) => {
      expect(step.t).toBeCloseTo(expected.steps[i].t, 10)
      expect(step.range).toBeCloseTo(expected.steps[i].range, 10)
      expect(step.length).toBeCloseTo(expected.steps[i].length, 10)
      close(step.heading, expected.steps[i].heading)
    })
    expect(actual.path).toBeCloseTo(expected.path, 10)
    expect(actual.straight).toBeCloseTo(expected.straight, 10)
    expect(actual.weinbergSum).toBeCloseTo(expected.weinbergSum, 10)
    close(actual.bearing, expected.bearing)
    close(actual.cadence, expected.cadence)
    expect(actual.track).toHaveLength(expected.track.length)
    actual.track.flat().forEach((v, i) => expect(v).toBeCloseTo(expected.track.flat()[i], 10))
    expect(actual.reason).toBe((expected as { reason?: string }).reason)
    expect(actual.interrupted).toBe(false)
    close(calibrate(actual, expected.path * 1.1), calibrated)
  })

  it('sighted heights', () => {
    for (const { args, height } of fixtures.sighted)
      close(sightedHeight(...(args as [number, number, number])), height)
  })
})

function close(actual: number | null, expected: number | null) {
  if (expected === null) expect(actual).toBeNull()
  else expect(actual).toBeCloseTo(expected, 9)
}
