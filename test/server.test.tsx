// Runs in plain Node, where there is no window, document or localStorage to fall back on.
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { createStepCounter, estimateWalk, replayWalk, simulateWalk } from '../src/index'
import { useSteps, useStride } from '../src/react'

describe('on a server', () => {
  it('has no browser to lean on', () => {
    expect(typeof window).toBe('undefined')
    expect(typeof document).toBe('undefined')
  })

  it('renders both hooks', () => {
    const Page = () => {
      const { k, calibration } = useStride()
      const { status, permission, reason } = useSteps({ k })
      return <p>{[status, permission.motion, String(reason), k, String(calibration)].join(' ')}</p>
    }
    expect(renderToString(<Page />)).toBe('<p>idle unknown null 0.5 null</p>')
  })

  it('creates a counter that quietly does nothing', async () => {
    const counter = createStepCounter()
    expect(await counter.requestPermission()).toEqual({ motion: 'unknown', compass: 'unknown' })
    counter.start()
    expect(counter.getSnapshot().status).toBe('idle')
    counter.destroy()
  })

  it('still counts a recorded walk', async () => {
    const trace = simulateWalk({ steps: 10 })
    const counter = createStepCounter({ source: replayWalk(trace, { speed: 40 }), wakeLock: true })
    counter.start()
    await new Promise(resolve => setTimeout(resolve, 400))
    expect(counter.stop()).toEqual(estimateWalk(trace))
    expect(counter.getSnapshot()).toMatchObject({ steps: 10, reason: 'stopped' })
  })
})
