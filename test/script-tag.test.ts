import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { expect, inject, it } from 'vitest'
import { simulateWalk } from '../src/index'

const { code } = inject('examples').find(example => example.language === 'html')!

// The one example that is a whole page. It loads the same file that the docs offer for download.
it('counts a walk on the plain HTML page from the guide', async () => {
  let now = 0
  const { window } = new JSDOM(code, {
    url: new URL('../docs/assets/index.html', import.meta.url).href,
    resources: 'usable',
    runScripts: 'dangerously',
    beforeParse(window) {
      Object.defineProperty(window, 'isSecureContext', { value: true })
      Object.defineProperty(window, 'performance', { value: { now: () => now * 1000 } })
      Object.assign(window, { DeviceMotionEvent: window.Event })
    }
  })
  await new Promise(resolve => window.addEventListener('load', resolve))
  window.document.querySelector<HTMLElement>('#walk')!.click()
  await new Promise(resolve => setTimeout(resolve))
  for (const { t, mag } of simulateWalk({ steps: 12 })) {
    now = t
    const event = new window.Event('devicemotion')
    Object.assign(event, { accelerationIncludingGravity: { x: 0, y: 0, z: mag } })
    window.dispatchEvent(event)
  }
  await expect
    .poll(() => window.document.querySelector('#result')!.textContent, { timeout: 2000 })
    .toMatch(/^12 steps, \d+\.\d m$/)
  window.close()
}, 15_000)

it('tells the reader to save the file under the name the page uses', () => {
  expect(code).toContain('<script src="steps.min.js">')
  expect(readFileSync('docs/guide.html', 'utf8')).toContain('href="assets/steps.min.js" download')
})
