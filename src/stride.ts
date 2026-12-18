import { calibrate, K_RANGE, type WalkResult } from './walk'

/** A saved calibration. It belongs to one person holding one phone. */
export interface StrideCalibration {
  /** The stride constant to pass to a counter. */
  k: number
  /** The measured distance that was walked, in metres. */
  distance: number
  /** Steps counted over that distance. */
  steps: number
  /** When it was done, as an ISO date. */
  at: string
}

/** The part of `localStorage` that is needed. Pass your own object to keep strides elsewhere. */
export interface StrideStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** Settings for `createStrideStore`. */
export interface StrideStoreOptions {
  /** Name to save under. Use a different one for each person who shares the phone. */
  key?: string
  /** Where to save. Default `localStorage`. */
  storage?: StrideStorage
}

export interface StrideStore {
  /** The saved calibration, or `null`. The same object until it changes. */
  get(): StrideCalibration | null
  /**
   * Save a calibration. Returns `false` if the browser refused, in which case it
   * lasts until the page closes.
   */
  save(calibration: StrideCalibration): boolean
  /** Forget the saved calibration. */
  clear(): void
  /** Call `listener` when the calibration changes here or in another tab. Returns a function that stops. */
  subscribe(listener: () => void): () => void
}

export const DEFAULT_STRIDE_KEY = 'steps.js:stride'

function parse(text: string | null): StrideCalibration | null {
  try {
    const value = JSON.parse(text ?? 'null') as StrideCalibration | null
    // Anything can write to localStorage, so don't trust a K that calibration would refuse.
    return typeof value?.k === 'number' && value.k >= K_RANGE[0] && value.k <= K_RANGE[1]
      ? value
      : null
  } catch {
    return null
  }
}

/** Remember a calibrated stride between visits, even when the browser blocks storage. */
export function createStrideStore(options: StrideStoreOptions = {}): StrideStore {
  const { key = DEFAULT_STRIDE_KEY } = options
  const listeners = new Set<() => void>()
  let current: StrideCalibration | null = null
  /** The saved text `current` came from. Unset until storage has been read. */
  let text: string | null | undefined
  /** The browser refused the last change, so memory is right and storage is out of date. */
  let refused = false

  // Reading the localStorage property can itself throw when storage is blocked.
  const storage = () => options.storage ?? globalThis.localStorage

  function load() {
    if (refused) return
    let saved: string | null = null
    try {
      saved = storage().getItem(key)
    } catch {
      // Blocked storage. There is nothing to read.
    }
    if (saved === text) return
    text = saved
    current = parse(saved)
  }

  function notify() {
    for (const listener of [...listeners]) listener()
  }

  /** Change the calibration in memory and in storage. Returns whether storage took it. */
  function change(next: StrideCalibration | null): boolean {
    current = next
    text = next && JSON.stringify(next)
    try {
      if (text === null) storage().removeItem(key)
      else storage().setItem(key, text)
      refused = false
    } catch {
      refused = true
    }
    notify()
    return !refused
  }

  function onOtherTab(event: StorageEvent) {
    // A null key means everything was cleared.
    if (event.key !== null && event.key !== key) return
    refused = false
    load()
    notify()
  }

  return {
    get() {
      if (text === undefined) load()
      return current
    },
    save: calibration => change({ ...calibration }),
    clear: () => void change(null),
    subscribe(listener) {
      if (!listeners.size) {
        // Another tab may have changed it while nobody here was listening.
        load()
        if (!options.storage && typeof window !== 'undefined')
          window.addEventListener('storage', onOtherTab)
      }
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
        if (!listeners.size && typeof window !== 'undefined')
          window.removeEventListener('storage', onOtherTab)
      }
    }
  }
}

/**
 * Turn a walk over a known distance into a calibration ready to save, or `null`
 * if the walk can't support one.
 */
export function calibrateStride(walk: WalkResult, metres: number): StrideCalibration | null {
  const k = calibrate(walk, metres)
  return k === null
    ? null
    : { k, distance: metres, steps: walk.steps.length, at: new Date().toISOString() }
}
