type VideoMedia = Pick<HTMLMediaElement, "duration" | "played">;
type VideoPayload = {
  event: "video_start" | "video_progress" | "video_complete";
  video_title: "Dr. Al-Deek 51s Video";
  video_percent: 0 | 25 | 50 | 75 | 100;
};

export interface Masterclass4VideoTracker {
  onPlay(): void;
  onTimeUpdate(media: VideoMedia): void;
  onEnded(media?: VideoMedia): void;
}

/** Keep one tracker in a useRef for the pageview; replay never resets events. */
export function createMasterclass4VideoTracker(): Masterclass4VideoTracker {
  const sent = new Set<VideoPayload["video_percent"]>();

  function sendOnce(
    event: VideoPayload["event"],
    percent: VideoPayload["video_percent"]
  ) {
    if (sent.has(percent)) return;
    sent.add(percent);
    try {
      if (typeof window === "undefined") return;
      // Local structural type only; do not replace malformed existing queues.
      const browser = window as unknown as {
        dataLayer?: { push(payload: VideoPayload): unknown } | null;
      };
      const queue = (browser.dataLayer ??= [] as VideoPayload[]);
      if (typeof queue.push !== "function") return;
      queue.push({
        event,
        video_title: "Dr. Al-Deek 51s Video",
        video_percent: percent,
      });
    } catch {
      // Analytics must never interrupt native playback.
    }
  }

  function onTimeUpdate(media: VideoMedia) {
    if (!sent.has(0)) return;
    try {
      const { duration, played } = media;
      if (!Number.isFinite(duration) || duration <= 0) return;
      const length = played.length;
      if (!Number.isInteger(length) || length < 0) return;
      const ranges: [number, number][] = [];
      for (let index = 0; index < length; index++) {
        const start = played.start(index);
        const end = played.end(index);
        if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
        const from = Math.max(0, start);
        const to = Math.min(duration, end);
        if (to > from) ranges.push([from, to]);
      }
      ranges.sort((a, b) => a[0] - b[0]);
      let watched = 0;
      let coveredUntil = 0;
      for (const [start, end] of ranges) {
        watched += Math.max(0, end - Math.max(start, coveredUntil));
        coveredUntil = Math.max(coveredUntil, end);
      }
      const percent = (watched / duration) * 100;
      for (const milestone of [25, 50, 75] as const) {
        if (percent >= milestone) sendOnce("video_progress", milestone);
      }
    } catch {
      // Metadata or TimeRanges may be unavailable while the source changes.
    }
  }

  return {
    onPlay() {
      sendOnce("video_start", 0);
    },
    onTimeUpdate,
    onEnded(media) {
      if (!sent.has(0)) return;
      if (media) onTimeUpdate(media);
      sendOnce("video_complete", 100);
    },
  };
}
