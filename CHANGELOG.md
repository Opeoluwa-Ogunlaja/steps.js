# Changelog

Versions follow [semantic versioning](https://semver.org). Before 1.0, a minor version may change the API. A change to the numbers that `estimateWalk` gives is always listed here, even when the API stays the same.

## 0.1.0 (not released yet)

The first version.

- `createStepCounter`: permissions, live counting, the reason a walk ended, hidden pages, and an optional screen wake lock
- `useSteps` and `useStride` for React 18 and later
- `calibrateStride` and `createStrideStore`, to set and keep a person's stride
- `estimateWalk`, `walkSignal`, `calibrate`, `weinbergLength`, `circularMean`, `sightedHeight` and `metresToFeet`, which also run in Node and in workers
- `simulateWalk` and `replayWalk`, to test and demo without a phone
