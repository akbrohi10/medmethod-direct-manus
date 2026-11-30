import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMasterclass4VideoTracker } from "../client/src/lib/masterclass4VideoTracking";

function mediaAt(
  ranges: [number, number][] = [],
  duration = 100,
  currentTime = 0
) {
  return {
    duration,
    currentTime,
    played: {
      length: ranges.length,
      start: (index: number) => ranges[index][0],
      end: (index: number) => ranges[index][1],
    },
  };
}

const start = {
  event: "video_start",
  video_title: "Dr. Al-Deek 51s Video",
  video_percent: 0,
};
const progress = (video_percent: number) => ({
  event: "video_progress",
  video_title: "Dr. Al-Deek 51s Video",
  video_percent,
});
const complete = {
  event: "video_complete",
  video_title: "Dr. Al-Deek 51s Video",
  video_percent: 100,
};

let queue: unknown[];
beforeEach(() => {
  queue = [];
  vi.stubGlobal("window", { dataLayer: queue });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Masterclass 4 native video tracker", () => {
  it("pushes only the exact ordered payloads and never calls other providers", () => {
    const browser = { dataLayer: queue, gtag: vi.fn(), hj: vi.fn(), fbq: vi.fn() };
    vi.stubGlobal("window", browser);
    const tracker = createMasterclass4VideoTracker();
    tracker.onPlay();
    tracker.onTimeUpdate(mediaAt([[0, 25]]));
    tracker.onTimeUpdate(mediaAt([[0, 50]]));
    tracker.onTimeUpdate(mediaAt([[0, 75]]));
    tracker.onTimeUpdate(mediaAt([[0, 100]]));
    expect(queue).toEqual([start, progress(25), progress(50), progress(75)]);
    tracker.onEnded();
    expect(queue).toEqual([
      start,
      progress(25),
      progress(50),
      progress(75),
      complete,
    ]);
    expect(browser.gtag).not.toHaveBeenCalled();
    expect(browser.hj).not.toHaveBeenCalled();
    expect(browser.fbq).not.toHaveBeenCalled();
  });

  it("ignores timeupdate and ended before the first play", () => {
    const tracker = createMasterclass4VideoTracker();
    tracker.onTimeUpdate(mediaAt([[0, 100]]));
    tracker.onEnded(mediaAt([[0, 100]]));
    expect(queue).toEqual([]);
    tracker.onPlay();
    expect(queue).toEqual([start]);
  });

  it.each([25, 50, 75])("counts the exact %s percent boundary without rounding", milestone => {
    const tracker = createMasterclass4VideoTracker();
    tracker.onPlay();
    tracker.onTimeUpdate(mediaAt([[0, milestone * 2 - 0.01]], 200));
    expect(queue).not.toContainEqual(progress(milestone));
    tracker.onTimeUpdate(mediaAt([[0, milestone * 2]], 200));
    expect(queue).toContainEqual(progress(milestone));
  });

  it("sums disjoint played ranges, not the seek position or gaps", () => {
    const tracker = createMasterclass4VideoTracker();
    tracker.onPlay();
    tracker.onTimeUpdate(mediaAt([[0, 10], [80, 90]], 100, 99));
    expect(queue).toEqual([start]);
    tracker.onTimeUpdate(mediaAt([[0, 10], [80, 95]], 100, 99));
    expect(queue).toEqual([start, progress(25)]);
    tracker.onTimeUpdate(mediaAt([[0, 30], [60, 85]], 100, 99));
    expect(queue).toEqual([start, progress(25), progress(50)]);
  });

  it("does not count seek-only timeupdates as watched progress", () => {
    const tracker = createMasterclass4VideoTracker();
    tracker.onPlay();
    tracker.onTimeUpdate(mediaAt([], 100, 100));
    tracker.onTimeUpdate(mediaAt([[0, 1]], 100, 99));
    tracker.onTimeUpdate(mediaAt([[0, 1], [99, 100]], 100, 100));
    expect(queue).toEqual([start]);
  });

  it("counts only the union of unsorted, overlapping, and nested ranges", () => {
    const tracker = createMasterclass4VideoTracker();
    tracker.onPlay();
    tracker.onTimeUpdate(mediaAt([[10, 20], [0, 15], [2, 5], [0, 15]]));
    expect(queue).toEqual([start]);
    tracker.onTimeUpdate(mediaAt([[10, 25], [0, 15], [2, 5]]));
    expect(queue).toEqual([start, progress(25)]);
    tracker.onTimeUpdate(mediaAt([[40, 60], [0, 45], [5, 10]]));
    expect(queue).toEqual([start, progress(25), progress(50)]);
  });

  it("ignores invalid ranges and clips played ranges to the duration", () => {
    const tracker = createMasterclass4VideoTracker();
    tracker.onPlay();
    tracker.onTimeUpdate(mediaAt([[NaN, 100], [0, Infinity], [30, 10], [-20, 10], [90, 120]]));
    expect(queue).toEqual([start]);
    tracker.onTimeUpdate(mediaAt([[-20, 25], [110, 120]]));
    expect(queue).toEqual([start, progress(25)]);
  });

  it.each([0, -1, NaN, Infinity, -Infinity])("ignores invalid duration %s and recovers", duration => {
    const tracker = createMasterclass4VideoTracker();
    tracker.onPlay();
    tracker.onTimeUpdate(mediaAt([[0, 100]], duration));
    expect(queue).toEqual([start]);
    tracker.onTimeUpdate(mediaAt([[0, 50]]));
    expect(queue).toEqual([start, progress(25), progress(50)]);
  });

  it("deduplicates starts, updates, completion, and replay for the pageview", () => {
    const tracker = createMasterclass4VideoTracker();
    for (let replay = 0; replay < 3; replay++) {
      tracker.onPlay();
      tracker.onPlay();
      tracker.onTimeUpdate(mediaAt([[0, 10]]));
      tracker.onTimeUpdate(mediaAt([[0, 80]]));
      tracker.onTimeUpdate(mediaAt([[0, 80]]));
      tracker.onEnded(mediaAt([[0, 100]]));
      tracker.onEnded();
    }
    expect(queue).toEqual([start, progress(25), progress(50), progress(75), complete]);
  });

  it("sends complete explicitly on end without forcing unwatched milestones", () => {
    const tracker = createMasterclass4VideoTracker();
    tracker.onPlay();
    tracker.onEnded(mediaAt([[0, 1], [99, 100]], 100, 100));
    tracker.onEnded();
    expect(queue).toEqual([start, complete]);
  });

  it("uses genuine final played ranges before completing and works without media", () => {
    const tracker = createMasterclass4VideoTracker();
    tracker.onPlay();
    tracker.onEnded(mediaAt([[0, 75]]));
    expect(queue).toEqual([start, progress(25), progress(50), progress(75), complete]);
    const second = createMasterclass4VideoTracker();
    second.onPlay();
    second.onEnded();
    expect(queue.slice(-2)).toEqual([start, complete]);
  });

  it("tolerates unavailable TimeRanges and still completes with invalid duration", () => {
    const tracker = createMasterclass4VideoTracker();
    const media = mediaAt([[0, 100]]);
    media.played.start = () => { throw new Error("ranges unavailable"); };
    tracker.onPlay();
    expect(() => tracker.onTimeUpdate(media)).not.toThrow();
    expect(queue).toEqual([start]);
    expect(() => tracker.onEnded(mediaAt([], NaN))).not.toThrow();
    expect(queue).toEqual([start, complete]);
  });

  it("creates a missing queue without adding provider functions", () => {
    const browser = {};
    vi.stubGlobal("window", browser);
    createMasterclass4VideoTracker().onPlay();
    expect(browser).toEqual({ dataLayer: [start] });
  });

  it.each([false, 42, "invalid", {}, { push: "invalid" }])("leaves malformed dataLayer %j unchanged", dataLayer => {
    const browser = { dataLayer };
    vi.stubGlobal("window", browser);
    const tracker = createMasterclass4VideoTracker();
    expect(() => {
      tracker.onPlay();
      tracker.onTimeUpdate(mediaAt([[0, 100]]));
      tracker.onEnded();
    }).not.toThrow();
    expect(browser.dataLayer).toBe(dataLayer);
  });

  it("tolerates throwing queues and does not retry duplicate events", () => {
    const push = vi.fn(() => { throw new Error("queue unavailable"); });
    vi.stubGlobal("window", { dataLayer: { push } });
    const tracker = createMasterclass4VideoTracker();
    expect(() => {
      tracker.onPlay();
      tracker.onPlay();
      tracker.onTimeUpdate(mediaAt([[0, 100]]));
      tracker.onEnded();
      tracker.onEnded();
    }).not.toThrow();
    expect(push.mock.calls).toEqual([
      [start], [progress(25)], [progress(50)], [progress(75)], [complete],
    ]);
  });

  it("tolerates inaccessible dataLayer and SSR without creating window", () => {
    vi.stubGlobal("window", { get dataLayer() { throw new Error("unavailable"); } });
    expect(() => createMasterclass4VideoTracker().onPlay()).not.toThrow();
    vi.stubGlobal("window", undefined);
    const tracker = createMasterclass4VideoTracker();
    expect(() => {
      tracker.onPlay();
      tracker.onTimeUpdate(mediaAt([[0, 100]]));
      tracker.onEnded();
    }).not.toThrow();
    expect(typeof window).toBe("undefined");
  });
});
