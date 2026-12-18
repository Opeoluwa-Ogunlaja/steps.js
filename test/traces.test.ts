import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { estimateWalk, type WalkSample } from '../src/index'

// Walks recorded on real phones. See test/traces/README.md to add one.

interface RecordedWalk {
  device: string
  browser: string
  /** Steps counted out loud by the person who walked. */
  steps: number
  /** How far off the count may be. Leave it out when the count should be exact. */
  tolerance?: number
  samples: WalkSample[]
}

const folder = new URL('./traces/', import.meta.url)
const files = readdirSync(folder).filter(name => name.endsWith('.json'))

describe.skipIf(!files.length)('recorded walks', () => {
  it.each(files)('%s', name => {
    const walk: RecordedWalk = JSON.parse(readFileSync(new URL(name, folder), 'utf8'))
    const counted = estimateWalk(walk.samples).steps.length
    expect(Math.abs(counted - walk.steps)).toBeLessThanOrEqual(walk.tolerance ?? 0)
  })
})
