import { useMemo, useState } from 'react'
import { replayWalk, simulateWalk, type StepReason } from '@opeoluwa-ogunlaja/steps'
import { useSteps, useStride } from '@opeoluwa-ogunlaja/steps/react'

const MESSAGES: Record<StepReason, string> = {
  stopped: '',
  'time-limit': 'That walk reached 5 minutes, so it stopped by itself. The result is below.',
  'no-signal':
    'No motion reading arrived. This device may not have a sensor. Try a phone, or tick the simulated walk.',
  'needs-permission': 'Tap "Allow motion" first.',
  denied:
    'Motion access was refused. Allow it in the browser settings for this site, then reload the page.',
  unsupported: 'This browser has no motion sensor. Try a phone, or tick the simulated walk.',
  insecure: 'Phones only share their sensors with HTTPS pages. Open this page with https://.'
}

export function Pacer() {
  const [simulated, setSimulated] = useState(false)
  const [metres, setMetres] = useState('10')
  const [note, setNote] = useState('')
  const source = useMemo(
    () => (simulated ? replayWalk(simulateWalk({ steps: 14, heading: 60 })) : undefined),
    [simulated]
  )
  const stride = useStride()
  const { status, steps, distance, bearing, interrupted, reason, permission, result, ...walk } =
    useSteps({ k: stride.k, wakeLock: true, source })
  const walking = status === 'walking'

  const setStride = () => {
    const calibration = stride.calibrate(result, Number(metres))
    if (!calibration) {
      setNote('That walk can’t set your stride. Walk the whole distance in 4 steps or more.')
      return
    }
    stride.save(calibration)
    setNote(`Stride set from ${calibration.steps} steps.`)
  }

  return (
    <main>
      <h1>Pace a distance</h1>

      <p className="distance">{distance.toFixed(1)} m</p>
      <p>
        {steps} steps{bearing !== null && `, towards ${Math.round(bearing) % 360}°`}
      </p>

      {permission.motion === 'prompt' ? (
        <button onClick={walk.requestPermission}>Allow motion</button>
      ) : (
        <button onClick={walking ? walk.stop : walk.start}>{walking ? 'Stop' : 'Start'}</button>
      )}
      <label>
        <input
          type="checkbox"
          checked={simulated}
          disabled={walking}
          onChange={event => setSimulated(event.target.checked)}
        />
        Use a simulated walk
      </label>

      <p role="status">
        {reason && MESSAGES[reason]}
        {interrupted && ' The page was hidden during the walk, so some steps may be missing.'}
      </p>

      <section>
        <h2>Your stride</h2>
        <p>
          {stride.calibration
            ? `Set from a ${stride.calibration.distance} m walk.`
            : 'Not set, so distances are a rough guess. Walk a distance you have measured, then enter it here.'}
        </p>
        <label>
          Measured distance, in metres
          <input
            inputMode="decimal"
            value={metres}
            onChange={event => setMetres(event.target.value)}
          />
        </label>
        <button onClick={setStride} disabled={status !== 'done'}>
          Set my stride from this walk
        </button>
        {stride.calibration && <button onClick={stride.clear}>Forget it</button>}
        <p role="status">{note}</p>
      </section>
    </main>
  )
}
