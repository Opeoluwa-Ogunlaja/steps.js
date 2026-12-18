// The two small demos in the guide: setting a stride, and sighting a height.
import { explain, isPhone } from './messages.js'

const {
  calibrateStride,
  createStepCounter,
  createStrideStore,
  replayWalk,
  sightedHeight,
  simulateWalk
} = window.Steps

const stride = createStrideStore()
const SIMULATED_STEPS = 14

/** A counter with a button that allows, starts and stops, and a switch for a simulated walk. */
function setUpWalk(demo, { start, onDone }) {
  const find = name => demo.querySelector(`[data-ref="${name}"]`)
  const button = find('walk')
  const pretend = find('simulated')
  const counter = createStepCounter({ k: stride.get()?.k, wakeLock: true, publishInterval: 100 })
  const usePretend = () => {
    counter.reset()
    counter.setOptions({
      source: pretend.checked
        ? replayWalk(simulateWalk({ steps: SIMULATED_STEPS, cadence: 2, heading: 40, standing: 0.4 }))
        : undefined
    })
  }

  const render = state => {
    button.textContent =
      state.status === 'walking'
        ? 'Stop'
        : state.permission.motion === 'prompt'
          ? 'Allow motion sensors'
          : start
    pretend.disabled = state.status === 'walking'
    find('steps').textContent = `${state.steps} steps`
    find('message').textContent = explain(state)
  }
  let before = 'idle'
  counter.subscribe(state => {
    // A simulated walker stops on their own.
    if (pretend.checked && state.status === 'walking' && state.steps === SIMULATED_STEPS)
      queueMicrotask(() => counter.stop())
    render(state)
    if (state.status === 'done' && before !== 'done') onDone(state)
    before = state.status
  })
  button.addEventListener('click', async () => {
    const { status, permission } = counter.getSnapshot()
    if (status === 'walking') counter.stop()
    else if (permission.motion === 'prompt') await counter.requestPermission()
    else counter.start()
  })
  pretend.addEventListener('change', usePretend)
  pretend.checked = !isPhone()
  usePretend()
  render(counter.getSnapshot())
  return { counter, find }
}

function setUpCalibration(demo) {
  let proposed = null
  const { counter, find } = setUpWalk(demo, {
    start: 'Start walking',
    onDone(state) {
      if (!state.steps) return
      const metres = Number(find('metres').value)
      proposed = calibrateStride(state.result, metres)
      find('result').textContent = proposed
        ? `${proposed.steps} steps over ${metres} m gives k = ${proposed.k.toFixed(3)}.`
        : failure(state, metres)
      find('save').hidden = !proposed
    }
  })

  function failure({ steps, interrupted }, metres) {
    if (!(metres > 0)) return 'Type the distance you measured, in metres, then walk it again.'
    if (interrupted) return ''
    if (steps < 4) return `Only ${steps} steps were counted. Walk at least four.`
    return `${steps} steps over ${metres} m isn’t a stride anyone has. Check the distance, then walk all of it at your normal pace.`
  }

  const showSaved = () => {
    const saved = stride.get()
    find('saved').textContent = saved
      ? `Your stride on this phone: k = ${saved.k.toFixed(3)}, set over ${saved.distance} m.`
      : 'No stride saved yet. Distances use k = 0.5, which is a rough guess.'
    find('forget').hidden = !saved
  }
  find('save').addEventListener('click', () => {
    const kept = stride.save(proposed)
    find('result').textContent = kept
      ? 'Saved. The other demos on this site use it now.'
      : 'Your browser blocked storage, so this lasts until you close the page.'
    find('save').hidden = true
    counter.reset()
  })
  find('forget').addEventListener('click', () => stride.clear())
  stride.subscribe(showSaved)
  showSaved()
}

function setUpSighting(demo) {
  const { counter, find } = setUpWalk(demo, {
    start: 'Pace it',
    onDone: state => {
      if (state.steps < 2) return
      find('distance').value = state.distance.toFixed(1)
      update()
    }
  })

  function update() {
    const distance = Number(find('distance').value)
    const angle = Number(find('angle').value)
    const height = sightedHeight(distance, angle, Number(find('eye').value) || 0)
    find('height').textContent = height === null ? '···' : `${height.toFixed(1)} m`
    find('advice').textContent =
      !distance || !angle || height !== null
        ? ''
        : angle > 80
          ? 'That is too steep to measure well. Step further back and sight it again.'
          : 'The top is barely above your eye. Move closer and sight it again.'
  }

  // Listening only starts with a tap, because an iPhone has to ask first.
  let stop
  find('sight').addEventListener('click', async () => {
    const { tilt, permission } = counter.getSnapshot()
    if (stop) {
      if (tilt === null) return
      find('angle').value = tilt.toFixed(0)
      stop()
      stop = undefined
      find('sight').textContent = 'Sight it again'
      update()
      return
    }
    if (permission.compass === 'prompt') await counter.requestPermission()
    if (counter.getSnapshot().permission.compass === 'denied') {
      find('tilt').textContent = 'Access was refused. Type the angle instead.'
      return
    }
    stop = counter.watchOrientation()
    find('sight').textContent = 'Use this angle'
    find('tilt').textContent = 'Waiting for the tilt sensor'
    setTimeout(() => {
      if (!stop || counter.getSnapshot().tilt !== null) return
      stop()
      stop = undefined
      find('sight').textContent = 'Sight the top'
      find('tilt').textContent = 'No tilt reading arrived. Type the angle instead.'
    }, 2000)
  })
  counter.subscribe(({ tilt }) => {
    if (stop && tilt !== null) find('tilt').textContent = `${tilt.toFixed(0)}°`
  })
  for (const name of ['distance', 'angle', 'eye']) find(name).addEventListener('input', update)
  stride.subscribe(() => counter.setOptions({ k: stride.get()?.k }))
  update()
}

setUpCalibration(document.querySelector('#stride-demo'))
setUpSighting(document.querySelector('#height-demo'))
