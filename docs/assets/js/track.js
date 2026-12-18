// The walk seen from above, at the same scale both ways, drawn as SVG.

const SIZE = 200
const PAD = 30
/** A little above the middle, to leave room for the scale bar. */
const MIDDLE = 94
const element = (name, attributes, text) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', name)
  for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value)
  if (text) el.textContent = text
  return el
}

/** Draw `walk` into an `<svg viewBox="0 0 200 200">`. */
export function drawTrack(svg, walk) {
  const { track, direction, steps } = walk
  const label = describe(walk)
  svg.setAttribute('aria-label', label)
  if (track.length < 2) {
    svg.replaceChildren(
      element(
        'text',
        { x: 100, y: 104, 'text-anchor': 'middle' },
        steps.length ? 'No compass' : 'Track'
      )
    )
    return
  }

  const xs = track.map(p => p[0])
  const ys = track.map(p => p[1])
  const [left, right] = [Math.min(...xs), Math.max(...xs)]
  const [bottom, top] = [Math.min(...ys), Math.max(...ys)]
  const span = Math.max(right - left, top - bottom, 2)
  const scale = (SIZE - PAD * 2) / span
  const place = ([x, y]) => [
    +(SIZE / 2 + (x - (left + right) / 2) * scale).toFixed(1),
    +(MIDDLE - (y - (bottom + top) / 2) * scale).toFixed(1)
  ]
  const points = track.map(place)
  const [start, end] = [points[0], points.at(-1)]
  const bar = [1, 2, 5, 10, 20, 50, 100, 200].find(m => m >= span / 4) ?? 500

  svg.replaceChildren(
    element('path', { class: 'straight', d: `M${start}L${end}` }),
    element('path', { class: 'line', d: `M${points.join('L')}` }),
    ...points
      .slice(1)
      .map(([x, y]) =>
        element('circle', { class: 'foot', cx: x, cy: y, r: points.length > 60 ? 1.5 : 2.5 })
      ),
    element('circle', { class: 'start', cx: start[0], cy: start[1], r: 4.5 }),
    element('path', { class: 'bar', d: `M8 190h${(bar * scale).toFixed(1)}` }),
    element('text', { x: 8, y: 183 }, `${bar} m`),
    // Without a real compass there is no north to draw.
    ...(direction === 'north'
      ? [
          element('path', { d: 'M188 8l5 13-5-3-5 3z', fill: 'currentColor' }),
          element('text', { x: 188, y: 33, 'text-anchor': 'middle' }, 'N')
        ]
      : [])
  )
}

function describe({ steps, straight, path, bearing }) {
  if (!steps.length) return 'The track of the walk will appear here'
  const towards = bearing === null ? '' : `, towards ${Math.round(bearing) % 360} degrees`
  return `Track of ${steps.length} steps. ${straight.toFixed(1)} metres in a straight line${towards}, ${path.toFixed(1)} metres walked.`
}
