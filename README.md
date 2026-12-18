# steps.js

A small JavaScript library that counts a person's steps in the browser and turns a walk into a distance and a direction, using the phone's motion sensor and compass.

**[Try it on your phone, or read the docs](https://opeoluwa-ogunlaja.github.io/steps.js/)**

- <!-- gen:size-all -->5.9 kB<!-- /gen --> gzipped, with no dependencies
- Works with plain JavaScript, and has hooks for React 18 and later
- Says what went wrong when a phone refuses, or a computer has no sensor
- Readings never leave the device

## Install

```sh
npm install @opeoluwa-ogunlaja/steps
```

Or download [steps.min.js](https://opeoluwa-ogunlaja.github.io/steps.js/assets/steps.min.js), load it with a script tag and use the `Steps` global.

## JavaScript

```js
import { createStepCounter } from '@opeoluwa-ogunlaja/steps'

const counter = createStepCounter()
const button = document.querySelector('#walk')
const result = document.querySelector('#result')

counter.subscribe(({ status, steps, distance }) => {
  button.textContent = status === 'walking' ? 'Stop' : 'Start walking'
  result.textContent = `${steps} steps, ${distance.toFixed(1)} m`
})

button.addEventListener('click', async () => {
  if (counter.getSnapshot().status === 'walking') {
    counter.stop()
    return
  }
  await counter.requestPermission() // iPhones only ask during a tap
  counter.start()
})
```

## React

```jsx
import { useSteps } from '@opeoluwa-ogunlaja/steps/react'

export function Pacer() {
  const { status, steps, distance, requestPermission, start, stop } = useSteps()

  const walk = async () => {
    await requestPermission()
    start()
  }

  return (
    <button onClick={status === 'walking' ? stop : walk}>
      {status === 'walking' ? 'Stop' : 'Walk'}: {steps} steps, {distance.toFixed(1)} m
    </button>
  )
}
```

No phone to hand? `simulateWalk()` makes a walk and `replayWalk()` plays it through the same counter. See [the guide](https://opeoluwa-ogunlaja.github.io/steps.js/guide.html#recorded).

## Know the limits

- **Distance is a rough guess until you set a stride.** [Setting one](https://opeoluwa-ogunlaja.github.io/steps.js/guide.html#calibration) takes a tape measure and one walk.
- **It records only while the page is open and the screen is on**, over HTTPS. It is for measuring a walk. It is not for counting steps all day, or for medical use.
- **Shaking the phone can count as steps**, and magnets and steel throw off the compass.
- **The direction is where the phone's top edge points**, so hold it straight ahead.
- **It has been tested on simulated walks, and not yet on real phones against a tape measure.** There is no accuracy figure until it has. [You can help with that](docs/field-test.md).

## Contributing

Bug reports, phone tests, recorded walks, words and code are all welcome. [CONTRIBUTING.md](CONTRIBUTING.md) has you running the tests in a few minutes, and lists good first jobs.

## Licence

[MIT](LICENSE). The step length model is from H. Weinberg, "Using the ADXL202 in Pedometer and Personal Navigation Applications", Analog Devices AN-602, 2002.
