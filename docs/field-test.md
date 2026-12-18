# Field test

A plan for checking steps.js against a tape measure. It takes about 40 minutes for one phone.

Nobody has published an accuracy figure for steps.js, because nobody has done this yet. Write down every walk, also the bad ones. A result you leave out is worth less than one that looks wrong.

## You need

- a phone, and the site open on it: <https://opeoluwa-ogunlaja.github.io/steps.js/>
- a tape measure, and something to mark the ground with
- a flat, open place with 50 metres of room, away from cars, railings and steel buildings
- a friend to write things down, if you can

Mark a straight line with points at 0, 10, 20 and 50 metres. Mark a second line of 10 metres that leaves the 10 metre point at a right angle.

## Phones to try

Test at least one of each if you can: Safari on an iPhone, Chrome on Android, Samsung Internet, and Firefox on Android. One cheap Android phone is worth more than a second expensive one.

## The walks

Hold the phone flat in front of you with its top edge pointing ahead. Count your steps out loud. Start the demo, walk, stop, then write down what it says. Save each walk as a file.

Before you start, open the [guide](https://opeoluwa-ogunlaja.github.io/steps.js/guide.html#calibration) and choose "Forget it" if a stride is saved.

| | Walk | Times | Should give |
| --- | --- | --- | --- |
| A | 20 m, normal pace, no stride set | 5 | your own step count, and a rough distance |
| | **Now set your stride over the 20 m line** | 1 | |
| B | 20 m, normal pace | 5 | 20 m |
| C | 20 m, slow | 3 | 20 m |
| D | 20 m, fast | 3 | 20 m |
| E | 50 m, normal pace | 3 | 50 m |
| F | 10 m, turn right, 10 m | 3 | 14.1 m in a straight line, 20 m walked |
| G | 20 m out and back | 3 | about 0 m in a straight line, 40 m walked |
| H | Stand still for 30 seconds | 2 | 0 steps |
| I | Phone in a trouser pocket, 20 m | 3 | nothing is promised here, so write what happens |

For F, also write the direction, and check it against a real compass or a map.

Then try to break it, and write what the page says each time: refuse the motion permission, refuse only the compass, lock the screen during a walk, and switch to another tab during a walk.

## Write it down

Phone: ____________ System version: ____________ Browser and version: ____________

Your height: ________ Place and ground: ____________ Date: ____________

| Walk | Steps you counted | Steps on the page | Tape, m | Straight line, m | Distance walked, m | Direction | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A1 | | | 20 | | | | |
| A2 | | | 20 | | | | |
| A3 | | | 20 | | | | |
| … | | | | | | | |

## Send it

Paste the table into a [phone report](https://github.com/opeoluwa-ogunlaja/steps.js/issues/new?template=phone-report.yml). If you can, add the saved walks [as tests](https://github.com/opeoluwa-ogunlaja/steps.js/blob/main/CONTRIBUTING.md#add-a-recorded-walk).

## Before anyone publishes a figure

- Use walks B to E, from at least five people and four kinds of phone.
- Give the typical error and the worst one, with the number of walks, people and phones.
- Keep walks with a stride set apart from walks without one.
- Link to the raw tables.
