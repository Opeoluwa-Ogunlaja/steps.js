// Changes the npm name everywhere in one go. The display name stays steps.js.
//
//   node scripts/rename.mjs @someone/steps
import { execSync } from 'node:child_process'
import { globSync, readFileSync, writeFileSync } from 'node:fs'

const next = process.argv[2]
if (!/^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/.test(next ?? '')) {
  console.error('Pass the new npm name, such as: node scripts/rename.mjs @someone/steps')
  process.exit(1)
}
const { name } = JSON.parse(readFileSync('package.json', 'utf8'))
// Only whole names, so "stepsjs-example-react" is left alone.
const whole = new RegExp(`(?<![\\w@/.-])${name.replaceAll('.', '\\.')}(?![\\w-])`, 'g')

const files = [
  'package.json',
  'README.md',
  'CONTRIBUTING.md',
  'MAINTAINING.md',
  ...globSync('docs/**/*.html'),
  ...globSync('docs/**/*.md'),
  ...globSync('examples/*/{package.json,README.md,vite.config.ts}'),
  ...globSync('examples/*/src/**/*.{ts,tsx}')
]
for (const file of files) {
  const before = readFileSync(file, 'utf8')
  const after = before.replace(whole, () => next)
  if (after === before) continue
  writeFileSync(file, after)
  console.log(`changed ${file}`)
}

const npm = (args, cwd) => execSync(`npm ${args}`, { cwd, stdio: 'inherit' })
npm('install --package-lock-only --no-audit --no-fund')
npm('install --package-lock-only --no-audit --no-fund', 'examples/react')
console.log(`\n${name} is now ${next}. Run "npm run check" to make sure.`)
