import { afterEach, describe, expect, it, vi } from "vitest";
import { createMasterclass4LoopCompletion } from "../client/src/lib/masterclass4LoopCompletion";
import { createMasterclass4VideoTracker } from "../client/src/lib/masterclass4VideoTracking";

type LoopMedia = Parameters<
  ReturnType<typeof createMasterclass4LoopCompletion>["onTimeUpdate"]
>[0];

function mediaAt(
  currentTime: number,
  ranges: [number, number][] = [[0, currentTime]],
  overrides: Partial<LoopMedia> = {}
): LoopMedia {
  return {
    currentTime,
    duration: 100,
    seeking: false,
    paused: false,
    loop: true,
    ended: false,
    played: {
      length: ranges.length,
      start: (index: number) => ranges[index][0],
      end: (index: number) => ranges[index][1],
    },
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Masterclass 4 native loop completion adapter", () => {
  it("completes a genuine end-to-start loop without a native ended event", () => {
    const complete = vi.fn();
    const adapter = createMasterclass4LoopCompletion(complete);
    adapter.onTimeUpdate(mediaAt(0, []));
    adapter.onTimeUpdate(mediaAt(50));
    adapter.onTimeUpdate(mediaAt(99.5));
    expect(complete).not.toHaveBeenCalled();
    const wrapped = mediaAt(0.05, [[0, 100]]);
    adapter.onTimeUpdate(wrapped);
    expect(complete.mock.calls).toEqual([[wrapped]]);
  });

  it("accepts a native reset timeupdate while seeking is true", () => {
    const complete = vi.fn();
    const adapter = createMasterclass4LoopCompletion(complete);
    adapter.onTimeUpdate(mediaAt(99.75));
    const wrapped = mediaAt(0, [[0, 100]], { seeking: true });
    adapter.onTimeUpdate(wrapped);
    adapter.onSeeked(mediaAt(0, [[0, 100]]));
    expect(complete.mock.calls).toEqual([[wrapped]]);
  });

  it("can finish on seeked when played ranges become final after the reset", () => {
    const complete = vi.fn();
    const adapter = createMasterclass4LoopCompletion(complete);
    adapter.onTimeUpdate(mediaAt(99.75));
    adapter.onTimeUpdate(mediaAt(0, [[0, 99.75]], { seeking: true }));
    expect(complete).not.toHaveBeenCalled();
    const wrapped = mediaAt(0, [[0, 100]]);
    adapter.onSeeked(wrapped);
    expect(complete.mock.calls).toEqual([[wrapped]]);
  });

  it("also recognizes a native wrap first observed through seeked", () => {
    const complete = vi.fn();
    const adapter = createMasterclass4LoopCompletion(complete);
    adapter.onTimeUpdate(mediaAt(99.75));
    const wrapped = mediaAt(0, [[0, 100]]);
    adapter.onSeeked(wrapped);
    expect(complete.mock.calls).toEqual([[wrapped]]);
  });

  it("does not complete a manual backward seek with the end unwatched", () => {
    const complete = vi.fn();
    const adapter = createMasterclass4LoopCompletion(complete);
    adapter.onTimeUpdate(mediaAt(99.9));
    adapter.onTimeUpdate(mediaAt(0, [[0, 99.9]], { seeking: true }));
    adapter.onSeeked(mediaAt(0, [[0, 99.9]]));
    adapter.onTimeUpdate(mediaAt(0.1, [[0, 99.9]]));
    expect(complete).not.toHaveBeenCalled();
  });

  it("does not count a partially watched seek-to-end followed by a wrap", () => {
    const complete = vi.fn();
    const adapter = createMasterclass4LoopCompletion(complete);
    adapter.onTimeUpdate(mediaAt(5));
    adapter.onTimeUpdate(mediaAt(99, [[0, 5]], { seeking: true }));
    adapter.onSeeked(mediaAt(99, [[0, 5]]));
    adapter.onTimeUpdate(mediaAt(99.75, [[0, 5], [99, 99.75]]));
    adapter.onTimeUpdate(mediaAt(0, [[0, 5], [99, 100]], { seeking: true }));
    adapter.onSeeked(mediaAt(0, [[0, 5], [99, 100]]));
    expect(complete).not.toHaveBeenCalled();
  });

  it("does not arm from a seeked landing at the end or an initial full range", () => {
    const complete = vi.fn();
    const adapter = createMasterclass4LoopCompletion(complete);
    adapter.onTimeUpdate(mediaAt(0, [[0, 100]]));
    adapter.onSeeked(mediaAt(99.75, [[0, 100]]));
    adapter.onTimeUpdate(mediaAt(0, [[0, 100]], { seeking: true }));
    adapter.onSeeked(mediaAt(0, [[0, 100]]));
    expect(complete).not.toHaveBeenCalled();
  });

  it("requires the reset to be near zero and have a near-end predecessor", () => {
    const complete = vi.fn();
    const adapter = createMasterclass4LoopCompletion(complete);
    adapter.onTimeUpdate(mediaAt(50, [[0, 100]]));
    adapter.onTimeUpdate(mediaAt(0, [[0, 100]]));
    adapter.onTimeUpdate(mediaAt(99.75, [[0, 100]]));
    adapter.onTimeUpdate(mediaAt(10, [[0, 100]], { seeking: true }));
    adapter.onSeeked(mediaAt(10, [[0, 100]]));
    adapter.onTimeUpdate(mediaAt(0, [[0, 100]]));
    expect(complete).not.toHaveBeenCalled();
  });

  it("merges unordered overlapping played ranges without counting gaps", () => {
    const complete = vi.fn();
    const adapter = createMasterclass4LoopCompletion(complete);
    adapter.onTimeUpdate(mediaAt(99.75));
    adapter.onTimeUpdate(mediaAt(0, [[60, 100], [0, 40]]));
    expect(complete).not.toHaveBeenCalled();
    adapter.onTimeUpdate(mediaAt(99.75));
    adapter.onTimeUpdate(mediaAt(0, [[60, 100], [0, 40], [30, 65], [5, 10]]));
    expect(complete).toHaveBeenCalledOnce();
  });

  it("allows only a tiny floating-point tolerance at the played boundaries", () => {
    const complete = vi.fn();
    const adapter = createMasterclass4LoopCompletion(complete);
    adapter.onTimeUpdate(mediaAt(99.75));
    adapter.onTimeUpdate(mediaAt(0, [[0, 99.999]]));
    expect(complete).not.toHaveBeenCalled();
    adapter.onTimeUpdate(mediaAt(99.75));
    adapter.onTimeUpdate(mediaAt(0, [[0.0000005, 50], [50.0000005, 99.9999995]]));
    expect(complete).toHaveBeenCalledOnce();
  });

  it("ignores invalid ranges and unavailable TimeRanges, then recovers", () => {
    const complete = vi.fn();
    const adapter = createMasterclass4LoopCompletion(complete);
    const badRanges: LoopMedia["played"][] = [
      mediaAt(0, [[NaN, 100], [0, Infinity], [100, 0], [0, 0]]).played,
      { length: -1, start: () => 0, end: () => 100 },
      { length: 1.5, start: () => 0, end: () => 100 },
      { length: 1, start: () => { throw new Error("unavailable"); }, end: () => 100 },
    ];
    for (const played of badRanges) {
      adapter.onTimeUpdate(mediaAt(99.75));
      expect(() => adapter.onTimeUpdate(mediaAt(0, [], { played }))).not.toThrow();
    }
    expect(complete).not.toHaveBeenCalled();
    adapter.onTimeUpdate(mediaAt(99.75));
    adapter.onTimeUpdate(mediaAt(0, [[0, 100]]));
    expect(complete).toHaveBeenCalledOnce();
  });

  it.each([0, -1, NaN, Infinity, -Infinity])(
    "ignores invalid duration %s and cannot reuse a stale wrap candidate",
    duration => {
      const complete = vi.fn();
      const adapter = createMasterclass4LoopCompletion(complete);
      adapter.onTimeUpdate(mediaAt(99.75));
      adapter.onTimeUpdate(mediaAt(0, [[0, 100]], { duration }));
      adapter.onTimeUpdate(mediaAt(0, [[0, 100]]));
      expect(complete).not.toHaveBeenCalled();
      adapter.onTimeUpdate(mediaAt(99.75));
      adapter.onTimeUpdate(mediaAt(0, [[0, 100]]));
      expect(complete).toHaveBeenCalledOnce();
    }
  );

  it.each([NaN, Infinity, -Infinity, -1, 101])(
    "ignores invalid currentTime %s",
    currentTime => {
      const complete = vi.fn();
      const adapter = createMasterclass4LoopCompletion(complete);
      adapter.onTimeUpdate(mediaAt(99.75));
      adapter.onTimeUpdate(mediaAt(currentTime, [[0, 100]]));
      adapter.onTimeUpdate(mediaAt(0, [[0, 100]]));
      expect(complete).not.toHaveBeenCalled();
    }
  );

  it("does not carry a wrap candidate across a duration change", () => {
    const complete = vi.fn();
    const adapter = createMasterclass4LoopCompletion(complete);
    adapter.onTimeUpdate(mediaAt(99.75));
    adapter.onTimeUpdate(mediaAt(0, [[0, 50]], { duration: 50 }));
    expect(complete).not.toHaveBeenCalled();
  });

  it("does not infer completion from paused scrubbing or non-loop playback", () => {
    const complete = vi.fn();
    const adapter = createMasterclass4LoopCompletion(complete);
    adapter.onTimeUpdate(mediaAt(99.75, [[0, 100]], { paused: true }));
    adapter.onTimeUpdate(mediaAt(0, [[0, 100]], { paused: true }));
    adapter.onTimeUpdate(mediaAt(99.75));
    adapter.onSeeked(mediaAt(0, [[0, 100]], { paused: true }));
    adapter.onTimeUpdate(mediaAt(99.75, [[0, 100]], { loop: false }));
    adapter.onTimeUpdate(mediaAt(0, [[0, 100]], { loop: false, ended: true }));
    expect(complete).not.toHaveBeenCalled();
  });

  it("deduplicates reset events and subsequent loops for this pageview", () => {
    const complete = vi.fn();
    const adapter = createMasterclass4LoopCompletion(complete);
    for (let loop = 0; loop < 3; loop++) {
      adapter.onTimeUpdate(mediaAt(99.75, [[0, 100]]));
      adapter.onTimeUpdate(mediaAt(0, [[0, 100]], { seeking: true }));
      adapter.onSeeked(mediaAt(0, [[0, 100]]));
      adapter.onTimeUpdate(mediaAt(0.1, [[0, 100]]));
    }
    expect(complete).toHaveBeenCalledOnce();
  });

  it("contains a throwing completion callback without retrying it", () => {
    const complete = vi.fn(() => { throw new Error("analytics unavailable"); });
    const adapter = createMasterclass4LoopCompletion(complete);
    adapter.onTimeUpdate(mediaAt(99.75));
    expect(() => adapter.onTimeUpdate(mediaAt(0, [[0, 100]]))).not.toThrow();
    adapter.onSeeked(mediaAt(0, [[0, 100]]));
    expect(complete).toHaveBeenCalledOnce();
  });

  it("delegates one 100 percent event to the unchanged existing tracker", () => {
    const queue: unknown[] = [];
    vi.stubGlobal("window", { dataLayer: queue });
    const tracker = createMasterclass4VideoTracker();
    const adapter = createMasterclass4LoopCompletion(media => tracker.onEnded(media));
    tracker.onPlay();
    for (const currentTime of [25, 50, 75, 99.75]) {
      const media = mediaAt(currentTime);
      tracker.onTimeUpdate(media);
      adapter.onTimeUpdate(media);
    }
    const wrapped = mediaAt(0, [[0, 100]], { seeking: true });
    tracker.onTimeUpdate(wrapped);
    adapter.onTimeUpdate(wrapped);
    adapter.onSeeked(mediaAt(0, [[0, 100]]));
    tracker.onEnded(wrapped);
    expect(queue).toEqual([
      { event: "video_start", video_title: "Dr. Al-Deek 51s Video", video_percent: 0 },
      { event: "video_progress", video_title: "Dr. Al-Deek 51s Video", video_percent: 25 },
      { event: "video_progress", video_title: "Dr. Al-Deek 51s Video", video_percent: 50 },
      { event: "video_progress", video_title: "Dr. Al-Deek 51s Video", video_percent: 75 },
      { event: "video_complete", video_title: "Dr. Al-Deek 51s Video", video_percent: 100 },
    ]);
  });
});
