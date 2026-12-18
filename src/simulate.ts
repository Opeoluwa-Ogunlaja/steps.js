import type { WalkSample } from './walk'

/** Settings for `simulateWalk`. */
export interface SimulateOptions {
  /** Number of footfalls. Default 20. */
  steps?: number
  /** Steps per second. Default 1.8. */
  cadence?: number
  /**
   * Direction walked, in degrees. Pass a function of the step number, starting
   * at 0, to walk a shape. Pass `null` for a phone without a compass. Default 0.
   */
  heading?: number | null | ((step: number) => number)
  /** Random jitter added to each reading, in m/s². Default 0.3. */
  noise?: number
  /** The same seed always gives the same trace. Default 1. */
  seed?: number
  /** How far each footfall swings the signal, in m/s². Default 6. */
  bounce?: number
  /** Size of the second hump in each footfall, from 0 to 1. Default 0.3. */
  hump?: number
  /** Seconds of standing still before and after the walk. Default 1. */
  standing?: number
  /** Readings per second. Default 60. */
  hz?: number
  /** Unevenness of the reading times, from 0 to 1. Default 0. */
  jitter?: number
}

const GRAVITY = 9.81

/** A small seeded random number generator (mulberry32), returning 0 to 1. */
function random(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let r = Math.imul(a ^ (a >>> 15), 1 | a)
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Make a sample trace of someone walking, for tests and demos. It copies the
 * rhythm of a real walk, not every detail of one, so use it to check code and
 * not to judge accuracy.
 */
export function simulateWalk(options: SimulateOptions = {}): WalkSample[] {
  const {
    steps = 20,
    cadence = 1.8,
    heading = 0,
    noise = 0.3,
    seed = 1,
    bounce = 6,
    hump = 0.3,
    standing = 1,
    hz = 60,
    jitter = 0
  } = options
  if (!(steps >= 0) || !(cadence > 0) || !(hz > 0))
    throw new RangeError(
      'steps.js: simulateWalk needs steps of 0 or more, and cadence and hz above 0.'
    )

  const next = random(seed)
  // The sum of a few even random numbers is close enough to a bell curve here.
  const wobble = () => (next() + next() + next() + next() - 2) * Math.sqrt(3)
  // No two footfalls land equally hard, and people ease into a walk and out of it.
  const strength = Array.from({ length: steps }, (_, i) => {
    const fromEnd = Math.min(i, steps - 1 - i)
    return (1 + (next() - 0.5) * 0.16) * Math.min(1, 0.55 + fromEnd * 0.25)
  })

  const walking = steps / cadence
  const total = standing * 2 + walking
  const samples: WalkSample[] = []
  for (let i = 0; i <= Math.round(total * hz); i++) {
    const t = Math.max(0, (i + (next() - 0.5) * jitter) / hz)
    const phase = (t - standing) * cadence
    const step = Math.floor(phase)
    let mag = GRAVITY
    if (step >= 0 && step < steps) {
      const p = phase - step
      // One dip and one rise per footfall, so the signal is level at both ends of the walk.
      const landing = -Math.sin(2 * Math.PI * p)
      // Feet often push off with a second, smaller hump just after the landing.
      const pushOff = hump * Math.exp(-(((p - 0.93) / 0.05) ** 2))
      mag += (bounce / 2) * strength[step] * (landing + pushOff)
    }
    mag += wobble() * noise
    const at = Math.min(Math.max(step, 0), Math.max(steps - 1, 0))
    const direction = typeof heading === 'function' ? heading(at) : heading
    samples.push({
      t,
      mag,
      heading: direction == null ? null : (((direction + wobble() * noise * 4) % 360) + 360) % 360
    })
  }
  return samples
}
