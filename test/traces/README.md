# Recorded walks

Every `.json` file in this folder is a walk that somebody recorded on a real phone. The tests check that steps.js still counts it correctly. There are none yet, so yours would be the first. [CONTRIBUTING.md](../../CONTRIBUTING.md#add-a-recorded-walk) says how to add one.

```json
{
  "device": "Pixel 8",
  "browser": "Mozilla/5.0 (Linux; Android 16) ...",
  "steps": 24,
  "counted": 23,
  "interrupted": false,
  "tolerance": 1,
  "samples": [{ "t": 0, "mag": 9.81, "heading": 92.5 }]
}
```

| Field | Meaning |
| --- | --- |
| `device` | The phone. You fill this in. |
| `browser` | How the browser names itself. The demo fills this in. |
| `steps` | What you counted out loud. You fill this in. This is the number the test uses. |
| `counted` | What steps.js counted at the time. |
| `interrupted` | Whether the page was hidden or readings stopped. |
| `tolerance` | How far off the count may be. Leave it out if it should be exact. |
| `samples` | Seconds since the start, size of the acceleration in m/s² with gravity included, and compass heading in degrees or `null`. |
