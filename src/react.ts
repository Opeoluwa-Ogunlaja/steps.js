'use client'

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import {
  createStepCounter,
  SERVER_STATE,
  type StepCounter,
  type StepCounterOptions,
  type StepState
} from './counter'
import {
  calibrateStride,
  createStrideStore,
  DEFAULT_STRIDE_KEY,
  type StrideCalibration,
  type StrideStorage,
  type StrideStore,
  type StrideStoreOptions
} from './stride'
import { DEFAULT_K, type WalkResult } from './walk'

export type { StepCounterOptions, StepState } from './counter'
export type { StrideCalibration, StrideStorage, StrideStoreOptions } from './stride'
export type { WalkResult, WalkSample } from './walk'

/** What `useSteps` returns: the counter's state and the functions that control it. */
export type UseSteps = StepState &
  Pick<
    StepCounter,
    'requestPermission' | 'start' | 'stop' | 'reset' | 'getSamples' | 'watchOrientation'
  >

/**
 * One counter for the life of a component. React may unmount and mount a
 * component again, as StrictMode does on purpose, and a destroyed counter can't
 * be reused. So the counter is made afresh whenever the component subscribes.
 */
function createHost(initial: StepCounterOptions) {
  let options = initial
  let counter: StepCounter | undefined
  let mounted = false
  const current = () => (counter ??= createStepCounter(options))

  return {
    getSnapshot: () => current().getSnapshot(),
    subscribe(listener: () => void) {
      mounted = true
      const unsubscribe = current().subscribe(listener)
      return () => {
        unsubscribe()
        mounted = false
        counter?.destroy()
        counter = undefined
      }
    },
    setOptions(next: StepCounterOptions) {
      options = next
      counter?.setOptions(next)
    },
    controls: {
      requestPermission: () => current().requestPermission(),
      // A tap handler can outlive its component while a permission prompt is open.
      // Starting then would leave a walk running with nobody to stop it.
      start: () => {
        if (mounted) current().start()
      },
      stop: () => current().stop(),
      reset: () => current().reset(),
      getSamples: (from?: number) => current().getSamples(from),
      watchOrientation: () => (mounted ? current().watchOrientation() : () => {})
    }
  }
}

/**
 * Count steps in a component. Takes the same options as `createStepCounter`.
 * Changing `k` during a walk applies without restarting it.
 */
export function useSteps(options: StepCounterOptions = {}): UseSteps {
  const { k, compass, wakeLock, maxDuration, publishInterval, source } = options
  const [host] = useState(() => createHost(options))
  const state = useSyncExternalStore(host.subscribe, host.getSnapshot, () => SERVER_STATE)

  useEffect(() => {
    host.setOptions({ k, compass, wakeLock, maxDuration, publishInterval, source })
  }, [host, k, compass, wakeLock, maxDuration, publishInterval, source])

  return useMemo(() => ({ ...state, ...host.controls }), [state, host])
}

export interface UseStride {
  /** The calibrated stride constant, or 0.5 until there is one. Pass it to `useSteps`. */
  k: number
  /** The saved calibration, or `null`. */
  calibration: StrideCalibration | null
  /** Work out a calibration from a walk over a known distance. Doesn't save it. */
  calibrate(walk: WalkResult, metres: number): StrideCalibration | null
  /** Save a calibration. Returns `false` if the browser refused to store it. */
  save(calibration: StrideCalibration): boolean
  /** Forget the saved calibration. */
  clear(): void
}

// Components that use the same key share one store, so saving in one updates the rest.
const browserStores = new Map<string, StrideStore>()
const customStores = new WeakMap<StrideStorage, Map<string, StrideStore>>()

function sharedStore(key: string, storage: StrideStorage | undefined): StrideStore {
  let stores = browserStores
  if (storage) {
    stores = customStores.get(storage) ?? new Map<string, StrideStore>()
    customStores.set(storage, stores)
  }
  let store = stores.get(key)
  if (!store) stores.set(key, (store = createStrideStore({ key, storage })))
  return store
}

/** Read, set and remember this person's stride on this phone. */
export function useStride(options: StrideStoreOptions = {}): UseStride {
  const { key = DEFAULT_STRIDE_KEY, storage } = options
  const store = sharedStore(key, storage)
  const calibration = useSyncExternalStore(store.subscribe, store.get, () => null)
  const save = useCallback((c: StrideCalibration) => store.save(c), [store])
  const clear = useCallback(() => store.clear(), [store])
  return useMemo(
    () => ({
      k: calibration?.k ?? DEFAULT_K,
      calibration,
      calibrate: calibrateStride,
      save,
      clear
    }),
    [calibration, save, clear]
  )
}
