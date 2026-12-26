/**
 * Distances are in pixels and positive towards later days, so they grow as the
 * content moves left.
 */

export const TOUCH_AXIS_LOCK_PX = 10;
/** Trackpads report a few pixels at a time, so the direction takes less. */
const WHEEL_AXIS_LOCK_PX = 8;
/** Movement the other way, beyond the gesture's own, that takes it over. */
const WHEEL_AXIS_SWITCH_PX = 24;
/** How far ahead a released touch is projected at its current speed. */
const TOUCH_MOMENTUM_MS = 150;
/** Pixels per millisecond that count as a flick rather than a slow drag. */
const TOUCH_FLICK_SPEED = 0.2;
/** Keeps one hard flick from flying past the days it was aimed at. */
const TOUCH_MAX_SPEED = 3;
const FRAME_MS = 16;

/** A trackpad swipe this long moves a day even when columns are wide. */
const WHEEL_MIN_SWIPE_PX = 100;
/** How long a coasting trackpad's current speed is taken to carry on. */
const WHEEL_MOMENTUM_MS = 250;
const WHEEL_SPEED_WINDOW_MS = 60;
/** Keeps events reported moments apart from adding up to a huge speed. */
const WHEEL_MAX_SPEED = 4;
/** Slower than any real momentum fades, to notice fingers that keep moving. */
const WHEEL_FADE_MS = 600;
/**
 * Momentum slows the whole time, so speed that holds this long is fingers.
 * Long enough that momentum reported in whole pixels still shows its fall.
 */
const WHEEL_STEADY_MS = 80;
const WHEEL_STEADY_RATIO = 0.95;
/** Slower than this, momentum's last events are too coarse to judge. */
const WHEEL_TAIL_SPEED = 0.25;

/** Spring stiffness per millisecond; higher values settle sooner. */
const SNAP_FROM_REST = 0.012;
const SNAP_MIN = 0.006;
const SNAP_MAX = 0.02;
/**
 * A spring as stiff as it gets needs this long, at the days' current speed, to
 * stop them without passing the day.
 */
const SNAP_MIN_STOP_MS = 2 / SNAP_MAX;

/** The dominant direction of a movement, or null while it is too short to tell. */
export function getTouchAxis(
  dx: number,
  dy: number,
  lockPx = TOUCH_AXIS_LOCK_PX,
) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < lockPx) return null;
  return Math.abs(dx) > Math.abs(dy) ? "x" : "y";
}

/**
 * Follows a trackpad gesture's direction: decided once it has moved a few
 * pixels, and changed only once the other direction clearly takes over.
 */
export function createWheelAxis() {
  let total = { dx: 0, dy: 0 };
  let axis: "x" | "y" | null = null;
  let against = 0;

  return (dx: number, dy: number) => {
    if (!axis) {
      total = { dx: total.dx + dx, dy: total.dy + dy };
      axis = getTouchAxis(total.dx, total.dy, WHEEL_AXIS_LOCK_PX);
      return { axis, isSwitch: false };
    }
    const [own, other] = axis === "x" ? [dx, dy] : [dy, dx];
    against = Math.max(0, against + Math.abs(other) - Math.abs(own));
    if (against < WHEEL_AXIS_SWITCH_PX) return { axis, isSwitch: false };
    against = 0;
    axis = axis === "x" ? "y" : "x";
    return { axis, isSwitch: true };
  };
}

/** A released touch's speed in pixels per millisecond. */
export function getTouchSpeed(distance: number, elapsed: number) {
  // Movements reported together carry no usable time between them.
  const speed = distance / Math.max(elapsed, FRAME_MS);
  return Math.max(-TOUCH_MAX_SPEED, Math.min(TOUCH_MAX_SPEED, speed));
}

/** The day a released touch snaps to: the closest, or the next on a flick. */
export function getTouchTarget(
  distance: number,
  speed: number,
  dayWidth: number,
) {
  const closest = Math.round((distance + speed * TOUCH_MOMENTUM_MS) / dayWidth);
  if (speed > TOUCH_FLICK_SPEED)
    return Math.max(closest, Math.floor(distance / dayWidth) + 1);
  if (speed < -TOUCH_FLICK_SPEED)
    return Math.min(closest, Math.ceil(distance / dayWidth) - 1);
  return closest;
}

/** The day a trackpad swipe snaps to; short swipes still move one day. */
export function getWheelTarget(
  distance: number,
  speed: number,
  dayWidth: number,
) {
  const projected = distance + speed * WHEEL_MOMENTUM_MS;
  const closest = Math.round(projected / dayWidth);
  if (Math.abs(projected) < Math.min(WHEEL_MIN_SWIPE_PX, dayWidth * 0.3))
    return closest;
  if (Math.abs(speed) > 0.15) {
    // Days that are still moving go on to a day they can stop at smoothly,
    // and never turn back.
    const direction = Math.sign(speed);
    const ahead = (day: number) => (day * dayWidth - distance) * direction;
    let day = closest;
    while (ahead(day) < Math.abs(speed) * SNAP_MIN_STOP_MS) day += direction;
    return day;
  }
  return closest === 0 ? Math.sign(projected) : closest;
}

/**
 * Measures a trackpad gesture's speed in pixels per millisecond, and notices
 * when it has passed its peak and is only coasting. The calendar then takes
 * over at that speed instead of waiting out the momentum's slow last events.
 */
export function createWheelMomentum() {
  let samples: { deltaX: number; time: number }[] = [];
  let speeds: { speed: number; time: number }[] = [];
  let speed = 0;
  let peak = 0;
  let peakDirection = 0;
  let release: { speed: number; time: number } | null = null;

  return ({ deltaX, time }: { deltaX: number; time: number }) => {
    const previous = samples.at(-1);
    samples = [
      ...samples.filter((s) => time - s.time <= WHEEL_SPEED_WINDOW_MS),
      { deltaX, time },
    ];
    const elapsed = time - samples[0]!.time;
    // The first sample's distance was covered before the window started.
    if (elapsed > 0) {
      const distance = samples.slice(1).reduce((sum, s) => sum + s.deltaX, 0);
      speed = distance / Math.max(elapsed, FRAME_MS);
    } else if (previous && time > previous.time) {
      // A pause emptied the window, so measure from the last event rather
      // than keep the speed from before the pause.
      speed = deltaX / Math.max(time - previous.time, FRAME_MS);
    }
    speed = Math.max(-WHEEL_MAX_SPEED, Math.min(WHEEL_MAX_SPEED, speed));
    speeds = [
      ...speeds.filter((s) => time - s.time <= 2 * WHEEL_STEADY_MS),
      { speed, time },
    ];
    const earlier = speeds
      .filter((s) => time - s.time >= WHEEL_STEADY_MS)
      .at(-1);
    const isFalling =
      !!earlier &&
      Math.abs(speed) < Math.abs(earlier.speed) * WHEEL_STEADY_RATIO;
    const isHolding =
      !!earlier && !isFalling && Math.abs(speed) > WHEEL_TAIL_SPEED;
    if (release) {
      const faded = Math.exp((release.time - time) / WHEEL_FADE_MS);
      // Momentum never turns around, so a swipe back is new fingers.
      const isFading =
        Math.sign(deltaX) !== -Math.sign(release.speed) &&
        !isHolding &&
        Math.abs(speed) <= Math.abs(release.speed) * faded + 0.15;
      if (isFading) return { speed, isCoasting: true };
      // Drop the trailing coasting history so the new swipe starts clean.
      release = null;
      samples = [{ deltaX, time }];
      speeds = [];
      speed = 0;
      peak = 0;
      peakDirection = 0;
      return { speed: 0, isCoasting: false };
    }
    // A swipe the other way starts from its own peak.
    if (speed && Math.sign(speed) !== peakDirection) {
      peak = 0;
      peakDirection = Math.sign(speed);
    }
    peak = Math.max(peak, Math.abs(speed));
    // Without a speed, a release could not tell its direction from a swipe
    // back.
    // An event going the other way is the fingers turning back, which the
    // window's earlier events still outweigh; momentum never turns around.
    if (
      peak >= 0.3 &&
      isFalling &&
      speed !== 0 &&
      Math.sign(deltaX) === Math.sign(speed) &&
      Math.abs(speed) <= Math.min(1, peak * 0.7)
    ) {
      release = { speed, time };
    }
    return { speed, isCoasting: release !== null };
  };
}

/**
 * Moves from one position to another, continuing at the speed the days already
 * have. Uses a critically damped spring, which does not bounce.
 */
export function createSnap(from: number, to: number, initialSpeed: number) {
  const offset = from - to;
  // From this stiffness down, a moving spring only ever slows down.
  const steady = offset ? (-2 * initialSpeed) / offset : 0;
  // Days too close to their target to stop in time arrive slower instead of
  // passing it and swinging back.
  const speed = steady > SNAP_MAX ? (-SNAP_MAX * offset) / 2 : initialSpeed;
  const stiffness =
    steady > 0
      ? Math.min(SNAP_MAX, Math.max(SNAP_MIN, steady))
      : SNAP_FROM_REST;
  const push = speed + stiffness * offset;

  return (elapsed: number) => {
    const decay = Math.exp(-stiffness * elapsed);
    const remaining = (offset + push * elapsed) * decay;
    const currentSpeed = push * decay - stiffness * remaining;
    return {
      position: to + remaining,
      isDone: Math.abs(remaining) < 0.5 && Math.abs(currentSpeed) < 0.02,
    };
  };
}
