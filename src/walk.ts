/**
 * The engine: a recorded trace goes in, steps and a distance come out.
 *
 * Adding up a phone's acceleration to get a distance drifts by metres within
 * seconds. Walking avoids that. Each footfall is a clear pulse in the signal,
 * so the problem becomes counting pulses and knowing how long each step was.
 *
 * Step length uses Weinberg's model (H. Weinberg, "Using the ADXL202 in
 * Pedometer and Personal Navigation Applications", Analog Devices AN-602, 2002):
 *
 *     L = K * (a_max - a_min) ^ (1/4)
 *
 * A longer stride lifts and drops the body further, and the fourth root turns
 * that bounce into a length. K depends on the person and on how they hold the
 * phone, so it is set once by walking a known distance.
 *
 * Everything in this file is pure, so the live number and the saved number are
 * always worked out the same way.
 */

/** One motion reading. */
export interface WalkSample {
  /** Seconds since the walk started. */
  t: number
  /** Size of the acceleration including gravity, in m/s². The same however the phone is turned. */
  mag: number
  /** Where the phone's top edge points, in degrees clockwise, or `null` without a compass. */
  heading: number | null
}

/** One counted step. */
export interface WalkStep {
  /** Time of the step's peak, in seconds. */
  t: number
  /** How far the signal rose within the step, in m/s². */
  range: number
  /** Estimated length, in metres. */
  length: number
  /** Average heading over the step, in degrees, or `null` without a compass. */
  heading: number | null
}

/** What the track's directions are measured from. */
export type WalkDirection = 'north' | 'relative' | 'none'

/** Everything worked out from one walk. Distances are in metres. */
export interface WalkResult {
  steps: WalkStep[]
  /** Distance walked along the track. */
  path: number
  /** Straight line from start to end. Equal to `path` when there are no headings. */
  straight: number
  /** Direction from start to end, in degrees from north, or `null` when north is not known. */
  bearing: number | null
  /**
   * What the headings were measured from. `north` is a real compass,
   * `relative` is an arbitrary starting direction, `none` means no headings.
   */
  direction: WalkDirection
  /** The track as `[x, y]` points, one per step after the start. With `north`, x is east and y is north. */
  track: [number, number][]
  /** Steps per second, or `null` with fewer than two steps. */
  cadence: number | null
  /** The sum that K scales. Calibration divides a known distance by it. */
  weinbergSum: number
  /** Readings stopped for a while, so steps may be missing. */
  interrupted: boolean
  /** Why there are no steps, when there are none. */
  reason?: 'no-samples' | 'no-steps'
}

/** Settings for `estimateWalk` and `walkSignal`. The defaults suit a phone held in the hand. */
export interface WalkOptions {
  /** Stride constant, from calibration. Default 0.5. */
  k?: number
  /** Whether headings are measured from north. Pass `false` for relative headings. Default `true`. */
  absolute?: boolean
  /** Rate the trace is resampled to, in readings per second. Default 50. */
  gridHz?: number
  /** Shortest time between two steps, in seconds. Default 0.3. */
  minStepSeconds?: number
  /** Width of the average that removes gravity, in seconds. Default 1. */
  detrendSeconds?: number
  /** Width of the average that smooths the signal, in seconds. Default 0.12. */
  smoothSeconds?: number
  /** Lowest the peak threshold can go, in m/s². Default 0.6. */
  minPeak?: number
}

/** The signal at each stage of the algorithm, for drawing and debugging. */
export interface WalkSignal {
  /** Time of each point, in seconds. */
  t: number[]
  /** The trace resampled to an even rate, in m/s². */
  raw: number[]
  /** `raw` with gravity and slow tilt removed. */
  detrended: number[]
  /** `detrended` after smoothing. Steps are found in this one. */
  smoothed: number[]
  /** A peak must be higher than this to count. */
  peakThreshold: number
  /** The signal must fall below minus this before another step can count. */
  valleyThreshold: number
  /** Positions of the counted steps in the arrays above. */
  peaks: number[]
}

/** The stride constant used until someone calibrates. A starting guess, not a measurement. */
export const DEFAULT_K = 0.5

/** A calibrated K outside this range means the calibration walk went wrong. */
export const K_RANGE: readonly [number, number] = [0.25, 0.95]

/**
 * Longest silence, in seconds, that can be filled in with a straight line. A
 * longer one could hide a whole step, so the trace is split there instead.
 */
export const MAX_GAP = 0.5

const DEFAULTS = {
  k: DEFAULT_K,
  absolute: true,
  gridHz: 50,
  minStepSeconds: 0.3,
  detrendSeconds: 1.0,
  smoothSeconds: 0.12,
  minPeak: 0.6
}

type Settings = typeof DEFAULTS

/** Throws when K is not a usable number. Shared by everything that accepts one. */
export function checkK(k: number): number {
  if (typeof k !== 'number' || !(k > 0) || k === Infinity)
    throw new RangeError(
      `steps.js: k must be a number above 0, but got ${String(k)}. ` +
        `Use a calibrated value, or leave k out to start from ${DEFAULT_K}.`
    )
  return k
}

function settings(options: WalkOptions | undefined): Settings {
  const merged: Settings = { ...DEFAULTS }
  for (const key of Object.keys(options ?? {}) as (keyof Settings)[]) {
    const value = options![key]
    // An option passed as undefined means "use the default", as it does elsewhere in JavaScript.
    if (value !== undefined) (merged as Record<string, unknown>)[key] = value
  }
  checkK(merged.k)
  return merged
}

/** Length of one step, in metres, from how far the signal rose within it. */
export function weinbergLength(range: number, k: number = DEFAULT_K): number {
  return checkK(k) * Math.pow(Math.max(0, range), 0.25)
}

/** Average of directions in degrees, so that 359 and 1 average to 0. `null` when there is no answer. */
export function circularMean(degrees: readonly number[]): number | null {
  if (!degrees.length) return null
  let sx = 0
  let sy = 0
  for (const d of degrees) {
    const r = (d * Math.PI) / 180
    sx += Math.sin(r)
    sy += Math.cos(r)
  }
  // Opposite directions cancel out, which leaves no direction to report.
  if (Math.hypot(sx, sy) < 1e-9) return null
  return toBearing(sx, sy)
}

function toBearing(x: number, y: number): number {
  return ((((Math.atan2(x, y) * 180) / Math.PI) % 360) + 360) % 360
}

/** An unbroken stretch of the trace, after each stage of processing. */
interface Stretch {
  t: Float64Array
  raw: Float64Array
  detrended: Float64Array
  smoothed: Float64Array
  heading: (number | null)[]
  peaks: number[]
}

/** Resample an irregular trace onto an even grid, carrying headings along. */
function resample(samples: readonly WalkSample[], hz: number) {
  const t0 = samples[0].t
  const t1 = samples[samples.length - 1].t
  const step = 1 / hz
  const n = Math.max(2, Math.floor((t1 - t0) / step) + 1)
  const t = new Float64Array(n)
  const raw = new Float64Array(n)
  const heading: (number | null)[] = new Array(n)
  let j = 0
  for (let i = 0; i < n; i++) {
    const time = t0 + i * step
    t[i] = time
    while (j < samples.length - 2 && samples[j + 1].t < time) j++
    const a = samples[j]
    const b = samples[Math.min(j + 1, samples.length - 1)]
    const span = b.t - a.t
    raw[i] = span <= 0 ? a.mag : a.mag + ((b.mag - a.mag) * (time - a.t)) / span
    // Headings are copied from the nearer reading. Blending 359 and 1 would give 180.
    heading[i] = time - a.t <= b.t - time ? (a.heading ?? b.heading) : (b.heading ?? a.heading)
  }
  return { t, raw, heading }
}

/** Centred moving average. The edges use the readings there are. */
function movingAverage(x: Float64Array, half: number): Float64Array {
  const n = x.length
  const out = new Float64Array(n)
  const prefix = new Float64Array(n + 1)
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + x[i]
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - half)
    const hi = Math.min(n - 1, i + half)
    out[i] = (prefix[hi + 1] - prefix[lo]) / (hi - lo + 1)
  }
  return out
}

const tooShort = (samples: readonly WalkSample[]) =>
  samples.length < 8 || samples[samples.length - 1].t - samples[0].t < 0.5

/** Cut the trace wherever readings stopped for longer than MAX_GAP. */
function split(samples: readonly WalkSample[]): (readonly WalkSample[])[] {
  const parts: (readonly WalkSample[])[] = []
  let from = 0
  for (let i = 1; i <= samples.length; i++) {
    if (i < samples.length && samples[i].t - samples[i - 1].t <= MAX_GAP) continue
    parts.push(from === 0 && i === samples.length ? samples : samples.slice(from, i))
    from = i
  }
  return parts
}

function findPeaks(t: Float64Array, s: Float64Array, peak: number, valley: number, minGap: number) {
  const peaks: number[] = []
  let armed = true
  for (let i = 1; i < s.length - 1; i++) {
    // A footfall often has two humps. Waiting for a dip stops the second one counting.
    if (!armed && s[i] < -valley) armed = true
    if (!(s[i] >= s[i - 1] && s[i] > s[i + 1] && s[i] > peak)) continue
    const last = peaks[peaks.length - 1]
    if (armed && (last == null || t[i] - t[last] >= minGap)) {
      peaks.push(i)
      armed = false
    } else if (last != null && t[i] - t[last] < minGap && s[i] > s[last]) {
      peaks[peaks.length - 1] = i
    }
  }
  return peaks
}

/** Run the signal stages. Returns `null` when there is too little to work with. */
function analyse(samples: readonly WalkSample[], o: Settings) {
  if (!samples || tooShort(samples)) return null
  const parts = split(samples)
  const usable = parts.filter(part => !tooShort(part))
  if (!usable.length) return null

  const stretches = usable.map((part): Stretch => {
    const { t, raw, heading } = resample(part, o.gridHz)
    const trend = movingAverage(raw, Math.round((o.detrendSeconds * o.gridHz) / 2))
    const detrended = raw.map((v, i) => v - trend[i])
    const smoothed = movingAverage(
      detrended,
      Math.max(1, Math.round((o.smoothSeconds * o.gridHz) / 2))
    )
    return { t, raw, detrended, smoothed, heading, peaks: [] }
  })

  // The threshold follows this walk's own strength. Its floor keeps standing still at zero.
  let sum = 0
  let count = 0
  for (const { smoothed } of stretches) {
    for (let i = 0; i < smoothed.length; i++) sum += smoothed[i] * smoothed[i]
    count += smoothed.length
  }
  const peakThreshold = Math.max(o.minPeak, 0.45 * Math.sqrt(sum / count))
  const valleyThreshold = 0.2 * peakThreshold
  for (const s of stretches)
    s.peaks = findPeaks(s.t, s.smoothed, peakThreshold, valleyThreshold, o.minStepSeconds)

  return { stretches, peakThreshold, valleyThreshold, interrupted: parts.length > 1 }
}

/** The result of a walk with nothing in it. */
export function emptyWalk(reason?: WalkResult['reason'], interrupted = false): WalkResult {
  return {
    steps: [],
    path: 0,
    straight: 0,
    bearing: null,
    direction: 'none',
    track: [[0, 0]],
    cadence: null,
    weinbergSum: 0,
    interrupted,
    ...(reason && { reason })
  }
}

/**
 * Count the steps in a recorded trace and turn them into a distance and a
 * direction.
 */
export function estimateWalk(samples: readonly WalkSample[], options?: WalkOptions): WalkResult {
  const o = settings(options)
  const signal = analyse(samples, o)
  if (!signal) return emptyWalk('no-samples')

  // The first step has no step before it to mark where it began. Looking back
  // 0.6 s at most keeps the standing start out of it.
  const lookback = Math.round(0.6 * o.gridHz)
  const steps: WalkStep[] = []
  let weinbergSum = 0
  let walkingTime = 0
  let intervals = 0
  for (const { t, smoothed, heading, peaks } of signal.stretches) {
    peaks.forEach((p, n) => {
      const from = n === 0 ? Math.max(0, p - lookback) : peaks[n - 1]
      let low = Infinity
      const headings: number[] = []
      for (let i = from; i <= p; i++) {
        low = Math.min(low, smoothed[i])
        const h = heading[i]
        if (h != null) headings.push(h)
      }
      const range = smoothed[p] - low
      const root = Math.pow(Math.max(0, range), 0.25)
      weinbergSum += root
      steps.push({ t: t[p], range, length: o.k * root, heading: circularMean(headings) })
    })
    if (peaks.length > 1) {
      walkingTime += t[peaks[peaks.length - 1]] - t[peaks[0]]
      intervals += peaks.length - 1
    }
  }
  if (!steps.length) return emptyWalk('no-steps', signal.interrupted)

  let path = 0
  for (const step of steps) path += step.length

  // One step without a heading would put a kink in the track, so it is all or nothing.
  const hasHeadings = steps.every(step => step.heading != null)
  const track: [number, number][] = [[0, 0]]
  let x = 0
  let y = 0
  if (hasHeadings) {
    for (const step of steps) {
      const r = ((step.heading as number) * Math.PI) / 180
      x += step.length * Math.sin(r)
      y += step.length * Math.cos(r)
      track.push([x, y])
    }
  }
  const straight = hasHeadings ? Math.hypot(x, y) : path

  return {
    steps,
    path,
    straight,
    bearing: hasHeadings && o.absolute && straight > 0 ? toBearing(x, y) : null,
    direction: !hasHeadings ? 'none' : o.absolute ? 'north' : 'relative',
    track,
    cadence: walkingTime > 0 ? intervals / walkingTime : null,
    weinbergSum,
    interrupted: signal.interrupted
  }
}

/**
 * The signal after each stage of the algorithm. Use it to draw a trace or to see
 * why a step was counted or missed.
 */
export function walkSignal(samples: readonly WalkSample[], options?: WalkOptions): WalkSignal {
  const signal = analyse(samples, settings(options))
  const out: WalkSignal = {
    t: [],
    raw: [],
    detrended: [],
    smoothed: [],
    peakThreshold: signal?.peakThreshold ?? 0,
    valleyThreshold: signal?.valleyThreshold ?? 0,
    peaks: []
  }
  for (const s of signal?.stretches ?? []) {
    const offset = out.t.length
    for (let i = 0; i < s.t.length; i++) {
      out.t.push(s.t[i])
      out.raw.push(s.raw[i])
      out.detrended.push(s.detrended[i])
      out.smoothed.push(s.smoothed[i])
    }
    for (const p of s.peaks) out.peaks.push(p + offset)
  }
  return out
}

/**
 * Work out K from a walk over a known distance in metres. Returns `null` when
 * the walk can't support it: fewer than 4 steps, a gap in the readings, or a K
 * that no real stride gives.
 */
export function calibrate(
  walk: Pick<WalkResult, 'steps' | 'weinbergSum' | 'interrupted'>,
  metres: number
): number | null {
  if (walk.interrupted || walk.steps.length < 4 || !(metres > 0) || !(walk.weinbergSum > 0))
    return null
  const k = metres / walk.weinbergSum
  return k >= K_RANGE[0] && k <= K_RANGE[1] ? k : null
}

/**
 * Height of something you can't reach, in metres. Pace back from its foot to
 * get `distance`, then tilt the phone until its long edge points at the top to
 * get `angle` in degrees. Assumes level ground.
 *
 * Returns `null` outside 3 to 80 degrees. Below that the top is barely above
 * your eye, and above it one degree of wobble becomes metres of height.
 */
export function sightedHeight(distance: number, angle: number, eyeHeight: number): number | null {
  if (!(distance > 0) || !(angle >= 3 && angle <= 80)) return null
  return distance * Math.tan((angle * Math.PI) / 180) + Math.max(0, eyeHeight)
}

/** Convert metres to feet. */
export function metresToFeet(metres: number): number {
  return metres / 0.3048
}
