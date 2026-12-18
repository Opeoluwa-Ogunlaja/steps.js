import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['test/**/*.test.{ts,tsx}'],
    // Browser tests ask for jsdom at the top of the file. The rest prove the core runs in plain Node.
    environment: 'node',
    globalSetup: './test/helpers/collect-examples.ts'
  }
})
