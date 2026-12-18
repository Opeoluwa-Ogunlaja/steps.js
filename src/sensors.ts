/**
 * The phone's motion sensor and compass, and the permission each one needs.
 * Browsers differ a lot here, so every difference is dealt with in this file.
 */

/**
 * - `unknown`: not looked at yet, as on a server
 * - `prompt`: the browser has to be asked, from a tap
 * - `granted`: allowed, or there is nothing to ask
 * - `denied`: the person or the browser said no
 * - `unavailable`: this browser or page doesn't have it
 */
export type PermissionStatus = 'unknown' | 'prompt' | 'granted' | 'denied' | 'unavailable'

/** Motion and compass are separate, because counting steps only needs motion. */
export interface Permissions {
  motion: PermissionStatus
  compass: PermissionStatus
}

/** One reading of how the phone is held. */
export interface OrientationReading {
  /** Where the top edge points, in degrees clockwise. `undefined` means "ignore this one". */
  heading: number | null | undefined
  /** `heading` is measured from north. */
  absolute: boolean
  /** Angle between the screen and level ground, 0 to 90 degrees. */
  tilt: number | null
}

// These are missing from TypeScript's types. Safari on iOS has had the first since
// iOS 13, and newer versions of Chrome have it too. Only iOS has the heading.
interface AskFirst {
  requestPermission?: (absolute?: boolean) => Promise<'granted' | 'denied'>
}
interface IosOrientationEvent extends DeviceOrientationEvent {
  webkitCompassHeading?: number
  webkitCompassAccuracy?: number
}

/** The browser has an orientation event that promises to measure from north. */
const hasAbsoluteEvent = () => 'ondeviceorientationabsolute' in window

type SensorEventName = 'DeviceMotionEvent' | 'DeviceOrientationEvent'

const sensor = (name: SensorEventName) =>
  (globalThis as unknown as Record<SensorEventName, AskFirst | undefined>)[name]

/** Browsers hide or silence the sensors on a page that isn't secure. */
export const isInsecure = () => typeof window !== 'undefined' && window.isSecureContext === false

/** What can be known about a sensor without asking the person. */
export function initialPermission(name: SensorEventName): PermissionStatus {
  if (typeof window === 'undefined') return 'unknown'
  if (isInsecure() || !sensor(name)) return 'unavailable'
  return typeof sensor(name)!.requestPermission === 'function' ? 'prompt' : 'granted'
}

/**
 * Ask for one sensor. This calls the browser before it returns, because Safari
 * only listens during the tap itself.
 */
export function askPermission(
  name: SensorEventName,
  current: PermissionStatus
): Promise<PermissionStatus> {
  const request = sensor(name)?.requestPermission
  if (current === 'unavailable' || current === 'granted' || !request)
    return Promise.resolve(current)
  try {
    // The argument asks for the compass behind the absolute event. Motion ignores it.
    return request.call(sensor(name), hasAbsoluteEvent()).then(
      answer => (answer === 'granted' ? 'granted' : 'denied'),
      // Safari rejects when there was no tap. Nobody has refused, so it can be asked again.
      () => 'prompt'
    )
  } catch {
    return Promise.resolve('prompt')
  }
}

/** Listen to the motion sensor. Returns a function that stops. */
export function listenToMotion(onReading: (mag: number) => void): () => void {
  const handle = (event: DeviceMotionEvent) => {
    const a = event.accelerationIncludingGravity
    // Desktop browsers can send one empty event and then nothing.
    if (a?.x == null || a.y == null || a.z == null) return
    onReading(Math.hypot(a.x, a.y, a.z))
  }
  window.addEventListener('devicemotion', handle)
  return () => window.removeEventListener('devicemotion', handle)
}

const radians = (degrees: number) => (degrees * Math.PI) / 180

/** Turn a browser's orientation event into a heading and a tilt. */
export function readOrientation(event: DeviceOrientationEvent): OrientationReading {
  const { webkitCompassHeading: ios, webkitCompassAccuracy: accuracy } =
    event as IosOrientationEvent
  let heading: number | null | undefined = null
  let absolute = false
  if (typeof ios === 'number' && !Number.isNaN(ios)) {
    // Negative accuracy is how iOS says the compass can't be trusted. Falling back to
    // alpha would mix two different zero directions in one track, so skip it instead.
    const usable = ios >= 0 && !(typeof accuracy === 'number' && accuracy < 0)
    heading = usable ? ios % 360 : undefined
    absolute = usable
  } else if (event.alpha != null) {
    // alpha turns anticlockwise and a compass heading turns clockwise.
    heading = (360 - event.alpha) % 360
    absolute = event.absolute === true || event.type === 'deviceorientationabsolute'
  }

  let tilt: number | null = null
  if (event.beta != null && event.gamma != null) {
    const level = Math.cos(radians(event.beta)) * Math.cos(radians(event.gamma))
    tilt = Math.min(90, (Math.acos(Math.min(1, Math.max(-1, level))) * 180) / Math.PI)
  }
  return { heading, absolute, tilt }
}

/** Listen to the compass and tilt. Returns a function that stops. */
export function listenToOrientation(onReading: (reading: OrientationReading) => void): () => void {
  // The plain event may measure from wherever the phone happened to start, so
  // prefer the one that promises north. iOS has only the plain one, with its own heading.
  const name = hasAbsoluteEvent() ? 'deviceorientationabsolute' : 'deviceorientation'
  const handle = (event: Event) => onReading(readOrientation(event as DeviceOrientationEvent))
  window.addEventListener(name, handle)
  return () => window.removeEventListener(name, handle)
}

/** Keep the screen on until the returned function is called. Does nothing where unsupported. */
export function keepAwake(): () => void {
  let done = false
  let lock: { release(): Promise<void> } | undefined
  const release = () => void lock?.release().catch(() => {})
  const request = async () => {
    try {
      lock = await navigator.wakeLock.request('screen')
      // The walk may have ended while the browser was deciding.
      if (done) release()
    } catch {
      // Unsupported, or refused to save battery. The walk works without it.
    }
  }
  // The browser drops the lock when the page is hidden, so ask again on return.
  const onVisible = () => {
    if (!document.hidden) void request()
  }
  void request()
  document.addEventListener('visibilitychange', onVisible)
  return () => {
    done = true
    document.removeEventListener('visibilitychange', onVisible)
    release()
  }
}
