type LoopMedia = Pick<
  HTMLMediaElement,
  "currentTime" | "duration" | "played" | "seeking" | "paused" | "loop" | "ended"
>;

const RANGE_EPSILON = 1e-6;

/** Conservative evidence of a complete viewing, rather than a seek to the end. */
function fullyPlayed(played: TimeRanges, duration: number): boolean {
  if (!Number.isInteger(played.length) || played.length <= 0) return false;
  const ranges: [number, number][] = [];
  for (let index = 0; index < played.length; index++) {
    const start = played.start(index);
    const end = played.end(index);
    if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
      ranges.push([start, end]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  let coveredUntil = 0;
  for (const [start, end] of ranges) {
    if (start > coveredUntil + RANGE_EPSILON) return false;
    coveredUntil = Math.max(coveredUntil, end);
    if (coveredUntil >= duration - RANGE_EPSILON) return true;
  }
  return false;
}

/**
 * Page-local bridge for native loop playback, which does not dispatch `ended`.
 * Keep one instance per pageview and pass the existing tracker's onEnded here.
 * Completion intentionally requires full played coverage, so a partial-watch
 * seek to the end cannot masquerade as a completed loop.
 */
export function createMasterclass4LoopCompletion(
  onComplete: (media: LoopMedia) => void
) {
  let completed = false;
  let nearEndPlayback = false;
  let lastDuration: number | undefined;

  function observe(media: LoopMedia, canArm: boolean) {
    if (completed) return;
    try {
      const { currentTime, duration, seeking, paused, loop } = media;
      if (
        !loop ||
        !Number.isFinite(duration) ||
        duration <= RANGE_EPSILON ||
        !Number.isFinite(currentTime) ||
        currentTime < 0 ||
        currentTime > duration
      ) {
        nearEndPlayback = false;
        lastDuration = undefined;
        return;
      }
      if (lastDuration !== duration) nearEndPlayback = false;
      lastDuration = duration;
      const edge = Math.min(1, duration / 4);
      const atStart = currentTime <= edge;
      if (nearEndPlayback && atStart && !paused) {
        if (fullyPlayed(media.played, duration)) {
          completed = true;
          onComplete(media);
          return;
        }
        // Native looping can emit timeupdate at zero during its internal seek;
        // retain the candidate until seeked can inspect the final played ranges.
        if (seeking) return;
      }
      nearEndPlayback =
        canArm && !seeking && !paused && currentTime >= duration - edge;
    } catch {
      // Source changes and unavailable TimeRanges must not affect playback.
      nearEndPlayback = false;
    }
  }

  return {
    onTimeUpdate(media: LoopMedia) {
      observe(media, true);
    },
    onSeeked(media: LoopMedia) {
      // A manual seek landing near the end is not evidence of playback there.
      observe(media, false);
    },
  };
}
