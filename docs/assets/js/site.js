// Everything the pages share: the theme switch, the menu, code blocks and the
// sidebar. The pages can all be read without it.
import { enhanceCode } from './code.js'

const root = document.documentElement

/** Remember a choice, if the browser allows it. */
export function remember(key, value) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // It lasts until the page closes.
  }
}

/** Say something to screen readers without showing it. */
export function announce(text) {
  let region = document.querySelector('#announcer')
  if (!region) {
    region = Object.assign(document.createElement('p'), { id: 'announcer', className: 'sr-only' })
    region.setAttribute('role', 'status')
    document.body.append(region)
  }
  // A region that has only just been added is often not read, so wait a moment.
  setTimeout(() => (region.textContent = text), 50)
}

function setUpTheme() {
  const button = document.querySelector('.theme-button')
  const system = matchMedia('(prefers-color-scheme: dark)')
  const current = () => root.dataset.theme ?? (system.matches ? 'dark' : 'light')
  const label = () =>
    button.setAttribute(
      'aria-label',
      current() === 'dark' ? 'Use the light theme' : 'Use the dark theme'
    )
  button.addEventListener('click', () => {
    root.dataset.theme = current() === 'dark' ? 'light' : 'dark'
    remember('steps.js:theme', root.dataset.theme)
    label()
    // Canvas drawings don't pick up new colours by themselves.
    dispatchEvent(new Event('themechange'))
  })
  system.addEventListener('change', () => {
    label()
    dispatchEvent(new Event('themechange'))
  })
  label()
}

function setUpMenu() {
  const button = document.querySelector('.menu-button')
  const nav = document.querySelector('.site-nav')
  const toggle = open => {
    nav.classList.toggle('open', open)
    button.setAttribute('aria-expanded', String(open))
  }
  button.addEventListener('click', () => toggle(!nav.classList.contains('open')))
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !nav.classList.contains('open')) return
    toggle(false)
    button.focus()
  })
}

/** Highlight the section being read, and fold the list away on phones. */
function setUpContents() {
  const toc = document.querySelector('.toc')
  if (!toc) return
  const details = toc.querySelector('details')
  const wide = matchMedia('(min-width: 64rem)')
  const fit = () => (details.open = wide.matches)
  fit()
  wide.addEventListener('change', fit)
  toc.dataset.ready = ''

  const links = [...toc.querySelectorAll('a[href^="#"]')]
  const sections = links.map(link => document.getElementById(link.hash.slice(1)))
  links.forEach(link =>
    link.addEventListener('click', () => {
      if (!wide.matches) details.open = false
    })
  )

  let waiting = false
  const update = () => {
    waiting = false
    const atEnd = innerHeight + scrollY >= document.body.scrollHeight - 4
    let now = atEnd ? links.length - 1 : 0
    if (!atEnd)
      sections.forEach((section, i) => {
        if (section.getBoundingClientRect().top <= 120) now = i
      })
    links.forEach((link, i) => {
      if (i !== now) link.removeAttribute('aria-current')
      else if (!link.hasAttribute('aria-current')) {
        link.setAttribute('aria-current', 'true')
        if (wide.matches) keepInView(toc, link)
      }
    })
  }
  const onScroll = () => {
    if (!waiting) requestAnimationFrame(update)
    waiting = true
  }
  addEventListener('scroll', onScroll, { passive: true })
  update()
}

/** Scroll the sidebar, and only the sidebar, until the link shows. */
function keepInView(box, link) {
  const outer = box.getBoundingClientRect()
  const inner = link.getBoundingClientRect()
  if (inner.top < outer.top) box.scrollTop -= outer.top - inner.top + 20
  else if (inner.bottom > outer.bottom) box.scrollTop += inner.bottom - outer.bottom + 20
}

/** A box that scrolls sideways has to be reachable with the keyboard. */
function setUpScrollBoxes() {
  for (const box of document.querySelectorAll('pre, .table, .formula')) {
    if (box.scrollWidth <= box.clientWidth) continue
    box.tabIndex = 0
    box.setAttribute('role', 'region')
    box.setAttribute('aria-label', box.matches('pre') ? 'Code' : 'Scrollable content')
  }
}

setUpTheme()
setUpMenu()
setUpContents()
enhanceCode()
setUpScrollBoxes()
