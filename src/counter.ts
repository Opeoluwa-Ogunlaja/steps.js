import {
  askPermission,
  initialPermission,
  isInsecure,
  keepAwake,
  listenToMotion,
  listenToOrientation,
  type Permissions
} from './sensors'
import type { SampleSource } from './source'
import {
  checkK,
  DEFAULT_K,
  emptyWalk,
  estimateWalk,
  MAX_GAP,
  type WalkResult,
  type WalkSample
} from './walk'

/** Settings for `createStepCounter`. */
export interface StepCounterOptions {
  /** Stride constant, from calibration. Default 0.5, which is a rough guess. */
  k?: number
  /** Also record which way the person walks. Default `true`. */
  compass?: boolean
  /** Ask the browser to keep the screen on during a walk. Default `false`. */
  wakeLock?: boolean
  /** Longest a walk can run, in milliseconds. Default 300000, which is 5 minutes. */
  maxDuration?: number
  /** Time between live updates, in milliseconds. Default 330. */
  publishInterval?: number
  /** Readings to use in place of the phone's sensors. */
  source?: SampleSource
}

export type StepStatus = 'idle' | 'walking' | 'done'

/**
 * Why a walk ended, or why one can't start.
 *
 * - `stopped`: `stop()` was called
 * - `time-limit`: the walk reached `maxDuration`
 * - `no-signal`: no motion reading arrived, so there may be no sensor
 * - `needs-permission`: call `requestPermission()` from a tap first
 * - `denied`: motion permission was refused
 * - `unsupported`: the browser has no motion sensor API
 * - `insecure`: the page isn't on HTTPS
 */
export type StepReason =
  | 'stopped'
  | 'time-limit'
  | 'no-signal'
  | 'needs-permission'
  | 'denied'
  | 'unsupported'
  | 'insecure'

/** Everything the counter knows at one moment. Never changed in place. */
export interface StepState {
  readonly status: StepStatus
  /** Steps counted so far. */
  readonly steps: number
  /** Straight line from start to end, in metres. */
  readonly distance: number
  /** Distance walked along the track, in metres. */
  readonly path: number
  /** Direction from start to end, in degrees from north. `null` when north is not known. */
  readonly bearing: number | null
  /** Steps per second. */
  readonly cadence: number | null
  /** The full result, with every step and the track. */
  readonly result: WalkResult
  /** Where the phone's top edge points now, in degrees. `null` when not listening. */
  readonly heading: number | null
  /** `heading` is measured from north. When `false`, don't show it as a compass direction. */
  readonly headingAbsolute: boolean
  /** Angle between the screen and level ground now, 0 to 90 degrees. `null` when not listening. */
  readonly tilt: number | null
  readonly permission: Readonly<Permissions>
  /** The page was hidden or readings stopped during the walk, so steps may be missing. */
  readonly interrupted: boolean
  readonly reason: StepReason | null
}

export interface StepCounter {
  /** Ask for motion, and the compass if it's on. Call it from a tap. Safe on every platform. */
  requestPermission(): Promise<Permissions>
  /** Begin a new walk. Does nothing during a walk. */
  start(): void
  /** End the walk and return its result. */
  stop(): WalkResult
  /** Forget the walk and go back to `idle`. */
  reset(): void
  /** Stop everything for good. The counter can't be started again. */
  destroy(): void
  /** The current state. The same object until something changes. */
  getSnapshot(): StepState
  /** Call `listener` on every change. Returns a function that stops. */
  subscribe(listener: (state: StepState) => void): () => void
  /**
   * A copy of the readings from the current or last walk. Pass the number you
   * already have to get only the new ones.
   */
  getSamples(from?: number): WalkSample[]
  /** Keep `heading` and `tilt` live outside a walk. Returns a function that stops. */
  watchOrientation(): () => void
  /** Change settings. `k` applies at once, even during a walk. The others apply from the next one. */
  setOptions(options: StepCounterOptions): void
}

const MAX_SAMPLES = 60_000
/** Desktop browsers have the sensor API with no sensor behind it, so silence has to mean something. */
const SILENCE_MS = 2_000
/** How long a good heading stands in for bad ones, and how late the first one may arrive. */
const HEADING_GRACE_MS = 2_000

type Settings = Required<Omit<StepCounterOptions, 'source'>> & Pick<StepCounterOptions, 'source'>

const DEFAULTS: Settings = {
  k: DEFAULT_K,
  compass: true,
  wakeLock: false,
  maxDuration: 300_000,
  publishInterval: 330,
  source: undefined
}

function merge(current: Settings, options: StepCounterOptions): Settings {
  const next: Settings = { ...current }
  for (const key of Object.keys(options) as (keyof Settings)[]) {
    // An option set to undefined goes back to its default, as a removed React prop should.
    const value = options[key] === undefined ? DEFAULTS[key] : options[key]
    ;(next as Record<string, unknown>)[key] = value
  }
  checkK(next.k)
  for (const key of ['maxDuration', 'publishInterval'] as const) {
    if (!(next[key] >= 0))
      throw new RangeError(
        `steps.js: ${key} must be a number of milliseconds, 0 or more, but got ${next[key]}.`
      )
  }
  return next
}

/** What a server renders, and what a page shows until the browser has been checked. */
export const SERVER_STATE: StepState = /* @__PURE__ */ Object.freeze({
  status: 'idle',
  steps: 0,
  distance: 0,
  path: 0,
  bearing: null,
  cadence: null,
  result: emptyWalk(),
  heading: null,
  headingAbsolute: false,
  tilt: null,
  permission: { motion: 'unknown', compass: 'unknown' },
  interrupted: false,
  reason: null
} as const)

const sameWalk = (a: WalkResult, b: WalkResult) =>
  a.steps.length === b.steps.length &&
  a.path === b.path &&
  a.straight === b.straight &&
  a.bearing === b.bearing &&
  a.direction === b.direction &&
  a.cadence === b.cadence &&
  a.interrupted === b.interrupted &&
  a.reason === b.reason

/**
 * Count steps from the phone's motion sensor. Nothing is asked for and nothing
 * listens until you call `requestPermission()`, `start()` or
 * `watchOrientation()`.
 */
export function createStepCounter(options: StepCounterOptions = {}): StepCounter {
  let settings = merge(DEFAULTS, options)
  /** The settings this walk began with. Only `k` may change during a walk. */
  let active = settings
  let permission = currentPermission()
  let asking: Promise<Permissions> | undefined

  let walking = false
  let destroyed = false
  let samples: WalkSample[] = []
  let startedAt = 0
  /** The page was hidden, or readings stopped, at some point in this walk. */
  let interrupted = false
  /** Whether this walk's headings come from north. Unset until one is recorded. */
  let walkAbsolute: boolean | undefined

  let heading: number | null = null
  let headingAbsolute = false
  let headingAt = 0
  let tilt: number | null = null

  let watchers = 0
  let stopOrientation: (() => void) | undefined
  /** Undo functions for everything this walk switched on. */
  let cleanup: (() => void)[] = []
  let lastPublish = -Infinity
  let publishTimer: ReturnType<typeof setTimeout> | undefined
  let silenceTimer: ReturnType<typeof setTimeout> | undefined

  const listeners = new Set<(state: StepState) => void>()
  let state: StepState = Object.freeze({ ...SERVER_STATE, permission, reason: blocked() })

  function currentPermission(): Permissions {
    if (settings.source) return { motion: 'granted', compass: 'granted' }
    return {
      motion: initialPermission('DeviceMotionEvent'),
      compass: initialPermission('DeviceOrientationEvent')
    }
  }

  /** Why a walk can't start, whatever the person taps. */
  function blocked(): StepReason | null {
    if (permission.motion === 'denied') return 'denied'
    if (permission.motion === 'unavailable') return isInsecure() ? 'insecure' : 'unsupported'
    return null
  }

  /** Replace the snapshot and tell everyone, unless nothing is different. */
  function commit(change: Partial<StepState>) {
    const keys = Object.keys(change) as (keyof StepState)[]
    if (keys.every(key => Object.is(change[key], state[key]))) return
    state = Object.freeze({ ...state, ...change })
    for (const listener of [...listeners]) listener(state)
  }

  function walkFields(walk: WalkResult): Partial<StepState> {
    return {
      steps: walk.steps.length,
      distance: walk.straight,
      path: walk.path,
      bearing: walk.bearing,
      cadence: walk.cadence,
      interrupted: walk.interrupted,
      result: sameWalk(walk, state.result) ? state.result : walk
    }
  }

  function measure(): Partial<StepState> {
    const walk = estimateWalk(samples, { k: settings.k, absolute: walkAbsolute ?? true })
    if (interrupted) walk.interrupted = true
    return walkFields(walk)
  }

  function publish() {
    clearTimeout(publishTimer)
    publishTimer = undefined
    lastPublish = performance.now()
    commit({ heading, headingAbsolute, tilt, ...(walking && measure()) })
  }

  /** Publish now if it's time, or as soon as it is, so the last reading always shows. */
  function schedulePublish() {
    const wait = lastPublish + settings.publishInterval - performance.now()
    if (wait <= 0) publish()
    else publishTimer ??= setTimeout(publish, wait)
  }

  const elapsed = () => performance.now() - startedAt

  function record(sample: WalkSample) {
    // One broken reading would spoil every average that includes it.
    if (!walking || !Number.isFinite(sample.t + sample.mag)) return
    const first = samples.length ? samples[0].t : sample.t
    if (samples.length >= MAX_SAMPLES || (sample.t - first) * 1000 >= active.maxDuration) {
      finish('time-limit')
      return
    }
    samples.push(sample)
    schedulePublish()
  }

  /** The heading to store with a reading. One walk keeps to one zero direction. */
  function headingToRecord(): number | null {
    if (heading == null || !active.compass) return null
    if (walkAbsolute === undefined) {
      walkAbsolute = headingAbsolute
      // The compass often wakes a moment after the motion sensor. Without this, a
      // first step with no heading would cost the whole walk its direction.
      if (elapsed() <= HEADING_GRACE_MS) for (const sample of samples) sample.heading = heading
    }
    return walkAbsolute === headingAbsolute ? heading : null
  }

  function clearOrientation() {
    heading = tilt = null
    headingAbsolute = false
  }

  /** Turn the compass on or off to match what is needed now. */
  function updateOrientation() {
    const { source, compass } = walking ? active : settings
    const wanted =
      !source && permission.compass === 'granted' && (watchers > 0 || (walking && compass))
    if (wanted === !!stopOrientation) return
    if (wanted) {
      stopOrientation = listenToOrientation(reading => {
        const now = performance.now()
        if (reading.heading !== undefined) {
          heading = reading.heading
          headingAbsolute = reading.absolute
          headingAt = now
        } else if (now - headingAt > HEADING_GRACE_MS) {
          heading = null
          headingAbsolute = false
        }
        tilt = reading.tilt
        schedulePublish()
      })
    } else {
      stopOrientation!()
      stopOrientation = undefined
      clearTimeout(publishTimer)
      publishTimer = undefined
      clearOrientation()
    }
  }

  function watchForSilence() {
    clearTimeout(silenceTimer)
    silenceTimer = setTimeout(() => {
      // A hidden page gets no readings, which says nothing about the sensor.
      if (!samples.length && !(interrupted && document.hidden)) finish('no-signal')
    }, SILENCE_MS)
  }

  function onVisibility() {
    if (document.hidden) {
      interrupted = true
      publish()
    } else if (!samples.length) watchForSilence()
  }

  /** Switch off everything the walk switched on. */
  function release() {
    walking = false
    for (const undo of cleanup) undo()
    cleanup = []
    clearTimeout(silenceTimer)
    clearTimeout(publishTimer)
    publishTimer = undefined
    updateOrientation()
  }

  function finish(reason: StepReason) {
    // Readings that stopped early leave no gap in the trace, only a short one.
    const last = samples[samples.length - 1]
    if (!active.source && last && elapsed() / 1000 - last.t > MAX_GAP) interrupted = true
    release()
    commit({ ...measure(), status: 'done', reason, heading, headingAbsolute, tilt })
  }

  /** Throw the last walk away. Returns the state that leaves behind. */
  function forget(): Partial<StepState> {
    release()
    samples = []
    interrupted = false
    walkAbsolute = undefined
    return { ...walkFields(emptyWalk()), heading, headingAbsolute, tilt }
  }

  return {
    requestPermission() {
      if (destroyed || settings.source) return Promise.resolve(permission)
      if (asking) return asking
      // Both requests have to go out during the tap. Waiting for the first answer
      // before sending the second would lose it on iOS.
      const motion = askPermission('DeviceMotionEvent', permission.motion)
      const compass = settings.compass
        ? askPermission('DeviceOrientationEvent', permission.compass)
        : Promise.resolve(permission.compass)
      asking = Promise.all([motion, compass]).then(([motion, compass]) => {
        asking = undefined
        if (destroyed) return permission
        if (motion !== permission.motion || compass !== permission.compass)
          permission = { motion, compass }
        updateOrientation()
        const reason = motion === 'prompt' ? 'needs-permission' : blocked()
        commit({ permission, reason: state.status === 'idle' ? reason : state.reason })
        return permission
      })
      return asking
    },

    start() {
      if (destroyed || walking) return
      const reason = permission.motion === 'prompt' ? 'needs-permission' : blocked()
      if (reason) {
        commit({ reason })
        return
      }
      const { source } = settings
      if (!source && typeof window === 'undefined') return

      const empty = forget()
      active = settings
      startedAt = performance.now()
      lastPublish = -Infinity
      walking = true
      updateOrientation()
      commit({ ...empty, status: 'walking', reason: null })
      // A listener may have stopped the walk already.
      if (!walking) return

      // Timers hold at most 2^31 - 1 ms. Anything longer would fire at once.
      const limit = setTimeout(
        () => finish('time-limit'),
        Math.min(active.maxDuration, 2 ** 31 - 1)
      )
      cleanup.push(() => clearTimeout(limit))
      watchForSilence()
      if (active.wakeLock && typeof document !== 'undefined') cleanup.push(keepAwake())
      if (source) {
        const stopSource = source(sample => {
          if (!walking) return
          heading = active.compass ? sample.heading : null
          headingAbsolute = heading != null
          record({ ...sample, heading })
        })
        cleanup.push(stopSource, clearOrientation)
        // A source may send everything at once and end the walk before it returns.
        if (!walking) release()
      } else {
        interrupted = document.hidden
        document.addEventListener('visibilitychange', onVisibility)
        cleanup.push(
          listenToMotion(mag => record({ t: elapsed() / 1000, mag, heading: headingToRecord() })),
          () => document.removeEventListener('visibilitychange', onVisibility)
        )
      }
    },

    stop() {
      if (walking) finish(samples.length ? 'stopped' : 'no-signal')
      return state.result
    },

    reset() {
      if (!destroyed) commit({ ...forget(), status: 'idle', reason: blocked() })
    },

    destroy() {
      if (destroyed) return
      destroyed = true
      listeners.clear()
      watchers = 0
      if (walking) finish('stopped')
      release()
    },

    getSnapshot: () => state,

    subscribe(listener) {
      if (destroyed) return () => {}
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },

    getSamples: (from = 0) => samples.slice(from).map(sample => ({ ...sample })),

    watchOrientation() {
      if (!settings.compass)
        throw new Error(
          'steps.js: watchOrientation() needs the compass. Create the counter with compass: true.'
        )
      let watching = !destroyed
      if (watching) watchers++
      updateOrientation()
      return () => {
        if (!watching || destroyed) return
        watching = false
        watchers--
        updateOrientation()
        commit({ heading, headingAbsolute, tilt })
      }
    },

    setOptions(options) {
      const next = merge(settings, options)
      const newK = next.k !== settings.k
      const newKind = !next.source !== !settings.source
      settings = next
      if (newKind && !walking) {
        permission = currentPermission()
        updateOrientation()
        commit({ permission, reason: state.status === 'idle' ? blocked() : state.reason })
      }
      if (newK && samples.length) commit(measure())
    }
  }
}
