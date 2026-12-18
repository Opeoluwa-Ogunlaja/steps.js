import { vi } from 'vitest'
import type { WalkSample } from '../../src/index'

type Answer = 'granted' | 'denied' | 'no-tap'

export interface FakeSensorOptions {
  /** `free`: no permission needed. `missing`: not in this browser. Otherwise, the answer to the prompt. */
  motion?: 'free' | 'missing' | Answer
  compass?: 'free' | 'missing' | Answer
  /** Whether the browser has the `deviceorientationabsolute` event. */
  absoluteEvent?: boolean
  secure?: boolean
}

const isOurs = (type: string) => /^device|^visibilitychange$/.test(type)

/** Put a phone's sensors behind jsdom's window, and count what listens to them. */
export function fakeSensors(options: FakeSensorOptions = {}) {
  const { motion = 'free', compass = 'free', absoluteEvent = true, secure = true } = options
  const asked: string[] = []
  const askedForNorth: (boolean | undefined)[] = []
  const listening = new Map<string, number>()
  const detach: (() => void)[] = []
  let hidden = false

  const define = (name: string, behaviour: 'free' | 'missing' | Answer) => {
    if (behaviour === 'missing') {
      vi.stubGlobal(name, undefined)
      return
    }
    const Sensor = class extends Event {}
    if (behaviour !== 'free')
      Object.assign(Sensor, {
        requestPermission: (absolute?: boolean) => {
          asked.push(name)
          if (name === 'DeviceOrientationEvent') askedForNorth.push(absolute)
          return behaviour === 'no-tap'
            ? Promise.reject(new DOMException('needs a user gesture', 'NotAllowedError'))
            : Promise.resolve(behaviour)
        }
      })
    vi.stubGlobal(name, Sensor)
  }
  define('DeviceMotionEvent', motion)
  define('DeviceOrientationEvent', compass)
  vi.stubGlobal('isSecureContext', secure)
  if (absoluteEvent) vi.stubGlobal('ondeviceorientationabsolute', null)
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)

  for (const target of [window, document] as EventTarget[]) {
    const add = target.addEventListener.bind(target)
    const remove = target.removeEventListener.bind(target)
    const active = new Map<string, Set<unknown>>()
    const change = (type: string, act: (set: Set<unknown>) => void) => {
      if (!isOurs(type)) return
      const set = active.get(type) ?? new Set()
      active.set(type, set)
      act(set)
      listening.set(type, set.size)
    }
    detach.push(() =>
      active.forEach((set, type) =>
        set.forEach(fn => target.removeEventListener(type, fn as EventListener))
      )
    )
    vi.spyOn(target, 'addEventListener').mockImplementation((type, fn, opts) => {
      change(type, set => set.add(fn))
      add(type, fn, opts)
    })
    vi.spyOn(target, 'removeEventListener').mockImplementation((type, fn, opts) => {
      change(type, set => set.delete(fn))
      remove(type, fn, opts)
    })
  }

  const send = (type: string, fields: object) => {
    const event = new Event(type)
    for (const [key, value] of Object.entries(fields)) Object.defineProperty(event, key, { value })
    window.dispatchEvent(event)
  }

  const phone = {
    asked,
    askedForNorth,
    /** Number of sensor and visibility listeners now attached. */
    listeners: () => [...listening.values()].reduce((a, b) => a + b, 0),
    listensTo: (type: string) => (listening.get(type) ?? 0) > 0,
    motion: (mag: number) =>
      send('devicemotion', { accelerationIncludingGravity: { x: 0, y: 0, z: mag } }),
    emptyMotion: () =>
      send('devicemotion', { accelerationIncludingGravity: { x: null, y: null, z: null } }),
    orient: (fields: object) =>
      send(absoluteEvent ? 'deviceorientationabsolute' : 'deviceorientation', {
        alpha: null,
        beta: null,
        gamma: null,
        absolute: false,
        ...fields
      }),
    hide(value: boolean) {
      hidden = value
      document.dispatchEvent(new Event('visibilitychange'))
    },
    /** Remove every listener, as closing the page would. */
    close: () => detach.forEach(remove => remove()),
    /** Feed a trace through the fake sensors in fake time. */
    walk(trace: WalkSample[], orientation?: (sample: WalkSample) => object) {
      let now = trace[0].t
      for (const sample of trace) {
        vi.advanceTimersByTime((sample.t - now) * 1000)
        now = sample.t
        if (orientation) phone.orient(orientation(sample))
        phone.motion(sample.mag)
      }
    }
  }
  return phone
}

export function useFakeTime() {
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date']
  })
}
