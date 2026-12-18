// The strip chart: draws a trace on a canvas and marks each detected step.

const LANE = 26 // Height of the row at the bottom where steps are ticked off.
const MARGIN = 58 // Kept clear on the right for the scale, so it never covers a step.
const colour = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

/**
 * @param {HTMLCanvasElement} canvas
 * @returns {{ show(view: object): void }}
 *
 * A view has `samples`, `steps`, `live`, and `duration` in seconds when the
 * length of the walk is known in advance.
 */
export function createStrip(canvas) {
  const context = canvas.getContext('2d')
  let view = { samples: [], steps: [], live: false }
  let hovered = -1
  let toX = () => 0

  function draw() {
    const { samples, steps, live, duration } = view
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (!width || !height) return
    const density = Math.min(devicePixelRatio || 1, 2)
    if (canvas.width !== Math.round(width * density)) canvas.width = Math.round(width * density)
    if (canvas.height !== Math.round(height * density)) canvas.height = Math.round(height * density)
    context.setTransform(density, 0, 0, density, 0, 0)
    context.clearRect(0, 0, width, height)

    const first = samples[0]?.t ?? 0
    const last = samples.at(-1)?.t ?? 0
    // Paper speed. A live trace runs slower on a narrow screen so it can still be read.
    const total = live ? (duration ?? 0) : last - first
    const room = width - MARGIN
    const fit = total > 0 ? room / total : 0
    const speed = live ? Math.max(fit, width < 700 ? 52 : 90) : fit || 90
    const start = first + Math.max(0, last - first - room / speed)
    toX = t => (t - start) * speed

    let low = 4
    let high = 16
    for (const { mag } of samples) {
      if (mag < low) low = mag
      if (mag > high) high = mag
    }
    const floor = height - LANE
    const y = mag => 8 + ((high - mag) / (high - low)) * (floor - 16)

    // Grid: one line a second across, one every 4 m/s² up.
    context.lineWidth = 1
    context.strokeStyle = colour('--grid')
    context.beginPath()
    const every = speed > 12 ? 1 : 10
    for (let s = Math.ceil(start / every) * every; toX(s) <= width; s += every) {
      const x = Math.round(toX(s)) + 0.5
      context.moveTo(x, 0)
      context.lineTo(x, height)
    }
    const lines = []
    for (let v = Math.ceil(low / 4) * 4; v <= high; v += 4) {
      lines.push(v)
      const at = Math.round(y(v)) + 0.5
      context.moveTo(0, at)
      context.lineTo(width, at)
    }
    context.stroke()

    if (samples.length) {
      const from = Math.max(
        0,
        samples.findIndex(s => toX(s.t) >= -4)
      )
      // More points than pixels only costs time.
      const skip = Math.max(1, Math.floor((samples.length - from) / (width * 3)))
      context.strokeStyle = colour('--signal')
      context.lineWidth = 2
      context.lineJoin = 'round'
      context.beginPath()
      for (let i = from; i < samples.length; i += skip) {
        const sample = samples[i]
        const gap = i > from && sample.t - samples[i - skip].t > 0.5 + skip / 50
        if (i === from || gap) context.moveTo(toX(sample.t), y(sample.mag))
        else context.lineTo(toX(sample.t), y(sample.mag))
      }
      context.stroke()
    }

    // Steps: a dot where each was found, and a tick in the lane below.
    const ink = colour('--ink')
    const paper = colour('--paper')
    const mark = colour('--step')
    const spacing = steps.length > 1 ? (toX(steps.at(-1).t) - toX(steps[0].t)) / steps.length : 99
    const numberEvery = [1, 5, 10, 50].find(n => n * spacing > 22) ?? 100
    const radius = Math.min(4.5, Math.max(2.5, spacing / 5))
    context.font = `500 11px ${colour('--mono')}`
    context.textAlign = 'center'
    let at = 0
    steps.forEach((step, i) => {
      const x = toX(step.t)
      if (x < -10) return
      while (at < samples.length - 1 && samples[at].t < step.t) at++
      // Steps are found in the smoothed signal. Put the dot on the crest of this rougher one.
      let crest = samples[at].mag
      for (let n = at - 4; n <= at + 4; n++) crest = Math.max(crest, samples[n]?.mag ?? 0)
      const peak = y(crest)
      context.fillStyle = mark
      context.fillRect(x - 1, floor + 2, 2, 8)
      context.beginPath()
      context.arc(x, peak, radius + 2, 0, 7)
      context.fillStyle = paper
      context.fill()
      context.beginPath()
      context.arc(x, peak, i === hovered ? radius + 2 : radius, 0, 7)
      context.fillStyle = mark
      context.fill()
      if ((i + 1) % numberEvery === 0) {
        context.fillStyle = ink
        context.fillText(i + 1, x, height - 4)
      }
    })

    context.textAlign = 'right'
    const labelled = lines.filter(v => y(v) > 14)
    for (const v of labelled) {
      const text = v === labelled.at(-1) ? `${v} m/s²` : String(v)
      const wide = context.measureText(text).width
      context.fillStyle = paper
      context.fillRect(width - 11 - wide, y(v) - 15, wide + 6, 13)
      context.fillStyle = colour('--muted')
      context.fillText(text, width - 8, y(v) - 5)
    }

    if (live && samples.length) {
      context.beginPath()
      context.arc(toX(last), y(samples.at(-1).mag), 3.5, 0, 7)
      context.fillStyle = ink
      context.fill()
    }

    if (hovered >= 0 && steps[hovered]) label(steps[hovered], hovered, ink, paper, width)
  }

  function label(step, i, ink, paper, width) {
    const heading = step.heading === null ? '' : `, ${Math.round(step.heading) % 360}°`
    const text = `Step ${i + 1}: ${step.length.toFixed(2)} m${heading}`
    const half = context.measureText(text).width / 2 + 8
    const x = Math.min(Math.max(toX(step.t), half + 4), width - half - 4)
    context.fillStyle = ink
    context.fillRect(x - half, canvas.clientHeight - LANE - 26, half * 2, 22)
    context.fillStyle = paper
    context.textAlign = 'center'
    context.fillText(text, x, canvas.clientHeight - LANE - 11)
  }

  canvas.addEventListener('pointermove', event => {
    if (view.live) return
    const x = event.clientX - canvas.getBoundingClientRect().left
    let best = -1
    let distance = 30
    view.steps.forEach((step, i) => {
      const away = Math.abs(toX(step.t) - x)
      if (away < distance) [best, distance] = [i, away]
    })
    if (best === hovered) return
    hovered = best
    draw()
  })
  canvas.addEventListener('pointerleave', () => {
    hovered = -1
    draw()
  })
  new ResizeObserver(draw).observe(canvas)
  addEventListener('themechange', draw)
  document.fonts?.ready.then(draw)

  return {
    show(next) {
      view = next
      if (view.live) hovered = -1
      draw()
    }
  }
}
