import { globSync, readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

export interface Example {
  /** Where it is, such as `docs/guide.html #calibration react`. */
  name: string
  language: string
  code: string
}

const path = (file: string) => file.replaceAll('\\', '/')

/** Every code block in the docs and the README, as a reader would copy it. */
export function findExamples(): Example[] {
  const examples: Example[] = []
  for (const file of globSync('docs/**/*.html').map(path).sort()) {
    const { document } = new JSDOM(readFileSync(file, 'utf8')).window
    let section = ''
    for (const el of document.querySelectorAll('main h1, main h2, main h3, main pre code')) {
      if (/^H\d$/.test(el.tagName)) {
        if (!el.closest('.demo')) section = el.id
        continue
      }
      const block = el.closest<HTMLElement>('.code')
      // A signature describes a function. It isn't something to run.
      if (block?.dataset.title === 'Signature') continue
      const variant = el.closest<HTMLElement>('.variant')?.dataset.variant
      const place = [file, section && `#${section}`, variant].filter(Boolean).join(' ')
      examples.push({ name: place, language: el.className, code: el.textContent })
    }
  }
  const readme = readFileSync('README.md', 'utf8').replaceAll('\r\n', '\n')
  for (const [, language, code] of readme.matchAll(/```(\w+)\n([\s\S]*?)```/g))
    examples.push({ name: `README.md ${language}`, language, code })

  // Two blocks in one section would share a name.
  const seen = new Map<string, number>()
  for (const example of examples) {
    const count = (seen.get(example.name) ?? 0) + 1
    seen.set(example.name, count)
    if (count > 1) example.name += ` (${count})`
  }
  return examples
}
