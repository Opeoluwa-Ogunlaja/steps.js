export { createStepCounter } from './counter'
export type { StepCounter, StepCounterOptions, StepReason, StepState, StepStatus } from './counter'
export type { Permissions, PermissionStatus } from './sensors'
export { simulateWalk } from './simulate'
export type { SimulateOptions } from './simulate'
export { replayWalk } from './source'
export type { SampleSource } from './source'
export { calibrateStride, createStrideStore } from './stride'
export type { StrideCalibration, StrideStorage, StrideStore, StrideStoreOptions } from './stride'
export {
  calibrate,
  circularMean,
  DEFAULT_K,
  estimateWalk,
  K_RANGE,
  metresToFeet,
  sightedHeight,
  walkSignal,
  weinbergLength
} from './walk'
export type {
  WalkDirection,
  WalkOptions,
  WalkResult,
  WalkSample,
  WalkSignal,
  WalkStep
} from './walk'
