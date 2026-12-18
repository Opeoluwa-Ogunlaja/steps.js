import type { WalkSample } from './walk'

/**
 * Something that sends motion readings to a counter in place of the phone's
 * own sensors. It is called when a walk starts. It returns a function that
 * stops the readings.
 *
 * Each sample's `t` is in seconds and must not go backwards. Headings are taken
 * to be measured from north. Send `null` if yours are not.
 */
export type SampleSource = (emit: (sample: WalkSample) => void) => () => void

/**
 * Play a recorded or simulated trace into a counter, in its own time. `speed` 2
 * plays it twice as fast.
 */
export function replayWalk(
  samples: readonly WalkSample[],
  options: { speed?: number } = {}
): SampleSource {
  const { speed = 1 } = options
  if (!(speed > 0)) throw new RangeError('steps.js: replayWalk needs a speed above 0.')
  return emit => {
    const began = performance.now()
    const first = samples[0]?.t ?? 0
    let next = 0
    let stopped = false
    const timer = setInterval(() => {
      const now = first + ((performance.now() - began) / 1000) * speed
      // Sending a sample can end the walk, so check between samples as well.
      while (!stopped && next < samples.length && samples[next].t <= now) emit(samples[next++])
      if (next >= samples.length) clearInterval(timer)
    }, 16)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }
}
