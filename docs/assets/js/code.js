// Code blocks: colours, a copy button, and the Vanilla / React switch.
import { announce, remember } from './site.js'

const WORDS =
  'async|await|catch|const|else|export|false|for|from|function|if|import|let|new|null|of|return|true|try|type|undefined'

// One pattern per language. Each group's position picks the colour in COLOURS.
const COLOURS = ['tok-c', 'tok-s', 'tok-k', 'tok-n']
const STRING = /'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/.source
const PATTERNS = {
  js: new RegExp(`(//.*|/\\*[\\s\\S]*?\\*/)|(${STRING})|\\b(${WORDS})\\b|\\b(\\d[\\d_.]*)\\b`, 'g'),
  html: new RegExp(
    `(<!--[\\s\\S]*?-->|//.*)|(${STRING})|(</?[\\w-]+|\\b(?:${WORDS})\\b)|\\b(\\d[\\d_.]*)\\b`,
    'g'
  ),
  sh: /(#.*)|('[^']*'|"[^"]*")|^(npm|npx|git|cd)\b/gm
}

function colour(code) {
  const pattern = PATTERNS[code.className]
  if (!pattern) return
  const text = code.textContent
  const parts = []
  let end = 0
  for (const match of text.matchAll(pattern)) {
    const span = document.createElement('span')
    span.className = COLOURS[match.slice(1).findIndex(group => group !== undefined)]
    span.textContent = match[0]
    parts.push(text.slice(end, match.index), span)
    end = match.index + match[0].length
  }
  code.replaceChildren(...parts, text.slice(end))
}

function copyButton(block) {
  const button = Object.assign(document.createElement('button'), {
    type: 'button',
    className: 'copy',
    textContent: 'Copy'
  })
  button.addEventListener('click', async () => {
    const pre = [...block.querySelectorAll('pre')].find(el => el.offsetParent)
    let message = 'Copied'
    try {
      await navigator.clipboard.writeText(pre.textContent.trim())
    } catch {
      // No clipboard access, so select the code for the person to copy.
      getSelection().selectAllChildren(pre)
      message = 'Selected'
    }
    button.textContent = message
    announce(message === 'Copied' ? 'Code copied' : 'Code selected. Copy it with your keyboard.')
    setTimeout(() => (button.textContent = 'Copy'), 2000)
  })
  return button
}

const NAMES = { vanilla: 'Vanilla', react: 'React' }

/** Show one variant in every block on the page. */
function choose(variant) {
  for (const block of document.querySelectorAll('.code.has-tabs')) {
    for (const el of block.querySelectorAll('.variant')) el.hidden = el.dataset.variant !== variant
    for (const tab of block.querySelectorAll('.code-tabs button'))
      tab.setAttribute('aria-pressed', String(tab.dataset.variant === variant))
  }
}

export function enhanceCode() {
  document.querySelectorAll('pre code').forEach(colour)

  for (const block of document.querySelectorAll('.code')) {
    const bar = document.createElement('div')
    bar.className = 'code-bar'
    const variants = [...block.querySelectorAll('.variant')]
    if (variants.length) {
      block.classList.add('has-tabs')
      const tabs = document.createElement('div')
      tabs.className = 'code-tabs'
      tabs.setAttribute('role', 'group')
      tabs.setAttribute('aria-label', 'Show the code for')
      for (const { dataset } of variants) {
        const tab = document.createElement('button')
        tab.type = 'button'
        tab.dataset.variant = dataset.variant
        tab.textContent = NAMES[dataset.variant]
        tab.addEventListener('click', () => {
          // Blocks above this one may change height, so hold this one still.
          const before = block.getBoundingClientRect().top
          choose(dataset.variant)
          scrollBy({ top: block.getBoundingClientRect().top - before, behavior: 'instant' })
          remember('steps.js:code', dataset.variant)
        })
        tabs.append(tab)
      }
      bar.append(tabs)
    } else {
      const title = document.createElement('span')
      title.className = 'code-title'
      title.textContent = block.dataset.title ?? ''
      bar.append(title)
    }
    bar.append(copyButton(block))
    block.prepend(bar)
  }

  let saved
  try {
    saved = localStorage.getItem('steps.js:code')
  } catch {
    // Storage is blocked. Start with the first one.
  }
  choose(saved in NAMES ? saved : 'vanilla')
}
