// What to tell someone when a walk can't start, or ends in a way they didn't choose.

const REASONS = {
  'time-limit': 'That walk reached the 5 minute limit, so it ended by itself. The result is kept.',
  'no-signal':
    'No motion readings arrived, so this device probably has no motion sensor. Open this page on a phone, or use the simulated walk.',
  'needs-permission': 'Your browser needs your permission first. Tap “Allow motion sensors”.',
  denied:
    'Motion access was refused, so steps can’t be counted. To be asked again, close this tab and open the page in a new one. If that doesn’t work, clear this site’s data in your browser settings.',
  unsupported:
    'This browser can’t read motion sensors. Open this page in Safari or Chrome on a phone, or use the simulated walk.',
  insecure: 'Browsers only share motion sensors with secure pages. Open this page with https://.'
}

/** A sentence for the person walking, or an empty string when nothing needs saying. */
export function explain({ status, reason, steps, interrupted, permission }) {
  if (reason in REASONS) return REASONS[reason]
  if (interrupted)
    return 'The page was hidden or the readings stopped during this walk, so steps may be missing. Walk it again with the screen on.'
  if (status === 'done' && !steps)
    return 'No steps were found. Hold the phone steady in front of you, walk at least four steps at an even pace, then stop.'
  if (permission.compass === 'denied')
    return 'The compass was refused, so you get steps and distance but no direction.'
  return ''
}

/** True on something that is likely to have a motion sensor in it. */
export const isPhone = () =>
  matchMedia('(pointer: coarse)').matches &&
  'DeviceMotionEvent' in window &&
  navigator.maxTouchPoints > 0
