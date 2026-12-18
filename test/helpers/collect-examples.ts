import type { TestProject } from 'vitest/node'
import { findExamples, type Example } from './examples'

declare module 'vitest' {
  export interface ProvidedContext {
    examples: Example[]
  }
}

/** Runs once, in plain Node, before any test. jsdom can't read the pages from inside a jsdom test. */
export default (project: TestProject) => project.provide('examples', findExamples())
