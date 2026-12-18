// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { calibrateStride, createStrideStore, estimateWalk, simulateWalk } from '../src/index'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
})

const walk = estimateWalk(simulateWalk({ steps: 14 }))
const stride = calibrateStride(walk, 10)!

describe('stride storage', () => {
  it('remembers a calibration', () => {
    expect(stride).toMatchObject({ distance: 10, steps: 14 })
    const store = createStrideStore()
    expect(store.get()).toBeNull()
    expect(store.save(stride)).toBe(true)
    expect(store.get()).toBe(store.get())
    expect(createStrideStore().get()).toEqual(stride)
    expect(createStrideStore({ key: 'someone else' }).get()).toBeNull()
    store.clear()
    expect(createStrideStore().get()).toBeNull()
  })

  it('ignores saved values that make no sense', () => {
    for (const text of ['not json', '{"k":9}', '{"k":"0.5"}', '5', 'null']) {
      localStorage.setItem('steps.js:stride', text)
      expect(createStrideStore().get()).toBeNull()
    }
  })

  it('uses another place to save', () => {
    const items = new Map<string, string>()
    const storage = {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
      removeItem: (key: string) => void items.delete(key)
    }
    createStrideStore({ key: 'ada', storage }).save(stride)
    expect(createStrideStore({ key: 'ada', storage }).get()).toEqual(stride)
    expect(localStorage).toHaveLength(0)
  })

  it('lasts for the visit when storage is blocked', () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError')
    }
    const storage = { getItem: blocked, setItem: blocked, removeItem: blocked }
    const store = createStrideStore({ storage })
    expect(store.get()).toBeNull()
    expect(store.save(stride)).toBe(false)
    expect(store.get()).toEqual(stride)
    store.clear()
    expect(store.get()).toBeNull()
  })

  it('survives a browser that throws at the mention of localStorage', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')!
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('blocked', 'SecurityError')
      }
    })
    try {
      const store = createStrideStore()
      expect(store.get()).toBeNull()
      expect(store.save(stride)).toBe(false)
    } finally {
      Object.defineProperty(globalThis, 'localStorage', original)
    }
  })

  it('hears about changes here and in other tabs', () => {
    const store = createStrideStore()
    const listener = vi.fn()
    const unsubscribe = store.subscribe(listener)
    store.save(stride)
    expect(listener).toHaveBeenCalledTimes(1)
    localStorage.setItem('steps.js:stride', JSON.stringify({ ...stride, k: 0.6 }))
    window.dispatchEvent(new StorageEvent('storage', { key: 'steps.js:stride' }))
    expect(listener).toHaveBeenCalledTimes(2)
    expect(store.get()?.k).toBe(0.6)
    window.dispatchEvent(new StorageEvent('storage', { key: 'something else' }))
    expect(listener).toHaveBeenCalledTimes(2)
    unsubscribe()
    store.clear()
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('notices a change made while nobody was listening', () => {
    const store = createStrideStore()
    store.save(stride)
    createStrideStore().save({ ...stride, k: 0.7 })
    store.subscribe(() => {})()
    expect(store.get()?.k).toBe(0.7)
  })

  it('refuses a walk that cannot be used', () => {
    expect(calibrateStride(walk, 500)).toBeNull()
  })
})
