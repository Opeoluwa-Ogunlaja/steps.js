// The demo on the home page. A simulated walk and a real one go through the same
// counter code. Only the source of the readings is different.
import { explain, isPhone } from './messages.js'
import { announce } from './site.js'
import { createStrip } from './strip.js'
import { drawTrack } from './track.js'

const { createStepCounter, createStrideStore, replayWalk, simulateWalk } =
  window.Steps

const demo = document.querySelector('#demo')
const find = name => demo.querySelector(`[data-ref="${name}"]`)
const stride = createStrideStore()
const still = matchMedia('(prefers-reduced-motion: reduce)')

const canvas = document.createElement('canvas')
canvas.setAttribute('role', 'img')
canvas.setAttribute('aria-label', 'Motion signal, with each detected step marked')
find('strip').querySelector('svg').replaceWith(canvas)
const strip = createStrip(canvas)

const options = { k: stride.get()?.k, publishInterval: 100 }
const phone = createStepCounter({ ...options, wakeLock: true })
const simulated = createStepCounter({ ...options, source: replayWalk([]) })

const SHAPES = {
  straight: () => () => 90,
  corner: steps => step => (step < steps / 2 ? 0 : 90),
  back: steps => step => (step < steps / 2 ? 60 : 240),
  loop: steps => step => (step * 360) / steps
}
const STEPS = 22

/** The counter whose walk is on screen. */
let shown = simulated
let samples = []
let duration
let nextFrame
/** Nobody asked for the walk that plays on arrival, so it isn't announced. */
let asked = false

function playSimulated() {
  const noise = Number(find('noise-input').value)
  const trace = simulateWalk({
    steps: STEPS,
    cadence: Number(find('cadence-input').value),
    noise,
    heading: SHAPES[demo.querySelector('[name="shape"]:checked').value](STEPS),
    seed: 7,
    standing: 0.8
  })
  phone.reset()
  simulated.reset()
  shown = simulated
  samples = []
  duration = trace.at(-1).t
  // With reduced motion the whole walk arrives at once, and only the finished trace shows.
  simulated.setOptions({ source: replayWalk(trace, { speed: still.matches ? 1e6 : 1 }) })
  simulated.start()
  keepDrawing()
}

function frame() {
  samples.push(...shown.getSamples(samples.length))
  // The simulated walker has nobody to press Stop.
  if (shown === simulated && samples.at(-1)?.t >= duration) simulated.stop()
  const { status, result } = shown.getSnapshot()
  const live = status === 'walking'
  strip.show({
    samples,
    steps: result.steps,
    live,
    duration: shown === simulated ? duration : undefined
  })
  if (live) nextFrame = requestAnimationFrame(frame)
}

/** Draw from now on, in one loop however often this is called. */
function keepDrawing() {
  cancelAnimationFrame(nextFrame)
  nextFrame = requestAnimationFrame(frame)
}

/** Back where they started, so "which way" has no sensible answer. */
const BACK_AT_START = 1

const inMode = mode => demo.querySelector('[name="mode"]:checked').value === mode

function render() {
  const state = shown.getSnapshot()
  const { steps, distance, path, bearing, cadence, status, result } = state
  const [whole, tenth] = distance.toFixed(1).split('.')
  find('whole').textContent = whole
  find('tenth').textContent = tenth
  find('steps').textContent = steps
  find('path').textContent = `${path.toFixed(1)} m`
  find('bearing').textContent =
    bearing !== null && distance >= BACK_AT_START
      ? `${String(Math.round(bearing) % 360).padStart(3, '0')}°`
      : steps && result.direction === 'relative'
        ? 'north unknown'
        : steps && result.direction === 'none'
          ? 'no compass'
          : '···'
  find('cadence').textContent = cadence === null ? '···' : `${cadence.toFixed(1)}/s`
  find('source').textContent = shown === simulated ? 'Simulated walk' : 'Your walk'
  drawTrack(find('track'), result)

  const usingPhone = inMode('phone')
  find('simulated-controls').hidden = usingPhone
  find('phone-controls').hidden = !usingPhone
  const ready = phone.getSnapshot()
  find('walk').textContent =
    ready.status === 'walking'
      ? 'Stop'
      : ready.permission.motion === 'prompt'
        ? 'Allow motion sensors'
        : ready.status === 'done'
          ? 'Walk again'
          : 'Start walking'
  find('play').textContent = simulated.getSnapshot().status === 'walking' ? 'Stop' : 'Play again'

  const message = usingPhone ? explain(phone.getSnapshot()) : ''
  if (find('message').textContent !== message) find('message').textContent = message
  const walked = status === 'done' && steps > 0
  find('details').hidden = !walked
  find('save').hidden = !(walked && shown === phone)
}

function finished(state) {
  const rows = state.result.steps.map((step, i) => {
    const row = document.createElement('tr')
    const heading = step.heading === null ? 'none' : `${Math.round(step.heading) % 360}°`
    for (const text of [i + 1, `${step.t.toFixed(2)} s`, `${step.length.toFixed(2)} m`, heading])
      row.append(Object.assign(document.createElement('td'), { textContent: text }))
    return row
  })
  find('rows').replaceChildren(...rows)
  if (!asked || !state.steps) return
  const towards =
    state.bearing === null || state.distance < BACK_AT_START
      ? ''
      : `, towards ${Math.round(state.bearing) % 360} degrees`
  announce(
    `Walk finished. ${state.steps} steps, ${state.distance.toFixed(1)} metres in a straight line${towards}.`
  )
}

for (const counter of [phone, simulated]) {
  let before = counter.getSnapshot().status
  counter.subscribe(state => {
    if (state.status === 'done' && before !== 'done') finished(state)
    before = state.status
    render()
  })
}

find('play').addEventListener('click', () => {
  asked = true
  if (simulated.getSnapshot().status === 'walking') simulated.stop()
  else playSimulated()
})

for (const name of ['cadence', 'noise']) {
  const input = find(`${name}-input`)
  const show = () => (find(`${name}-value`).textContent = input.value)
  input.addEventListener('input', show)
  show()
}
find('simulated-controls').addEventListener('change', () => {
  asked = true
  playSimulated()
})

find('walk').addEventListener('click', async () => {
  asked = true
  const { status, permission } = phone.getSnapshot()
  if (status === 'walking') {
    phone.stop()
    return
  }
  if (permission.motion === 'prompt' || permission.compass === 'prompt') {
    const answer = await phone.requestPermission()
    // Let the person get into position before they start.
    if (permission.motion === 'prompt' && answer.motion === 'granted') return
  }
  simulated.reset()
  shown = phone
  samples = []
  phone.start()
  render()
  keepDrawing()
})

for (const radio of demo.querySelectorAll('[name="mode"]'))
  radio.addEventListener('change', () => {
    phone.reset()
    if (inMode('simulated')) playSimulated()
    render()
  })

find('save').addEventListener('click', () => {
  const { steps, interrupted } = phone.getSnapshot()
  const walk = {
    device: '',
    browser: navigator.userAgent,
    steps: null,
    counted: steps,
    interrupted,
    samples: phone.getSamples()
  }
  const url = URL.createObjectURL(new Blob([JSON.stringify(walk)], { type: 'application/json' }))
  Object.assign(document.createElement('a'), { href: url, download: 'walk.json' }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
})

stride.subscribe(() => {
  const k = stride.get()?.k
  phone.setOptions({ k })
  simulated.setOptions({ k })
})

if (isPhone()) demo.querySelector('[name="mode"][value="phone"]').checked = true
playSimulated()
render()
