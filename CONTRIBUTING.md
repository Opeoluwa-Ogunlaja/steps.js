# Contributing to steps.js

Thank you for being here. You don't need to know any signal processing to help, and some of the most useful work needs no code at all.

## Ways to help

**With a phone and no code**

- **Run the [field test](docs/field-test.md).** steps.js has not yet been measured against a tape on real phones. This is what the project needs most.
- **[Record a walk](#add-a-recorded-walk).** Each one becomes a test that every later change has to pass.
- **Report what happened on your phone**, good or bad, with the [phone report](https://github.com/opeoluwa-ogunlaja/steps.js/issues/new?template=phone-report.yml) form.

**With words**

- Fix a sentence that confused you. If it confused you, it will confuse others.
- [Write a blog post](#add-a-blog-post) about a part of this you found interesting.

**With code**

- Pick something from [good first jobs](#good-first-jobs), or an issue labelled `good first issue`.
- For a bigger change, open an issue first so nobody's time is wasted.

## Set up

You need [Node](https://nodejs.org) 24, or 22.12 and later.

```sh
git clone https://github.com/opeoluwa-ogunlaja/steps.js.git
cd steps.js
npm install
npm test
```

That is all. These are the commands you may want later:

| Command | What it does |
| --- | --- |
| `npm run test:watch` | Reruns the tests as you type |
| `npm run check` | Everything a pull request has to pass, in one go |
| `npm run format` | Fixes the code style |
| `npm run build` | Builds the library into `dist/` |
| `npm run docs:serve` | Opens the docs site at `http://localhost:4173/steps.js/` |
| `npm run docs:sync` | Copies the built library into the docs and redraws the figures |

You don't need a phone to work on the code. `simulateWalk()` makes a walk, and `replayWalk()` plays it through the same counter that a phone uses.

## Where things are

| Path | What is in it |
| --- | --- |
| `src/walk.ts` | The algorithm. Plain functions that turn readings into steps. Start here. |
| `src/sensors.ts` | Everything that differs between browsers: permissions, compass events, wake lock |
| `src/counter.ts` | `createStepCounter`, which connects the two and keeps the state |
| `src/stride.ts` | Setting and saving a stride |
| `src/simulate.ts`, `src/source.ts` | Made-up walks, and playing them back |
| `src/react.ts` | The hooks. They only wrap the counter, so no step logic belongs here |
| `test/` | Tests. `helpers/sensors.ts` is a fake phone |
| `docs/` | The website, in plain HTML, CSS and JavaScript |
| `scripts/` | Checks and figures. Each file says at the top what it is for |
| `examples/react/` | A small app that uses the hooks |

[How it works](https://opeoluwa-ogunlaja.github.io/steps.js/how-it-works.html) explains the algorithm with pictures.

## Make a change

1. Make a branch, and change one thing in it.
2. Add a test. For a bug, write the test that fails first.
3. If you changed something people use, update `docs/api.html` and add a line to `CHANGELOG.md`.
4. If you changed `src/`, run `npm run build` and `npm run docs:sync`, because the demos run the built file.
5. Run `npm run check`, then open a pull request.

A few rules keep the library small and easy to trust:

- **No runtime dependencies.**
- **No network requests**, in the library or on the site. Readings never leave the device.
- **Things that go wrong on a phone belong in the state, not in an exception.** Throw only when the code calling the library has a mistake in it, and say how to fix it.
- **The core never imports React.**

## Changing the algorithm

`test/parity.test.ts` holds `estimateWalk` to the exact numbers of the first version, on 19 saved signals. If one of those tests fails, you have changed what people measure, even if all the other tests pass.

That isn't forbidden. It has to be on purpose. Open an issue that shows a walk, recorded or simulated, that comes out wrong today and right with your change. Don't edit `test/fixtures/parity.json` to make the test pass. If the change is agreed, the old numbers are replaced in the same pull request and the changelog says what moved.

## Add a recorded walk

1. Open the [demo](https://opeoluwa-ogunlaja.github.io/steps.js/#demo) on your phone.
2. Walk, and count your own steps out loud. Then stop.
3. Tap "Save this walk as a file".
4. Open the file. Put your phone in `device`, such as `"Pixel 8"`, and the number you counted in `steps`.
5. Save it in `test/traces/` with a name that describes it, such as `pixel-8-chrome-slow.json`.
6. Run `npm test`.

If the count is wrong, that is worth even more. Add `"tolerance"` with the size of the miss, so the test passes, and say so in the pull request.

The file holds motion readings, compass directions, times, and the browser's name and version. It doesn't hold your location. [test/traces/README.md](test/traces/README.md) describes the format.

## Add a blog post

Posts explain one idea to someone who has never thought about it. Aim for about 500 words, a picture, and no maths that isn't needed.

1. Copy a post in `docs/blog/` and give the copy a short name, such as `walking-upstairs.html`. The name becomes the address.
2. Change the title, the description, the addresses and the dates in the `<head>`, then write the post.
3. Add it to the top of `docs/blog/index.html`, and to `docs/sitemap.xml` and `docs/feed.xml`.
4. Run `npm run build` and `npm run docs:check`. It lists anything you missed.

To add a figure, draw it from real library output in `scripts/figures.mjs`, then put `<!-- gen:… --><!-- /gen -->` in the post, with the figure's name in place of the dots, and run `npm run docs:sync`.

Ideas nobody has written yet: why stairs confuse a step counter, what a simulated walk leaves out, how to test code that needs a phone, and what your own field test showed.

## Change the docs

The HTML files are the source. There is no site generator, so what you edit is what people get. Code examples in the docs and the README are run by the tests exactly as written. Text between `<!-- gen:... -->` marks is filled in by `npm run docs:sync`, so don't edit it by hand.

Check your change on a narrow window and a wide one, in the light and the dark theme, and with the keyboard.

## Writing

This applies to the docs, comments and error messages.

- Use plain words and short sentences. Many readers speak English as a second language.
- Explain a technical term the first time it appears.
- Leave out hype, such as words that say something is fast or easy. Show it instead.
- Don't use the long dash. Use a full stop or a comma.
- Comments say why the code is the way it is. The code already says what it does.
- Don't give an accuracy figure that nobody has measured.
- Call a browser "tested" only when somebody has walked with it.

`npm run docs:check` catches some of these.

## Good first jobs

- **Use the plain compass when the better one is silent.** Some Android phones have the `deviceorientationabsolute` event but no magnetometer behind it, so it never sends a heading. `listenToOrientation` in `src/sensors.ts` could fall back to the plain event after a moment, and mark the heading as relative.
- **An example for another framework**, such as Vue or Svelte, next to `examples/react/`. `subscribe` and `getSnapshot` should be all you need.
- **The extra step.** A slow walk that starts suddenly can count one step too many. `test/walk.test.ts` has a test that shows it. This one changes the algorithm, so read the section above first.
- **More walks in `simulateWalk`**, such as a limp, or a pause in the middle.

## Behaviour

Be kind, and assume others mean well. The [code of conduct](CODE_OF_CONDUCT.md) is short. By contributing, you agree that your work is shared under the [MIT licence](LICENSE).
