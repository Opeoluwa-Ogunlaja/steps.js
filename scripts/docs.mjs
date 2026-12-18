// Keeps the generated parts of docs/ up to date, and checks every page.
//
//   npm run docs:sync    refresh the generated parts
//   npm run docs:check   fail if they are stale, or if a page has a problem
//
// Generated: the library's browser file, the figures and sizes between
// "<!-- gen:name -->" and "<!-- /gen -->", the QR code, and the site address,
// which lives in package.json as "homepage".
import { existsSync, globSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { JSDOM } from 'jsdom'
import { renderSVG } from 'uqr'
import * as library from '../dist/index.js'
import * as hooks from '../dist/react.js'
import { figures, values } from './figures.mjs'
import { measure } from './size.mjs'

const checking = process.argv[2] === 'check'
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const home = pkg.homepage
const repo = pkg.repository.url.replace(/^git\+|\.git$/g, '')
const problems = []
const changed = []

const read = file => readFileSync(file, 'utf8').replaceAll('\r\n', '\n')
const find = pattern => globSync(pattern).map(file => file.replaceAll('\\', '/'))
// Search Console proves who owns the site with a file called google<code>.html. It isn't a page.
const pages = find('docs/**/*.html').filter(file => !/\/google\w+\.html$/.test(file))
const prose = [...find('*.md').filter(f => f !== 'PROMPT.md'), ...find('docs/**/*.md')]

/* Generated parts */

const sizes = await measure()
const kb = name => `${(sizes[name] / 1000).toFixed(1)} kB`
const generated = {
  ...figures,
  ...values,
  'size-all': () => kb('steps.min.js, everything'),
  'size-counter': () => kb('createStepCounter only'),
  'size-engine': () => kb('estimateWalk only'),
  'size-react': () => kb('useSteps and useStride')
}

// The address as the docs have it now, which may be out of date.
const index = read('docs/index.html')
const oldHome = index.match(/rel="canonical" href="([^"]+)"/)[1]
const oldRepo = index.match(/data-repo href="([^"]+)"/)[1]

const closeTo = (a, b) => Math.abs(parseFloat(a) - parseFloat(b)) < 0.15

function refresh(text, file) {
  const next = text
    .replaceAll(oldHome, home)
    .replaceAll(oldRepo, repo)
    .replace(/(<base href=")[^"]*/, `$1${new URL(home).pathname}`)
  return next.replace(/<!-- gen:([\w-]+) -->([\s\S]*?)<!-- \/gen -->/g, (match, name, old) => {
    // Compressed sizes differ by a few bytes from one Node version to the next.
    if (checking && name.startsWith('size-') && closeTo(old, generated[name]?.())) return match
    if (generated[name]) return `<!-- gen:${name} -->${generated[name]()}<!-- /gen -->`
    problems.push(`${file}: nothing generates "${name}"`)
    return match
  })
}

function update(file, next) {
  if (existsSync(file) && read(file) === next) return
  changed.push(file)
  if (!checking) writeFileSync(file, next)
}

for (const file of [...pages, ...find('docs/**/*.xml'), ...prose, ...find('.github/**/*.yml')])
  update(file, refresh(read(file), file))
update('docs/assets/steps.min.js', read('dist/steps.min.js'))
update('docs/assets/img/qr.svg', renderSVG(home, { border: 0 }) + '\n')

if (checking && changed.length)
  problems.push(`out of date, run "npm run build && npm run docs:sync": ${changed.join(', ')}`)

/* Checks */

const dom = new Map(pages.map(file => [file, new JSDOM(read(file)).window.document]))
const address = file =>
  home +
  relative('docs', file)
    .replaceAll('\\', '/')
    .replace(/^index\.html$|(?<=\/)index\.html$/, '')
const listed = file => file !== 'docs/404.html'
const seen = { title: new Map(), description: new Map() }

for (const [file, page] of dom) {
  const bad = message => problems.push(`${file}: ${message}`)
  const meta = name =>
    page.querySelector(`meta[name="${name}"], meta[property="${name}"]`)?.content ?? ''

  // Search engines show the title and the description, and cut off long ones.
  for (const [kind, text, longest] of [
    ['title', page.title, 70],
    ['description', meta('description'), 165]
  ]) {
    if (!text) bad(`has no ${kind}`)
    if (text.length > longest) bad(`${kind} is ${text.length} characters, over ${longest}`)
    if (seen[kind].has(text)) bad(`has the same ${kind} as ${seen[kind].get(text)}`)
    seen[kind].set(text, file)
  }
  if (listed(file)) {
    const canonical = page.querySelector('link[rel="canonical"]')?.href
    if (canonical !== address(file)) bad(`canonical is ${canonical}, expected ${address(file)}`)
    if (meta('og:url') !== address(file)) bad('og:url differs from the canonical address')
    for (const name of ['og:title', 'og:description', 'og:image', 'og:type', 'twitter:card'])
      if (!meta(name)) bad(`has no ${name}`)
    if (!page.querySelector('script[type="application/ld+json"]')) bad('has no structured data')
  } else if (!meta('robots').includes('noindex')) bad('should not be indexed')
  for (const script of page.querySelectorAll('script[type="application/ld+json"]'))
    JSON.parse(script.textContent)

  if (page.documentElement.lang !== 'en') bad('has no lang')
  if (page.querySelectorAll('h1').length !== 1) bad('needs exactly one h1')
  let level = 1
  for (const heading of page.querySelectorAll('h1, h2, h3, h4')) {
    const next = Number(heading.tagName[1])
    if (next > level + 1) bad(`jumps from h${level} to h${next} at "${heading.textContent}"`)
    level = next
  }
  if (!page.querySelector('main#main') || !page.querySelector('a.skip[href$="#main"]'))
    bad('needs a skip link to a main#main')
  const ids = [...page.querySelectorAll('[id]')].map(el => el.id)
  for (const id of ids.filter((id, i) => ids.indexOf(id) !== i)) bad(`id "${id}" is used twice`)
  for (const image of page.querySelectorAll('img'))
    if (!image.hasAttribute('alt') || !image.hasAttribute('width'))
      bad('an image needs alt and width')

  // Links and files. Nothing may load from another site.
  for (const el of page.querySelectorAll('[src], link[href], a[href]')) {
    const url = el.getAttribute('src') ?? el.getAttribute('href')
    if (/^https?:/.test(url)) {
      if (!el.matches('a, link[rel="canonical"], link[rel="alternate"]'))
        bad(`loads ${url} from outside`)
      continue
    }
    if (url.startsWith('/')) bad(`${url} should be a relative address`)
    const [path, hash] = url.split('#')
    let target = path ? resolve(listed(file) ? dirname(file) : 'docs', path) : resolve(file)
    if (existsSync(target) && statSync(target).isDirectory()) target = join(target, 'index.html')
    const name = relative('.', target).replaceAll('\\', '/')
    if (!existsSync(target)) bad(`links to ${url}, which does not exist`)
    else if (hash && !dom.get(name)?.getElementById(hash))
      bad(`links to ${url}, but no such section`)
  }
}

// Every page has the same navigation, apart from the folder it sits in.
const nav = page =>
  [...page.querySelectorAll('.site-nav a, .site-footer a')]
    .map(
      a =>
        a.textContent +
        a
          .getAttribute('href')
          .replace(/^(\.\.\/|\.\/)+/, '')
          .replace('blog/', '')
    )
    .join('|')
const reference = nav(dom.get('docs/index.html'))
for (const [file, page] of dom)
  if (
    nav(page).replace('|Blogindex.html', '|Blog') !== reference.replace('|Blogindex.html', '|Blog')
  )
    problems.push(`${file}: the navigation differs from the home page`)

// The sitemap and the feed have to keep up with new pages.
const sitemap = read('docs/sitemap.xml')
for (const file of pages.filter(listed))
  if (!sitemap.includes(`<loc>${address(file)}</loc>`))
    problems.push(`docs/sitemap.xml: ${file} is missing`)
for (const [, url] of sitemap.matchAll(/<loc>(.*?)<\/loc>/g))
  if (!pages.some(file => address(file) === url))
    problems.push(`docs/sitemap.xml: ${url} is not a page`)
const feed = read('docs/feed.xml')
for (const file of find('docs/blog/*.html').filter(f => !f.endsWith('index.html'))) {
  if (!feed.includes(address(file))) problems.push(`docs/feed.xml: ${file} is missing`)
  const name = file.split('/').at(-1)
  if (!dom.get('docs/blog/index.html').querySelector(`a[href="${name}"]`))
    problems.push(`docs/blog/index.html: ${file} is not listed`)
}

// Every export has an entry in the API reference.
const api = dom.get('docs/api.html')
for (const name of [...Object.keys(library), ...Object.keys(hooks)])
  if (!api.getElementById(name)) problems.push(`docs/api.html: ${name} is not documented`)

// House style. See "Writing" in CONTRIBUTING.md.
const banned =
  /\u2014|\b(blazing|seamless(ly)?|powerful|effortless(ly)?|cutting-edge|game-chang\w+)\b/i
for (const file of [
  ...pages,
  ...prose,
  ...find('src/*.ts'),
  ...find('docs/assets/**/*.{js,css}')
]) {
  if (file.endsWith('steps.min.js')) continue
  read(file)
    .split('\n')
    .forEach((line, i) => {
      const match = line.match(banned)
      if (match) problems.push(`${file}:${i + 1}: "${match[0]}" is not house style`)
    })
}

if (problems.length) {
  console.error(problems.map(p => `- ${p}`).join('\n'))
  process.exitCode = 1
} else if (checking) console.log(`${pages.length} pages checked, no problems`)
if (!checking) console.log(changed.length ? `updated ${changed.join(', ')}` : 'already up to date')
