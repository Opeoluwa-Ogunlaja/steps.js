// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createStepCounter as create,
  estimateWalk,
  replayWalk,
  simulateWalk,
  type StepCounter,
  type StepState
} from '../src/index'
import { fakeSensors, useFakeTime } from './helpers/sensors'

// A counter left running would hear the next test's sensors.
const made: StepCounter[] = []
const createStepCounter: typeof create = options => {
  const counter = create(options)
  made.push(counter)
  return counter
}

beforeEach(useFakeTime)
afterEach(() => {
  for (const counter of made.splice(0)) counter.destroy()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'wakeLock')
})

const trace = simulateWalk({ steps: 12, heading: 90, noise: 0.1 })
const facing = (degrees: number) => () => ({ alpha: 360 - degrees, beta: 10, gamma: 0 })

describe('permission', () => {
  it('counts without asking where the browser does not ask', async () => {
    const phone = fakeSensors()
    const counter = createStepCounter()
    expect(counter.getSnapshot().permission).toEqual({ motion: 'granted', compass: 'granted' })
    await counter.requestPermission()
    expect(phone.asked).toEqual([])
    counter.start()
    phone.walk(trace, facing(90))
    expect(counter.stop().steps).toHaveLength(12)
    expect(counter.getSnapshot()).toMatchObject({ status: 'done', reason: 'stopped', steps: 12 })
  })

  it('asks for both sensors in the same tap', async () => {
    const phone = fakeSensors({ motion: 'granted', compass: 'granted' })
    const counter = createStepCounter()
    expect(counter.getSnapshot().permission).toEqual({ motion: 'prompt', compass: 'prompt' })
    const asking = counter.requestPermission()
    // Checked before anything is awaited, which is the part Safari cares about.
    expect(phone.asked).toEqual(['DeviceMotionEvent', 'DeviceOrientationEvent'])
    expect(await asking).toEqual({ motion: 'granted', compass: 'granted' })
    expect(counter.getSnapshot().reason).toBeNull()
  })

  it('asks for the compass that measures from north, where there is one', async () => {
    const chrome = fakeSensors({ motion: 'granted', compass: 'granted' })
    await createStepCounter().requestPermission()
    expect(chrome.askedForNorth).toEqual([true])
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    const safari = fakeSensors({ motion: 'granted', compass: 'granted', absoluteEvent: false })
    await createStepCounter().requestPermission()
    expect(safari.askedForNorth).toEqual([false])
  })

  it('asks once when called twice', async () => {
    const phone = fakeSensors({ motion: 'granted', compass: 'granted' })
    const counter = createStepCounter()
    await Promise.all([counter.requestPermission(), counter.requestPermission()])
    expect(phone.asked).toHaveLength(2)
  })

  it('does not ask for a compass it will not use', async () => {
    const phone = fakeSensors({ motion: 'granted', compass: 'granted' })
    await createStepCounter({ compass: false }).requestPermission()
    expect(phone.asked).toEqual(['DeviceMotionEvent'])
  })

  it('reports a refusal and does not start', async () => {
    const phone = fakeSensors({ motion: 'denied', compass: 'denied' })
    const counter = createStepCounter()
    await counter.requestPermission()
    expect(counter.getSnapshot().reason).toBe('denied')
    counter.start()
    expect(counter.getSnapshot()).toMatchObject({ status: 'idle', reason: 'denied' })
    expect(phone.listeners()).toBe(0)
    counter.reset()
    expect(counter.getSnapshot().reason).toBe('denied')
  })

  it('keeps counting when only the compass is refused', async () => {
    const phone = fakeSensors({ motion: 'granted', compass: 'denied' })
    const counter = createStepCounter()
    await counter.requestPermission()
    expect(counter.getSnapshot()).toMatchObject({
      permission: { motion: 'granted', compass: 'denied' },
      reason: null
    })
    counter.start()
    phone.walk(trace, facing(90))
    const walk = counter.stop()
    expect(walk.steps).toHaveLength(12)
    expect(walk).toMatchObject({ bearing: null, direction: 'none' })
    expect(walk.straight).toBe(walk.path)
  })

  it('can ask again when there was no tap', async () => {
    fakeSensors({ motion: 'no-tap', compass: 'no-tap' })
    const counter = createStepCounter()
    await counter.requestPermission()
    expect(counter.getSnapshot()).toMatchObject({
      permission: { motion: 'prompt', compass: 'prompt' },
      reason: 'needs-permission'
    })
  })

  it('says so when started before asking', () => {
    fakeSensors({ motion: 'granted', compass: 'granted' })
    const counter = createStepCounter()
    counter.start()
    expect(counter.getSnapshot()).toMatchObject({ status: 'idle', reason: 'needs-permission' })
  })

  it('tells an insecure page from an unsupported browser', () => {
    fakeSensors({ motion: 'missing', compass: 'missing', secure: false })
    expect(createStepCounter().getSnapshot().reason).toBe('insecure')
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    fakeSensors({ motion: 'missing', compass: 'missing' })
    const counter = createStepCounter()
    expect(counter.getSnapshot()).toMatchObject({
      reason: 'unsupported',
      permission: { motion: 'unavailable', compass: 'unavailable' }
    })
    counter.start()
    expect(counter.getSnapshot().status).toBe('idle')
  })
})

describe('a walk', () => {
  it('matches the same trace worked out directly', () => {
    const phone = fakeSensors()
    const counter = createStepCounter({ k: 0.44 })
    counter.start()
    phone.walk(trace, facing(90))
    const walk = counter.stop()
    expect(walk.bearing).toBeCloseTo(90, 5)
    expect(walk).toEqual(estimateWalk(counter.getSamples(), { k: 0.44 }))
  })

  it('updates about three times a second, and not on every reading', () => {
    const phone = fakeSensors()
    const counter = createStepCounter()
    const states: StepState[] = []
    counter.subscribe(state => states.push(state))
    counter.start()
    phone.walk(trace)
    const seconds = trace[trace.length - 1].t
    expect(states.length).toBeGreaterThan(seconds * 2)
    expect(states.length).toBeLessThan(seconds * 3 + 3)
    const steps = states.map(s => s.steps)
    expect(steps).toEqual([...steps].sort((a, b) => a - b))
  })

  it('keeps the same snapshot until something changes', () => {
    const phone = fakeSensors()
    const counter = createStepCounter()
    const before = counter.getSnapshot()
    expect(counter.getSnapshot()).toBe(before)
    counter.reset()
    expect(counter.getSnapshot()).toBe(before)
    counter.start()
    phone.walk(trace)
    counter.stop()
    const done = counter.getSnapshot()
    vi.advanceTimersByTime(5000)
    counter.stop()
    expect(counter.getSnapshot()).toBe(done)
    expect(Object.isFrozen(done)).toBe(true)
    expect(before.status).toBe('idle')
  })

  it('reports no signal when no reading comes in 2 seconds', () => {
    const phone = fakeSensors()
    const counter = createStepCounter()
    counter.start()
    phone.emptyMotion()
    vi.advanceTimersByTime(1999)
    expect(counter.getSnapshot().status).toBe('walking')
    vi.advanceTimersByTime(1)
    expect(counter.getSnapshot()).toMatchObject({ status: 'done', reason: 'no-signal', steps: 0 })
    expect(phone.listeners()).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('reports no signal when stopped before any reading', () => {
    fakeSensors()
    const counter = createStepCounter()
    counter.start()
    expect(counter.stop().steps).toEqual([])
    expect(counter.getSnapshot().reason).toBe('no-signal')
  })

  it('stops at the time limit and keeps the result', () => {
    const phone = fakeSensors()
    const counter = createStepCounter({ maxDuration: 4000 })
    counter.start()
    phone.walk(trace)
    const state = counter.getSnapshot()
    expect(state).toMatchObject({ status: 'done', reason: 'time-limit' })
    expect(state.steps).toBeGreaterThan(2)
    expect(counter.stop()).toBe(state.result)
    expect(counter.getSnapshot().reason).toBe('time-limit')
    expect(phone.listeners()).toBe(0)
  })

  it('stops at the time limit even if readings have dried up', () => {
    const phone = fakeSensors()
    const counter = createStepCounter()
    counter.start()
    phone.walk(trace)
    vi.advanceTimersByTime(300_000)
    expect(counter.getSnapshot()).toMatchObject({
      status: 'done',
      reason: 'time-limit',
      steps: 12,
      interrupted: true
    })
  })

  it('accepts a limit longer than a timer can hold', () => {
    const phone = fakeSensors()
    const counter = createStepCounter({ maxDuration: Infinity })
    counter.start()
    phone.walk(trace)
    expect(counter.getSnapshot().status).toBe('walking')
    counter.destroy()
  })

  it('stops after 60,000 readings', () => {
    fakeSensors()
    const counter = createStepCounter({
      source: emit => {
        for (let i = 0; i <= 60_000; i++) emit({ t: i / 1e6, mag: 9.8, heading: null })
        return () => {}
      }
    })
    counter.start()
    expect(counter.getSnapshot()).toMatchObject({ status: 'done', reason: 'time-limit' })
    expect(counter.getSamples()).toHaveLength(60_000)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('applies a new k during and after a walk', () => {
    const phone = fakeSensors()
    const counter = createStepCounter({ k: 0.4, publishInterval: 0 })
    counter.start()
    phone.walk(trace)
    const before = counter.getSnapshot()
    counter.setOptions({ k: 0.8 })
    const after = counter.getSnapshot()
    expect(after.status).toBe('walking')
    expect(after.steps).toBe(before.steps)
    expect(after.path).toBeCloseTo(before.path * 2, 10)
    const walked = counter.stop().path
    counter.setOptions({ k: 0.4 })
    expect(counter.getSnapshot().path).toBeCloseTo(walked / 2, 10)
  })

  it('ignores other option changes until the next walk', () => {
    const phone = fakeSensors()
    const counter = createStepCounter()
    counter.start()
    counter.setOptions({ compass: false, maxDuration: 1 })
    phone.walk(trace, facing(90))
    expect(counter.stop().bearing).toBeCloseTo(90, 5)
    counter.start()
    vi.advanceTimersByTime(1)
    expect(counter.getSnapshot()).toMatchObject({ status: 'done', reason: 'time-limit' })
  })

  it('explains bad options', () => {
    fakeSensors()
    expect(() => createStepCounter({ k: -0.5 })).toThrow(/k must be a number above 0, but got -0.5/)
    expect(() => createStepCounter({ maxDuration: -1 })).toThrow(/maxDuration/)
    expect(() => createStepCounter().setOptions({ k: 0 })).toThrow(/k must be/)
    expect(() => createStepCounter({ compass: false }).watchOrientation()).toThrow(/compass: true/)
  })
})

describe('the compass', () => {
  const begin = (options: Parameters<typeof fakeSensors>[0]) => {
    const phone = fakeSensors(options)
    const counter = createStepCounter({ publishInterval: 0 })
    counter.start()
    return { phone, counter }
  }

  it('keeps full precision', () => {
    const { phone, counter } = begin({})
    phone.orient({ alpha: 123.456, beta: 12.34, gamma: 0 })
    const state = counter.getSnapshot()
    expect(state.heading).toBeCloseTo(236.544, 10)
    expect(state.tilt).toBeCloseTo(12.34, 10)
    expect(state.headingAbsolute).toBe(true)
  })

  it('never calls a relative heading a bearing', () => {
    const { phone, counter } = begin({ absoluteEvent: false })
    phone.walk(trace, facing(90))
    expect(counter.getSnapshot()).toMatchObject({ headingAbsolute: false, bearing: null })
    const walk = counter.stop()
    expect(walk).toMatchObject({ bearing: null, direction: 'relative' })
    expect(walk.track).toHaveLength(13)
  })

  it('trusts a plain event that says it is absolute', () => {
    const { phone, counter } = begin({ absoluteEvent: false })
    phone.walk(trace, () => ({ ...facing(90)(), absolute: true }))
    expect(counter.stop().bearing).toBeCloseTo(90, 5)
  })

  it('reads the iOS heading, and skips it when its accuracy is negative', () => {
    const { phone, counter } = begin({ absoluteEvent: false })
    const heading = () => counter.getSnapshot().heading
    phone.orient({ webkitCompassHeading: 47.5, webkitCompassAccuracy: 10, alpha: 200 })
    expect(heading()).toBe(47.5)
    expect(counter.getSnapshot().headingAbsolute).toBe(true)
    phone.orient({ webkitCompassHeading: 180, webkitCompassAccuracy: -1, alpha: 200 })
    expect(heading()).toBe(47.5)
    phone.motion(9.8)
    vi.advanceTimersByTime(2001)
    phone.orient({ webkitCompassHeading: 180, webkitCompassAccuracy: -1, alpha: 200 })
    expect(heading()).toBeNull()
    expect(counter.getSnapshot().headingAbsolute).toBe(false)
  })

  it('keeps the direction when the compass wakes up late', () => {
    const { phone, counter } = begin({})
    phone.walk(trace, s => (s.t < 1.5 ? {} : facing(90)()))
    expect(counter.stop().bearing).toBeCloseTo(90, 5)
  })

  it('stays live outside a walk only while something is watching', () => {
    const phone = fakeSensors()
    const counter = createStepCounter()
    expect(phone.listeners()).toBe(0)
    const unwatch = counter.watchOrientation()
    const unwatchToo = counter.watchOrientation()
    phone.orient({ alpha: 350, beta: 40, gamma: 0 })
    expect(counter.getSnapshot()).toMatchObject({ status: 'idle', heading: 10 })
    expect(counter.getSnapshot().tilt).toBeCloseTo(40, 10)
    counter.start()
    phone.walk(trace)
    counter.stop()
    expect(phone.listensTo('deviceorientationabsolute')).toBe(true)
    unwatch()
    unwatch()
    expect(phone.listeners()).toBe(1)
    unwatchToo()
    expect(phone.listeners()).toBe(0)
    expect(counter.getSnapshot()).toMatchObject({ heading: null, tilt: null })
  })
})

describe('a hidden page', () => {
  it('flags the walk and does not invent steps', () => {
    const phone = fakeSensors()
    const counter = createStepCounter()
    counter.start()
    phone.walk(trace)
    phone.hide(true)
    expect(counter.getSnapshot()).toMatchObject({ status: 'walking', interrupted: true })
    vi.advanceTimersByTime(60_000)
    phone.hide(false)
    phone.walk(trace)
    const walk = counter.stop()
    expect(walk.interrupted).toBe(true)
    expect(walk.steps).toHaveLength(24)
    counter.start()
    expect(counter.getSnapshot().interrupted).toBe(false)
  })

  it('does not blame the sensor for the silence', () => {
    const phone = fakeSensors()
    const counter = createStepCounter()
    counter.start()
    phone.hide(true)
    vi.advanceTimersByTime(10_000)
    expect(counter.getSnapshot().status).toBe('walking')
    phone.hide(false)
    vi.advanceTimersByTime(2000)
    expect(counter.getSnapshot().reason).toBe('no-signal')
  })

  it('flags readings that stopped before the walk did', () => {
    const phone = fakeSensors()
    const counter = createStepCounter()
    counter.start()
    phone.walk(trace)
    vi.advanceTimersByTime(3000)
    expect(counter.stop().interrupted).toBe(true)
  })
})

describe('wake lock', () => {
  const addWakeLock = (request: () => Promise<unknown>) =>
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })
  const settle = () => vi.advanceTimersByTimeAsync(0)

  it('holds the screen on for the walk, and again after the page was hidden', async () => {
    const phone = fakeSensors()
    const release = vi.fn(async () => {})
    const request = vi.fn(async () => ({ release }))
    addWakeLock(request)
    const counter = createStepCounter({ wakeLock: true })
    counter.start()
    await settle()
    expect(request).toHaveBeenCalledTimes(1)
    phone.hide(true)
    phone.hide(false)
    await settle()
    expect(request).toHaveBeenCalledTimes(2)
    counter.stop()
    expect(release).toHaveBeenCalled()
    expect(phone.listeners()).toBe(0)
  })

  it('lets go of a lock that arrives after the walk ended', async () => {
    fakeSensors()
    const release = vi.fn(async () => {})
    addWakeLock(async () => ({ release }))
    const counter = createStepCounter({ wakeLock: true })
    counter.start()
    counter.stop()
    expect(release).not.toHaveBeenCalled()
    await settle()
    expect(release).toHaveBeenCalledTimes(1)
  })

  it('carries on where it is missing or refused', async () => {
    const phone = fakeSensors()
    for (const refuse of [undefined, () => Promise.reject(new Error('low battery'))]) {
      if (refuse) addWakeLock(refuse)
      const counter = createStepCounter({ wakeLock: true })
      counter.start()
      await settle()
      phone.motion(9.8)
      expect(counter.getSnapshot().status).toBe('walking')
      counter.destroy()
    }
  })
})

describe('clean-up and calling order', () => {
  it('lets go of everything on destroy', () => {
    const phone = fakeSensors()
    const counter = createStepCounter({ wakeLock: true })
    const listener = vi.fn()
    counter.subscribe(listener)
    counter.watchOrientation()
    counter.start()
    phone.walk(trace, facing(90))
    expect(phone.listeners()).toBeGreaterThan(2)
    listener.mockClear()
    counter.destroy()
    expect(phone.listeners()).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
    expect(listener).not.toHaveBeenCalled()
    expect(counter.getSnapshot()).toMatchObject({ status: 'done', steps: 12 })
  })

  it('stays off after destroy', async () => {
    const phone = fakeSensors({ motion: 'granted', compass: 'granted' })
    const counter = createStepCounter()
    const asking = counter.requestPermission()
    counter.destroy()
    await asking
    counter.start()
    counter.watchOrientation()()
    counter.subscribe(() => {})()
    counter.reset()
    counter.stop()
    counter.destroy()
    await counter.requestPermission()
    expect(phone.listeners()).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
    expect(counter.getSnapshot().status).toBe('idle')
  })

  it('accepts calls twice and in any order', () => {
    const phone = fakeSensors()
    const counter = createStepCounter()
    expect(counter.stop().steps).toEqual([])
    expect(counter.getSnapshot()).toMatchObject({ status: 'idle', reason: null })
    counter.reset()
    counter.start()
    phone.walk(trace)
    counter.start()
    expect(counter.getSamples().length).toBe(trace.length)
    expect(counter.getSamples(trace.length - 3)).toEqual(counter.getSamples().slice(-3))
    const first = counter.stop()
    expect(counter.stop()).toBe(first)
    counter.reset()
    counter.reset()
    expect(counter.getSnapshot()).toMatchObject({ status: 'idle', steps: 0, distance: 0 })
    expect(counter.getSamples()).toEqual([])
  })

  it('survives a listener that stops the walk as it starts', () => {
    const phone = fakeSensors()
    const counter = createStepCounter()
    counter.subscribe(state => state.status === 'walking' && counter.stop())
    counter.start()
    expect(counter.getSnapshot().status).toBe('done')
    expect(phone.listeners()).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('throws a walk away when reset part way', () => {
    const phone = fakeSensors()
    const counter = createStepCounter()
    counter.start()
    phone.walk(trace)
    counter.reset()
    expect(counter.getSnapshot()).toMatchObject({ status: 'idle', steps: 0, reason: null })
    expect(phone.listeners()).toBe(0)
  })
})

describe('a custom source', () => {
  it('plays a simulated walk through the same counter', () => {
    const phone = fakeSensors({ motion: 'missing', compass: 'missing' })
    const counter = createStepCounter({ source: replayWalk(trace) })
    expect(counter.getSnapshot().reason).toBeNull()
    counter.start()
    vi.advanceTimersByTime(3000)
    expect(counter.getSnapshot().heading).not.toBeNull()
    expect(counter.getSnapshot().steps).toBeLessThan(12)
    vi.advanceTimersByTime(10_000)
    expect(counter.getSnapshot()).toMatchObject({ status: 'walking', steps: 12 })
    expect(counter.stop()).toEqual(estimateWalk(trace))
    expect(counter.getSnapshot().heading).toBeNull()
    expect(phone.listeners()).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('plays faster than real time', () => {
    fakeSensors()
    const counter = createStepCounter({ source: replayWalk(trace, { speed: 10 }) })
    counter.start()
    vi.advanceTimersByTime(1000)
    expect(counter.stop().steps).toHaveLength(12)
    expect(() => replayWalk(trace, { speed: 0 })).toThrow(/speed/)
  })

  it('drops a broken reading', () => {
    fakeSensors()
    const broken = [...trace]
    broken.splice(100, 0, { ...trace[100], mag: NaN })
    const counter = createStepCounter({ source: replayWalk(broken) })
    counter.start()
    vi.advanceTimersByTime(20_000)
    expect(counter.stop().steps).toHaveLength(12)
  })

  it('can be swapped in after the sensors turn out to be missing', () => {
    fakeSensors({ motion: 'missing', compass: 'missing' })
    const counter = createStepCounter()
    expect(counter.getSnapshot().reason).toBe('unsupported')
    counter.setOptions({ source: replayWalk(trace) })
    expect(counter.getSnapshot().reason).toBeNull()
    counter.setOptions({ source: undefined })
    expect(counter.getSnapshot().reason).toBe('unsupported')
  })
})
