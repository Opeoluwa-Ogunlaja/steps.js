// @vitest-environment jsdom
import { act, cleanup, render, renderHook } from '@testing-library/react'
import { StrictMode, useEffect } from 'react'
import { hydrateRoot, type Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { calibrateStride, estimateWalk, replayWalk, simulateWalk } from '../src/index'
import { useSteps, useStride, type UseSteps } from '../src/react'
import { fakeSensors, useFakeTime } from './helpers/sensors'

beforeEach(useFakeTime)
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
})

const trace = simulateWalk({ steps: 12, heading: 90, noise: 0.1 })
const strict = { wrapper: StrictMode }

describe('useSteps', () => {
  it('counts a walk', () => {
    const phone = fakeSensors()
    const { result } = renderHook(() => useSteps())
    expect(result.current).toMatchObject({ status: 'idle', steps: 0 })
    act(() => result.current.start())
    expect(result.current.status).toBe('walking')
    act(() => phone.walk(trace, () => ({ alpha: 270, beta: 0, gamma: 0 })))
    act(() => void result.current.stop())
    expect(result.current).toMatchObject({ status: 'done', steps: 12, reason: 'stopped' })
    expect(result.current.bearing).toBeCloseTo(90, 5)
    expect(result.current.getSamples()).toHaveLength(trace.length)
    act(() => result.current.reset())
    expect(result.current.status).toBe('idle')
  })

  it('works in StrictMode and leaves nothing behind', () => {
    const phone = fakeSensors()
    const { result, unmount } = renderHook(() => useSteps(), strict)
    act(() => result.current.start())
    act(() => phone.walk(trace))
    expect(result.current.steps).toBe(12)
    unmount()
    expect(phone.listeners()).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('watches tilt from an effect, even when StrictMode runs it twice', () => {
    const phone = fakeSensors()
    const { result, unmount } = renderHook(() => {
      const steps = useSteps()
      const { watchOrientation } = steps
      useEffect(() => watchOrientation(), [watchOrientation])
      return steps
    }, strict)
    act(() => phone.orient({ alpha: 0, beta: 33, gamma: 0 }))
    expect(result.current.tilt).toBeCloseTo(33, 10)
    unmount()
    expect(phone.listeners()).toBe(0)
  })

  it('lets go of the sensors when unmounted during a walk', () => {
    const phone = fakeSensors()
    const { result, unmount } = renderHook(() => useSteps({ wakeLock: true }))
    act(() => result.current.start())
    act(() => phone.walk(trace))
    expect(phone.listeners()).toBeGreaterThan(0)
    unmount()
    expect(phone.listeners()).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not start a walk after unmounting', async () => {
    const phone = fakeSensors({ motion: 'granted', compass: 'granted' })
    const { result, unmount } = renderHook(() => useSteps())
    const { requestPermission, start, watchOrientation } = result.current
    const tap = requestPermission().then(() => {
      start()
      watchOrientation()
    })
    unmount()
    await tap
    expect(phone.listeners()).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('keeps the same functions between renders', () => {
    const phone = fakeSensors()
    const { result, rerender } = renderHook(({ k }) => useSteps({ k }), {
      initialProps: { k: 0.4 }
    })
    const functions = (steps: UseSteps) => [
      steps.requestPermission,
      steps.start,
      steps.stop,
      steps.reset,
      steps.getSamples,
      steps.watchOrientation
    ]
    const before = result.current
    rerender({ k: 0.4 })
    expect(result.current).toBe(before)
    rerender({ k: 0.5 })
    act(() => result.current.start())
    act(() => phone.walk(trace))
    expect(result.current).not.toBe(before)
    functions(result.current).forEach((fn, i) => expect(fn).toBe(functions(before)[i]))
  })

  it('applies a new k during a walk without restarting it', () => {
    const phone = fakeSensors()
    const { result, rerender } = renderHook(({ k }) => useSteps({ k, publishInterval: 0 }), {
      initialProps: { k: 0.4 } as { k?: number }
    })
    act(() => result.current.start())
    act(() => phone.walk(trace))
    const { path, steps } = result.current
    rerender({ k: 0.8 })
    expect(result.current).toMatchObject({ status: 'walking', steps })
    expect(result.current.path).toBeCloseTo(path * 2, 10)
    rerender({ k: undefined })
    expect(result.current.path).toBeCloseTo(path * (0.5 / 0.4), 10)
  })

  it('accepts a source made during render', () => {
    fakeSensors({ motion: 'missing', compass: 'missing' })
    const { result } = renderHook(() => useSteps({ source: replayWalk(trace, { speed: 10 }) }))
    act(() => result.current.start())
    act(() => void vi.advanceTimersByTime(1000))
    act(() => void result.current.stop())
    expect(result.current.steps).toBe(12)
  })
})

describe('useStride', () => {
  const stride = calibrateStride(estimateWalk(trace), 8)!

  it('starts from the default and remembers a calibration', () => {
    const { result } = renderHook(() => useStride(), strict)
    expect(result.current).toMatchObject({ k: 0.5, calibration: null })
    expect(result.current.calibrate(estimateWalk(trace), 8)?.k).toBe(stride.k)
    expect(result.current.calibration).toBeNull()
    act(() => void result.current.save(stride))
    expect(result.current).toMatchObject({ k: stride.k, calibration: stride })
    expect(renderHook(() => useStride()).result.current.k).toBe(stride.k)
    act(() => result.current.clear())
    expect(result.current.k).toBe(0.5)
  })

  it('updates every component that uses the same stride', () => {
    const one = renderHook(() => useStride())
    const two = renderHook(() => useStride())
    const other = renderHook(() => useStride({ key: 'someone else' }))
    const { save, clear, calibrate } = two.result.current
    act(() => void one.result.current.save(stride))
    expect(two.result.current.k).toBe(stride.k)
    expect(other.result.current.k).toBe(0.5)
    expect(two.result.current).toMatchObject({ save, clear, calibrate })
    act(() => clear())
    expect(one.result.current.calibration).toBeNull()
  })

  it('saves somewhere else when asked', () => {
    const items = new Map<string, string>()
    const storage = {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
      removeItem: (key: string) => void items.delete(key)
    }
    const { result } = renderHook(() => useStride({ storage }))
    act(() => void result.current.save(stride))
    expect(items.size).toBe(1)
    expect(result.current.k).toBe(stride.k)
    expect(localStorage).toHaveLength(0)
  })
})

describe('hydration', () => {
  function Page() {
    const { k } = useStride()
    const { permission, steps } = useSteps({ k })
    return <p>{`${permission.motion} ${steps} ${k}`}</p>
  }

  it('matches the server first, then shows what the browser knows', () => {
    fakeSensors()
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    localStorage.setItem('steps.js:stride', JSON.stringify({ k: 0.61 }))
    const root = document.createElement('div')
    root.innerHTML = renderToString(<Page />)
    expect(root.textContent).toBe('unknown 0 0.5')
    let app!: Root
    act(() => {
      app = hydrateRoot(root, <Page />)
    })
    expect(root.textContent).toBe('granted 0 0.61')
    expect(error).not.toHaveBeenCalled()
    act(() => app.unmount())
  })

  it('renders twice in one tree without sharing a counter', () => {
    const phone = fakeSensors()
    const seen: UseSteps[] = []
    const One = ({ i }: { i: number }) => {
      seen[i] = useSteps()
      return null
    }
    render(
      <>
        <One i={0} />
        <One i={1} />
      </>
    )
    act(() => seen[0].start())
    act(() => phone.walk(trace))
    expect(seen.map(s => s.steps)).toEqual([12, 0])
  })
})
