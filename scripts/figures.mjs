// Draws the figures in the docs from real library output.
//
// Each drawing stretches to fit its box, and its labels are HTML so they keep
// their size on a phone. The colours come from docs/assets/site.css.
import { estimateWalk, simulateWalk, walkSignal } from '../dist/index.js'

const WIDTH = 1000
const HEIGHT = 200

/** The walk used on the How it works page. Every stage shows this one. */
const walk = simulateWalk({ steps: 10, cadence: 1.7, noise: 0.5, hump: 0.5, seed: 3 })
/** The walk that the home page plays first. Keep it the same as in demo-walk.js. */
const hero = simulateWalk({ steps: 22, cadence: 1.8, heading: 90, seed: 7, standing: 0.8 })

const points = (t, y, toX, toY) =>
  'M' + t.map((v, i) => `${toX(v).toFixed(0)} ${toY(y[i]).toFixed(1)}`).join('L')

function plot({ t, lines, range, ticks, unit = 'm/s²', limits = [], steps = [], label }) {
  const [low, high] = range
  const [from, to] = [t[0], t.at(-1)]
  const toX = v => ((v - from) / (to - from)) * WIDTH
  const toY = v => ((high - v) / (high - low)) * HEIGHT
  const percent = v => `${((toY(v) / HEIGHT) * 100).toFixed(1)}%`
  const seconds = []
  for (let s = Math.ceil(from); s <= to; s++) seconds.push(s)

  const grid = [
    ...seconds.map(s => `M${toX(s).toFixed(0)} 0V${HEIGHT}`),
    ...ticks.map(v => `M0 ${toY(v).toFixed(1)}H${WIDTH}`)
  ].join('')
  const dots = steps.map(s => `M${toX(s.t).toFixed(0)} ${toY(s.y).toFixed(1)}h0`).join('')
  return `<div class="plot-area">
<svg viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" role="img" aria-label="${label}">
<path class="trace-grid" d="${grid}"/>
${lines.map(({ y, faint }) => `<path class="trace-line${faint ? ' faint' : ''}" d="${points(t, y, toX, toY)}"/>`).join('\n')}
${limits.map(({ at }) => `<path class="trace-limit" d="M0 ${toY(at).toFixed(1)}H${WIDTH}"/>`).join('')}${
    dots ? `<path class="trace-dot ring" d="${dots}"/><path class="trace-dot" d="${dots}"/>` : ''
  }</svg>
${ticks.map(v => `<span class="y" aria-hidden="true" style="top:${percent(v)}">${v}</span>`).join('')}
${seconds
  .filter(s => s % Math.ceil(seconds.length / 5) === 0)
  .map((s, i, all) => {
    const at = (s - from) / (to - from)
    const left = `calc(2.75rem + (100% - 2.75rem) * ${at.toFixed(4)})`
    return `<span class="x${at > 0.95 ? ' end' : ''}" aria-hidden="true" style="left:${left}">${s}${i === all.length - 1 ? ' s' : ''}</span>`
  })
  .join('')}
${limits
  .filter(limit => limit.name)
  .map(
    ({ at, name }) =>
      `<span class="limit${at > 0 ? ' above' : ' below'}" aria-hidden="true" style="top:${percent(at)}">${name}</span>`
  )
  .join('')}
<span aria-hidden="true" style="left:calc(2.75rem + 0.5rem);top:0.5rem">${unit}</span>
</div>`
}

function cut(signal, from, to) {
  const keep = signal.t.map((t, i) => [t, i]).filter(([t]) => t >= from && t <= to)
  const first = keep[0][1]
  const pick = list => keep.map(([, i]) => list[i])
  return {
    ...signal,
    t: pick(signal.t),
    raw: pick(signal.raw),
    detrended: pick(signal.detrended),
    smoothed: pick(signal.smoothed),
    peaks: signal.peaks.map(p => p - first).filter(p => p >= 0 && p < keep.length)
  }
}

const marks = signal => signal.peaks.map(i => ({ t: signal.t[i], y: signal.smoothed[i] }))
const stages = walkSignal(walk)
const limits = ({ peakThreshold, valleyThreshold }) => [
  { at: peakThreshold, name: 'peak limit' },
  { at: -valleyThreshold, name: 'dip limit' }
]

function track(options, label) {
  const { track: points, path, straight } = estimateWalk(simulateWalk(options))
  const xs = points.map(p => p[0])
  const ys = points.map(p => p[1])
  const [left, right] = [Math.min(...xs), Math.max(...xs)]
  const [bottom, top] = [Math.min(...ys), Math.max(...ys)]
  // The same layout as docs/assets/js/track.js.
  const scale = 140 / Math.max(right - left, top - bottom)
  const place = ([x, y]) =>
    `${(100 + (x - (left + right) / 2) * scale).toFixed(1)} ${(94 - (y - (top + bottom) / 2) * scale).toFixed(1)}`
  const placed = points.map(place)
  const circle = (at, name, r) => {
    const [x, y] = at.split(' ')
    return `<circle class="${name}" cx="${x}" cy="${y}" r="${r}"/>`
  }
  return `<svg class="track" viewBox="0 0 200 200" role="img" aria-label="${label} ${path.toFixed(1)} metres walked, ${straight.toFixed(1)} metres in a straight line.">
<path class="straight" d="M${placed[0]}L${placed.at(-1)}"/><path class="line" d="M${placed.join('L')}"/>
${placed
  .slice(1)
  .map(at => circle(at, 'foot', 2.5))
  .join('')}${circle(placed[0], 'start', 4.5)}
<path class="bar" d="M8 190h${(2 * scale).toFixed(1)}"/><text x="8" y="183">2 m</text><path d="M188 8l5 13-5-3-5 3z" fill="currentColor"/><text x="188" y="33" text-anchor="middle">N</text>
</svg>`
}

const gentle = simulateWalk({
  steps: 4,
  cadence: 1.5,
  bounce: 3,
  noise: 0.1,
  standing: 0.5,
  seed: 2
})
const strong = simulateWalk({
  steps: 4,
  cadence: 1.5,
  bounce: 8,
  noise: 0.1,
  standing: 0.5,
  seed: 2
})
/**
 * Slow footfalls where the heel and the toe land apart. The simulator blends the
 * two into one hump at this speed, so the shape is written out here.
 */
const humps = walkSignal(
  Array.from({ length: 500 }, (_, i) => {
    const t = i / 60
    const part = (t % 0.95) / 0.95
    const pulse = (at, height) => height * Math.exp(-(((part - at) / 0.095) ** 2))
    return { t, mag: 8.5 + pulse(0.36, 5.5) + pulse(0.61, 4), heading: null }
  })
)
const still = walkSignal(simulateWalk({ steps: 0, standing: 4, noise: 0.3, seed: 2 }))

export const figures = {
  raw: () =>
    plot({
      t: stages.t,
      lines: [{ y: stages.raw }],
      range: [4, 16],
      ticks: [5, 10, 15],
      label:
        'Raw acceleration over 8 seconds, swinging up and down around 9.8 metres per second squared.'
    }),
  detrended: () =>
    plot({
      t: stages.t,
      lines: [{ y: stages.detrended }],
      range: [-6, 6],
      ticks: [-5, 0, 5],
      label: 'The same signal with gravity removed, so it swings around zero.'
    }),
  smoothed: () =>
    plot({
      t: stages.t,
      lines: [{ y: stages.detrended, faint: true }, { y: stages.smoothed }],
      range: [-6, 6],
      ticks: [-5, 0, 5],
      label: 'The signal after smoothing, with the rough version faint behind it.'
    }),
  peaks: () =>
    plot({
      t: stages.t,
      lines: [{ y: stages.smoothed }],
      range: [-6, 6],
      ticks: [-5, 0, 5],
      limits: limits(stages),
      steps: marks(stages),
      label: `The smoothed signal with ${stages.peaks.length} peaks marked as steps.`
    }),
  track: () =>
    track(
      { steps: 24, seed: 3, noise: 0.5, heading: i => (i < 14 ? 20 : 110) },
      'A walk with one corner, seen from above.'
    ),
  humps: () => {
    const part = cut(humps, 2, 5.5)
    return plot({
      t: part.t,
      lines: [{ y: part.smoothed }],
      range: [-5, 5],
      ticks: [-4, 0, 4],
      limits: limits(part).map(({ at }) => ({ at })),
      steps: marks(part),
      label: `Footfalls with two humps each. Only one hump in each is marked, giving ${part.peaks.length} steps.`
    })
  },
  still: () =>
    plot({
      t: still.t,
      lines: [{ y: still.smoothed }],
      range: [-2, 2],
      ticks: [-1, 0, 1],
      limits: [{ at: still.peakThreshold, name: 'peak limit' }],
      label: 'The signal while standing still. It never reaches the peak limit.'
    }),
  bounce: () => {
    const a = walkSignal(gentle)
    const b = walkSignal(strong)
    const shift = a.t.at(-1)
    const t = [...a.t, ...b.t.map(v => v + shift)]
    const y = [...a.smoothed, ...b.smoothed]
    const steps = [...marks(a), ...marks(b).map(s => ({ ...s, t: s.t + shift }))]
    return plot({
      t,
      lines: [{ y }],
      range: [-5, 5],
      ticks: [-4, 0, 4],
      steps,
      label: 'Four gentle steps with a small swing, then four long steps with a large swing.'
    })
  },
  strip: () => {
    const { steps } = estimateWalk(hero)
    const duration = hero.at(-1).t
    const toX = t => (t / duration) * WIDTH
    const toY = mag => 6 + ((16 - mag) / 12) * 170
    // Steps are found in the smoothed signal. Put each dot on the crest of this rougher one.
    const at = steps.map(s => ({
      t: s.t,
      mag: Math.max(...hero.filter(h => Math.abs(h.t - s.t) < 0.07).map(h => h.mag))
    }))
    const thin = hero.filter((_, i) => i % 2 === 0)
    const dots = at.map(s => `M${toX(s.t).toFixed(0)} ${toY(s.mag).toFixed(1)}h0`).join('')
    return `<svg viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" role="img" aria-label="Motion signal from a simulated walk, with ${steps.length} detected steps marked">
<path class="trace-line" d="${points(
      thin.map(s => s.t),
      thin.map(s => s.mag),
      toX,
      toY
    )}"/>
<path class="trace-step" d="${at.map(s => `M${toX(s.t).toFixed(0)} 186v8`).join('')}"/><path class="trace-dot ring" d="${dots}"/><path class="trace-dot" d="${dots}"/></svg>`
  }
}

const result = estimateWalk(hero)
export const values = {
  'hero-whole': () => result.straight.toFixed(1).split('.')[0],
  'hero-tenth': () => result.straight.toFixed(1).split('.')[1],
  'hero-steps': () => String(result.steps.length),
  'hero-path': () => `${result.path.toFixed(1)} m`
}
