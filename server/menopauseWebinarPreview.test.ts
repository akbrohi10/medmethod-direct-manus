import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { beforeMobileLogo } from "./testHelpers/menopauseWebinarMobileLogo";

// Preserve every historical runtime assertion against the immediately previous
// page, reconstructed only by the approved, exact inverse of the muted setup.
function readImmediatelyPreviousPage() {
  const baselineSha256 = "344305a314120f0ad012e649dd510ed0b02165c738afa69f067ea420f4c81bdf";
  const fixture = JSON.parse(readFileSync(
    resolve(process.cwd(), "server/fixtures/menopause-webinar-muted-setup.json"),
    "utf8",
  )) as { baselineSha256: string; deltas: Array<{ before: string; after: string }> };
  if (fixture.baselineSha256 !== baselineSha256 || !Array.isArray(fixture.deltas) || !fixture.deltas.length) {
    throw new Error("Muted setup fixture must describe the exact immediately previous page");
  }
  let source = beforeMobileLogo(readFileSync(
    resolve(process.cwd(), "client/public/menopause-webinar/index.html"),
    "utf8",
  ));
  for (const [index, delta] of [...fixture.deltas].reverse().entries()) {
    if (typeof delta.before !== "string" || typeof delta.after !== "string" ||
        !delta.before.length || !delta.after.length || delta.before === delta.after) {
      throw new Error(`Invalid muted setup inverse delta ${index}`);
    }
    if (source.split(delta.after).length !== 2) {
      throw new Error(`Muted setup inverse delta ${index} must have exactly one current after match`);
    }
    source = source.replace(delta.after, () => delta.before);
  }
  const hash = createHash("sha256").update(source).digest("hex");
  if (hash !== fixture.baselineSha256 || hash !== baselineSha256) {
    throw new Error("Muted setup inverse did not reconstruct the exact immediately previous page hash");
  }
  return source;
}

const pageSource = readImmediatelyPreviousPage();
const liveWebinarSource = readFileSync(
  resolve(process.cwd(), "client/src/pages/LiveWebinar2.tsx"),
  "utf8",
);
const startMarker = "/* Hero preview: same video and playback treatment as /live-webinar2. */";
const endMarker = "/* Registration:";
const start = pageSource.indexOf(startMarker);
const end = pageSource.indexOf(endMarker, start);
if (start < 0 || end <= start) throw new Error("Hero preview IIFE boundaries not found");
const previewScript = pageSource.slice(start + startMarker.length, end).trim();
const configDeclaration = pageSource.match(/const CONFIG = \{[\s\S]*?\n\};/)?.[0];
if (!configDeclaration) throw new Error("Actual page CONFIG not found");

const vmOptions = {
  timeout: 1_000,
  contextCodeGeneration: { strings: false, wasm: false },
};
const exactVideoSource = "/manus-storage/replacement-speaking-event-web_3c5c62ae.mp4";
const liveVideoLiteral = liveWebinarSource.match(/const WEBINAR_VIDEO_URL = ("[^"\n]+");/)?.[1];
if (!liveVideoLiteral) throw new Error("LiveWebinar2 video literal not found");
const liveVideoSource: string = JSON.parse(liveVideoLiteral);

// Evaluate only the reference's literal string array, never the React module.
const captionArray = liveWebinarSource.match(
  /const WEBINAR_VIDEO_CAPTIONS_VTT = (\[[\s\S]*?\])\.join\("\\n"\);/,
)?.[1];
if (!captionArray || !/^\[(?:\s|,|"(?:[^"\\]|\\.)*")*\]$/.test(captionArray)) {
  throw new Error("Expected a string-only LiveWebinar2 captions array");
}
const liveCaptions: string = runInNewContext(
  `(${captionArray}).join("\\n")`,
  Object.create(null),
  vmOptions,
);

type FakeEvent = { type: string; target: FakeElement };
type Listener = (event: FakeEvent) => unknown;

class FakeElement {
  hidden = false;
  textContent = "";
  src = "";
  readonly attributes = new Map<string, string>();
  readonly children = new Map<string, FakeElement>();
  private readonly listeners = new Map<string, Listener[]>();

  querySelector(selector: string) {
    return this.children.get(selector) ?? null;
  }

  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }

  getAttribute(name: string) {
    return this.attributes.get(name) ?? null;
  }

  addEventListener(type: string, listener: Listener) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  // Like DOM dispatchEvent, dispatch is synchronous and does not await async listeners.
  dispatch(type: string) {
    for (const listener of this.listeners.get(type) ?? []) listener({ type, target: this });
  }

  set innerHTML(_value: string) {
    throw new Error("Captions must use textContent, not HTML injection");
  }
}

type FakeTextTrack = { mode: string; activeCues: { text: string }[] | null };

class FakeVideo extends FakeElement {
  // Initial state mirrors the safe pre-JS muted markup, without controls or loop.
  muted = true;
  defaultMuted = true;
  volume = 1;
  paused = true;
  ended = false;
  playsInline = true;
  controls = false;
  loop = false;
  currentTime = 0;
  textTracks: FakeTextTrack[] = [{ mode: "disabled", activeCues: null }];
  readonly playResults: (Error | Promise<void>)[] = [];
  readonly operations: string[] = [];
  readonly playStates: {
    currentTime: number;
    muted: boolean;
    defaultMuted: boolean;
    volume: number;
    paused: boolean;
    playsInline: boolean;
  }[] = [];
  webkitExitFullscreen: (() => void) | undefined = vi.fn();
  pause = vi.fn(() => {
    this.operations.push("pause");
    const wasPlaying = !this.paused;
    this.paused = true;
    if (wasPlaying) this.dispatch("pause");
  });
  play = vi.fn(() => {
    this.operations.push("play");
    this.playStates.push({
      currentTime: this.currentTime,
      muted: this.muted,
      defaultMuted: this.defaultMuted,
      volume: this.volume,
      paused: this.paused,
      playsInline: this.playsInline,
    });
    const result = this.playResults.shift();
    if (result instanceof Error) return Promise.reject(result);
    if (result) return result.then(() => {
      this.paused = false;
      this.ended = false;
      this.dispatch("play");
    });
    this.paused = false;
    this.ended = false;
    // A successful HTML play updates paused before its queued play event.
    return Promise.resolve().then(() => this.dispatch("play"));
  });
}

function deferredPlay() {
  let resolve!: () => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<void>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

type IntersectionEntry = { isIntersecting: boolean; intersectionRatio: number };

function createPreview(options: {
  intersectionObserver?: boolean;
  beforeRun?: (video: FakeVideo) => void;
} = {}) {
  const shell = new FakeElement();
  const video = new FakeVideo();
  const sound = new FakeElement();
  const cover = new FakeElement();
  const title = new FakeElement();
  const caption = new FakeElement();
  const track = new FakeElement();
  const toggle = new FakeElement();
  const playIcon = new FakeElement();
  const pauseIcon = new FakeElement();
  const toggleLabel = new FakeElement();
  title.textContent = "Ready to watch?";
  caption.hidden = true;
  toggle.hidden = true;
  toggle.setAttribute("aria-label", "Play video");
  pauseIcon.hidden = true;
  toggleLabel.textContent = "Play";
  video.setAttribute("playsinline", "");
  video.setAttribute("webkit-playsinline", "");
  shell.children.set("[data-preview]", video);
  shell.children.set("[data-preview-cover]", cover);
  shell.children.set("[data-preview-sound]", sound);
  shell.children.set("[data-preview-toggle]", toggle);
  toggle.children.set("[data-preview-play]", playIcon);
  toggle.children.set("[data-preview-pause]", pauseIcon);
  toggle.children.set("[data-preview-toggle-label]", toggleLabel);
  sound.children.set("[data-preview-title]", title);
  video.children.set("[data-preview-track]", track);
  const document = new FakeElement();
  document.children.set("[data-player]", shell);
  document.children.set("[data-preview-caption]", caption);

  const observers: FakeIntersectionObserver[] = [];
  class FakeIntersectionObserver {
    readonly observe = vi.fn();
    constructor(
      readonly callback: (entries: IntersectionEntry[]) => void,
      readonly options: { threshold: number[] },
    ) {
      observers.push(this);
    }
    emit(entry: IntersectionEntry) {
      this.callback([entry]);
    }
  }

  const window = options.intersectionObserver === false
    ? {}
    : { IntersectionObserver: FakeIntersectionObserver };
  options.beforeRun?.(video);
  // This executes only the actual CONFIG and hero IIFE, not registration or providers.
  runInNewContext(
    `${configDeclaration}\n${previewScript}`,
    { document, window, ...window },
    vmOptions,
  );
  return { shell, video, sound, cover, title, caption, track, toggle, playIcon, pauseIcon, toggleLabel, observers };
}

// Drain fake play events and both audible/fallback promise continuations.
async function settlePlayback() {
  for (let turn = 0; turn < 8; turn++) await Promise.resolve();
}

const playbackModes = [
  { label: "with IntersectionObserver", intersectionObserver: true },
  { label: "without IntersectionObserver", intersectionObserver: false },
];

describe("/menopause-webinar hero preview runtime", () => {
  it("sets video.src from actual CONFIG to the exact /live-webinar2 source", () => {
    const { video } = createPreview();
    expect(video.src).toBe(exactVideoSource);
    expect(video.src).toBe(liveVideoSource);
  });

  it("initializes unmuted at full volume, enforces inline playback, and disables controls and looping", () => {
    const { video } = createPreview({
      beforeRun(video) {
        video.playsInline = false;
        video.controls = true;
        video.loop = true;
        video.volume = 0.2;
        video.attributes.clear();
      },
    });
    expect(video.playsInline).toBe(true);
    expect(video.getAttribute("playsinline")).toBe("");
    expect(video.getAttribute("webkit-playsinline")).toBe("");
    expect(video.webkitExitFullscreen).toHaveBeenCalledOnce();
    expect(video.controls).toBe(false);
    expect(video.loop).toBe(false);
    expect(video.muted).toBe(false);
    expect(video.defaultMuted).toBe(false);
    expect(video.volume).toBe(1);
    expect(video.play).not.toHaveBeenCalled();
  });

  it("reasserts inline attributes and exits fullscreen on webkitbeginfullscreen", () => {
    const { video } = createPreview();
    video.playsInline = false;
    video.attributes.clear();
    video.dispatch("webkitbeginfullscreen");
    expect(video.playsInline).toBe(true);
    expect(video.getAttribute("playsinline")).toBe("");
    expect(video.getAttribute("webkit-playsinline")).toBe("");
    expect(video.webkitExitFullscreen).toHaveBeenCalledTimes(2);
  });

  it.each([0.6, 0.85, 1])("starts audible at an intersection ratio of %s", async ratio => {
    const { shell, video, sound, title, observers } = createPreview();
    expect(observers).toHaveLength(1);
    expect(observers[0].options.threshold).toEqual([0, 0.6]);
    expect(observers[0].observe).toHaveBeenCalledOnce();
    expect(observers[0].observe).toHaveBeenCalledWith(shell);
    observers[0].emit({ isIntersecting: true, intersectionRatio: ratio });
    expect(video.play).toHaveBeenCalledOnce();
    expect(video.playStates[0]).toMatchObject({
      muted: false, defaultMuted: false, volume: 1, playsInline: true,
    });
    await settlePlayback();
    expect(video.play).toHaveBeenCalledOnce();
    expect(video.paused).toBe(false);
    expect(sound.hidden).toBe(true);
    expect(title.textContent).toBe("Your video is playing");
  });

  it.each([
    { isIntersecting: true, intersectionRatio: 0.599 },
    { isIntersecting: false, intersectionRatio: 0 },
    { isIntersecting: false, intersectionRatio: 1 },
  ])("does not start below threshold and pauses after leaving it: %j", async entry => {
    const { video, observers } = createPreview();
    observers[0].emit(entry);
    expect(video.play).not.toHaveBeenCalled();
    expect(video.paused).toBe(true);
    video.pause.mockClear();
    observers[0].emit({ isIntersecting: true, intersectionRatio: 0.6 });
    await settlePlayback();
    observers[0].emit(entry);
    expect(video.pause).toHaveBeenCalledOnce();
    expect(video.paused).toBe(true);
    expect(video.play).toHaveBeenCalledOnce();
  });

  it("starts audible without IntersectionObserver and needs no fallback when accepted", async () => {
    const { video, sound, observers } = createPreview({ intersectionObserver: false });
    expect(video.play).toHaveBeenCalledOnce();
    expect(video.playStates[0]).toMatchObject({
      muted: false, defaultMuted: false, volume: 1, playsInline: true,
    });
    await settlePlayback();
    expect(observers).toHaveLength(0);
    expect(video.play).toHaveBeenCalledOnce();
    expect(video.paused).toBe(false);
    expect(sound.hidden).toBe(true);
  });

  it.each(playbackModes)("retries muted only after audible autoplay rejects $label", async ({ intersectionObserver }) => {
    const audible = deferredPlay();
    const { video, sound, title, observers } = createPreview({
      intersectionObserver,
      beforeRun: video => video.playResults.push(audible.promise),
    });
    observers[0]?.emit({ isIntersecting: true, intersectionRatio: 0.6 });
    await settlePlayback();
    expect(video.play).toHaveBeenCalledOnce();
    expect(video.muted).toBe(false);
    expect(video.defaultMuted).toBe(false);
    expect(video.playStates[0]).toMatchObject({ muted: false, defaultMuted: false, volume: 1 });
    audible.reject(new Error("Audible autoplay blocked"));
    await settlePlayback();
    expect(video.play).toHaveBeenCalledTimes(2);
    expect(video.playStates[1]).toMatchObject({
      muted: true, defaultMuted: true, volume: 1, playsInline: true,
    });
    expect(video.paused).toBe(false);
    expect(sound.hidden).toBe(false);
    expect(title.textContent).toBe("Your video is playing");
  });

  it.each(playbackModes)("leaves a usable sound retry when both automatic attempts reject $label", async ({ intersectionObserver }) => {
    const { video, sound, title, observers } = createPreview({
      intersectionObserver,
      beforeRun: video => video.playResults.push(
        new Error("Audible autoplay blocked"),
        new Error("Muted autoplay blocked"),
      ),
    });
    observers[0]?.emit({ isIntersecting: true, intersectionRatio: 0.6 });
    await settlePlayback();
    expect(video.play).toHaveBeenCalledTimes(2);
    expect(video.playStates[0]).toMatchObject({ muted: false, defaultMuted: false, volume: 1 });
    expect(video.playStates[1]).toMatchObject({ muted: true, defaultMuted: true, volume: 1 });
    expect(video.paused).toBe(true);
    expect(sound.hidden).toBe(false);
    expect(title.textContent).toBe("Ready to watch?");
    video.currentTime = 19;
    video.volume = 0.2;
    sound.dispatch("click");
    expect(video.playStates[2]).toMatchObject({ currentTime: 0, muted: false, defaultMuted: false, volume: 1 });
    await settlePlayback();
    expect(video.play).toHaveBeenCalledTimes(3);
    expect(video.paused).toBe(false);
    expect(sound.hidden).toBe(true);
  });

  it("pauses, resets to zero, unmutes, and restores full volume before direct click-triggered play", async () => {
    const { video, sound, title } = createPreview();
    video.currentTime = 43;
    video.paused = false;
    video.muted = true;
    video.defaultMuted = true;
    video.volume = 0.2;
    video.playsInline = false;
    video.attributes.clear();
    sound.dispatch("click");
    expect(video.operations).toEqual(["pause", "play"]);
    expect(video.playStates[0]).toEqual({
      currentTime: 0, muted: false, defaultMuted: false, volume: 1, paused: true, playsInline: true,
    });
    expect(video.getAttribute("playsinline")).toBe("");
    expect(video.getAttribute("webkit-playsinline")).toBe("");
    await settlePlayback();
    expect(sound.hidden).toBe(true);
    expect(title.textContent).toBe("Your video is playing");
  });

  it("preserves a visible retry without muted fallback when explicit sound-enabled play rejects", async () => {
    const { video, sound, title } = createPreview();
    sound.dispatch("click");
    await settlePlayback();
    expect(sound.hidden).toBe(true);
    video.currentTime = 18;
    video.volume = 0.2;
    video.playResults.push(new Error("Sound playback blocked"));
    sound.dispatch("click");
    expect(video.play).toHaveBeenCalledTimes(2);
    await settlePlayback();
    expect(video.play).toHaveBeenCalledTimes(2);
    expect(video.playStates[1]).toMatchObject({ currentTime: 0, muted: false, defaultMuted: false, volume: 1 });
    expect(video.muted).toBe(false);
    expect(video.defaultMuted).toBe(false);
    expect(video.paused).toBe(true);
    expect(sound.hidden).toBe(false);
    expect(title.textContent).toBe("Ready to watch?");
    sound.dispatch("click");
    await settlePlayback();
    expect(video.play).toHaveBeenCalledTimes(3);
    expect(video.paused).toBe(false);
    expect(sound.hidden).toBe(true);
  });

  it("attempts audible playback on re-entry after a sound gesture without seeking to zero", async () => {
    const { video, sound, observers } = createPreview();
    sound.dispatch("click");
    await settlePlayback();
    video.currentTime = 43;
    observers[0].emit({ isIntersecting: false, intersectionRatio: 0 });
    video.volume = 0.2;
    observers[0].emit({ isIntersecting: true, intersectionRatio: 0.6 });
    await settlePlayback();
    expect(video.play).toHaveBeenCalledTimes(2);
    expect(video.playStates[1]).toMatchObject({ currentTime: 43, muted: false, defaultMuted: false, volume: 1 });
    expect(video.currentTime).toBe(43);
    expect(sound.hidden).toBe(true);
  });

  it("tries audible again after earlier muted fallback and can fall back on re-entry without seeking", async () => {
    const { video, sound, observers } = createPreview();
    video.playResults.push(new Error("Initial audible autoplay blocked"));
    observers[0].emit({ isIntersecting: true, intersectionRatio: 0.6 });
    await settlePlayback();
    expect(video.muted).toBe(true);
    video.currentTime = 29;
    observers[0].emit({ isIntersecting: false, intersectionRatio: 0 });
    video.playResults.push(new Error("Re-entry audible autoplay blocked"));
    observers[0].emit({ isIntersecting: true, intersectionRatio: 0.6 });
    await settlePlayback();
    expect(video.play).toHaveBeenCalledTimes(4);
    expect(video.playStates[2]).toMatchObject({ currentTime: 29, muted: false, defaultMuted: false, volume: 1 });
    expect(video.playStates[3]).toMatchObject({ currentTime: 29, muted: true, defaultMuted: true, volume: 1 });
    expect(video.currentTime).toBe(29);
    expect(video.paused).toBe(false);
    expect(sound.hidden).toBe(false);
  });

  it.each([
    { isIntersecting: false, intersectionRatio: 0 },
    { isIntersecting: true, intersectionRatio: 0.599 },
  ])("does not mute or restart offscreen when a pending audible attempt rejects: %j", async entry => {
    const audible = deferredPlay();
    const { video, observers } = createPreview({
      beforeRun: video => video.playResults.push(audible.promise),
    });
    observers[0].emit({ isIntersecting: true, intersectionRatio: 0.6 });
    expect(video.play).toHaveBeenCalledOnce();
    observers[0].emit(entry);
    expect(video.pause).toHaveBeenCalledOnce();
    audible.reject(new Error("Stale offscreen autoplay rejection"));
    await settlePlayback();
    expect(video.play).toHaveBeenCalledOnce();
    expect(video.paused).toBe(true);
    expect(video.muted).toBe(false);
    expect(video.defaultMuted).toBe(false);
  });

  it.each(["audible attempt", "muted fallback"])("ignores a stale %s rejection after a newer visible attempt", async stage => {
    const pending = deferredPlay();
    const { video, sound, title, observers } = createPreview({
      beforeRun(video) {
        if (stage === "muted fallback") video.playResults.push(new Error("Audible autoplay blocked"));
        video.playResults.push(pending.promise);
      },
    });
    observers[0].emit({ isIntersecting: true, intersectionRatio: 0.6 });
    await settlePlayback();
    const initialCalls = stage === "muted fallback" ? 2 : 1;
    expect(video.play).toHaveBeenCalledTimes(initialCalls);
    // A fresh visible callback must supersede the pending automatic attempt.
    video.currentTime = 31;
    observers[0].emit({ isIntersecting: true, intersectionRatio: 0.85 });
    await settlePlayback();
    expect(video.playStates[initialCalls]).toMatchObject({ currentTime: 31, muted: false, defaultMuted: false, volume: 1 });
    expect(sound.hidden).toBe(true);
    pending.reject(new Error("Superseded automatic rejection"));
    await settlePlayback();
    expect(video.play).toHaveBeenCalledTimes(initialCalls + 1);
    expect(video.muted).toBe(false);
    expect(video.defaultMuted).toBe(false);
    expect(video.paused).toBe(false);
    expect(sound.hidden).toBe(true);
    expect(title.textContent).toBe("Your video is playing");
  });

  it.each(playbackModes)("a sound click cancels pending audible fallback $label", async ({ intersectionObserver }) => {
    const audible = deferredPlay();
    const { video, sound, title, observers } = createPreview({
      intersectionObserver,
      beforeRun: video => video.playResults.push(audible.promise),
    });
    observers[0]?.emit({ isIntersecting: true, intersectionRatio: 0.6 });
    expect(video.play).toHaveBeenCalledOnce();
    video.currentTime = 16;
    sound.dispatch("click");
    expect(video.play).toHaveBeenCalledTimes(2);
    expect(video.playStates[1]).toMatchObject({ currentTime: 0, muted: false, defaultMuted: false, volume: 1 });
    await settlePlayback();
    audible.reject(new Error("Old audible autoplay rejected after gesture"));
    await settlePlayback();
    expect(video.play).toHaveBeenCalledTimes(2);
    expect(video.muted).toBe(false);
    expect(video.defaultMuted).toBe(false);
    expect(video.volume).toBe(1);
    expect(video.paused).toBe(false);
    expect(sound.hidden).toBe(true);
    expect(title.textContent).toBe("Your video is playing");
  });

  it("does not replace a successful sound gesture with retry UI when an older muted fallback rejects", async () => {
    const fallback = deferredPlay();
    const { video, sound, title, observers } = createPreview({
      beforeRun: video => video.playResults.push(new Error("Audible autoplay blocked"), fallback.promise),
    });
    observers[0].emit({ isIntersecting: true, intersectionRatio: 0.6 });
    await settlePlayback();
    expect(video.play).toHaveBeenCalledTimes(2);
    expect(video.playStates[1]).toMatchObject({ muted: true, defaultMuted: true });
    sound.dispatch("click");
    await settlePlayback();
    expect(sound.hidden).toBe(true);
    fallback.reject(new Error("Old muted fallback rejected after gesture"));
    await settlePlayback();
    expect(video.play).toHaveBeenCalledTimes(3);
    expect(video.muted).toBe(false);
    expect(video.defaultMuted).toBe(false);
    expect(video.paused).toBe(false);
    expect(sound.hidden).toBe(true);
    expect(title.textContent).toBe("Your video is playing");
  });

  it("generates a VTT data URL exactly equivalent to LiveWebinar2's literal captions", () => {
    const { track } = createPreview();
    const prefix = "data:text/vtt;charset=utf-8,";
    expect(track.src).toBe(prefix + encodeURIComponent(liveCaptions));
    expect(decodeURIComponent(track.src.slice(prefix.length))).toBe(liveCaptions);
  });

  it("sets the native text track to hidden both immediately and on track load", () => {
    const { video, track, caption } = createPreview();
    expect(video.textTracks[0].mode).toBe("hidden");
    expect(caption.hidden).toBe(true);
    video.textTracks = [{ mode: "disabled", activeCues: [{ text: "Loaded cue" }] }];
    track.dispatch("load");
    expect(video.textTracks[0].mode).toBe("hidden");
    expect(caption.textContent).toBe("Loaded cue");
    expect(caption.hidden).toBe(false);
  });

  it.each(["timeupdate", "seeked"])("renders active cues via textContent on %s and hides empty cues", event => {
    const { video, caption } = createPreview();
    video.textTracks[0].activeCues = [
      { text: "<b>Literal cue, not HTML</b>" },
      { text: "Second caption line" },
    ];
    video.dispatch(event);
    expect(caption.textContent).toBe("<b>Literal cue, not HTML</b> Second caption line");
    expect(caption.hidden).toBe(false);
    video.textTracks[0].activeCues = [];
    video.dispatch(event);
    expect(caption.textContent).toBe("");
    expect(caption.hidden).toBe(true);
    video.textTracks[0].activeCues = null;
    video.dispatch(event);
    expect(caption.hidden).toBe(true);
  });

  it("safely hides captions until a text track becomes available", () => {
    const { video, track, caption } = createPreview({ beforeRun: video => { video.textTracks = []; } });
    expect(caption.textContent).toBe("");
    expect(caption.hidden).toBe(true);
    video.dispatch("timeupdate");
    video.dispatch("seeked");
    video.textTracks = [{ mode: "disabled", activeCues: [{ text: "First loaded caption" }] }];
    track.dispatch("load");
    expect(video.textTracks[0].mode).toBe("hidden");
    expect(caption.textContent).toBe("First loaded caption");
    expect(caption.hidden).toBe(false);
  });
});

const coverMediaEvents = ["loadeddata", "seeking", "seeked", "timeupdate", "emptied"];

describe("/menopause-webinar passive opening cover", () => {
  it.each([
    { currentTime: 0, hidden: false },
    { currentTime: 6.499, hidden: false },
    { currentTime: 6.5, hidden: true },
    { currentTime: 29, hidden: true },
  ])("initializes cover visibility at $currentTime seconds without seeking", ({ currentTime, hidden }) => {
    const { shell, video, cover } = createPreview({
      beforeRun: video => { video.currentTime = currentTime; },
    });
    expect(shell.querySelector("[data-preview-cover]")).toBe(cover);
    expect(cover.hidden).toBe(hidden);
    expect(video.currentTime).toBe(currentTime);
    expect(video.play).not.toHaveBeenCalled();
    expect(video.pause).not.toHaveBeenCalled();
  });

  it.each(coverMediaEvents)("keeps the cover before 6.5 seconds and reveals the video at 6.5 on %s", event => {
    const { video, cover } = createPreview();
    // Start hidden so the event must actively restore the opening cover.
    cover.hidden = true;
    video.currentTime = 6.499;
    video.dispatch(event);
    expect(cover.hidden).toBe(false);
    video.currentTime = 6.5;
    video.dispatch(event);
    expect(cover.hidden).toBe(true);
  });

  it("restores the cover when rewound and when an emptied video returns to zero", () => {
    const { video, cover } = createPreview();
    video.currentTime = 19;
    video.dispatch("timeupdate");
    expect(cover.hidden).toBe(true);
    video.currentTime = 2;
    video.dispatch("seeking");
    expect(cover.hidden).toBe(false);
    video.dispatch("seeked");
    expect(cover.hidden).toBe(false);
    video.currentTime = 19;
    video.dispatch("timeupdate");
    expect(cover.hidden).toBe(true);
    // A real emptied event follows the media element resetting its position.
    video.currentTime = 0;
    video.dispatch("emptied");
    expect(cover.hidden).toBe(false);
    expect(video.currentTime).toBe(0);
  });

  it("shows the cover synchronously before explicit restart play or its async continuation", async () => {
    const pending = deferredPlay();
    const { video, sound, cover } = createPreview();
    video.currentTime = 43;
    video.dispatch("timeupdate");
    expect(cover.hidden).toBe(true);
    let stateAtPlay: { currentTime: number; coverHidden: boolean } | undefined;
    video.play.mockImplementationOnce(() => {
      // Capture inside play to catch cover updates delayed until after play().
      stateAtPlay = { currentTime: video.currentTime, coverHidden: cover.hidden };
      return pending.promise;
    });
    sound.dispatch("click");
    expect(stateAtPlay).toEqual({ currentTime: 0, coverHidden: false });
    expect(video.pause).toHaveBeenCalledOnce();
    expect(video.play).toHaveBeenCalledOnce();
    expect(video.currentTime).toBe(0);
    expect(cover.hidden).toBe(false);
    pending.reject(new Error("Explicit restart blocked"));
    await settlePlayback();
    expect(cover.hidden).toBe(false);
    expect(sound.hidden).toBe(false);
    expect(video.play).toHaveBeenCalledOnce();
  });

  it.each(coverMediaEvents)("updates cover visibility on %s without changing playback, sound, or position", event => {
    const { video, cover } = createPreview();
    for (const muted of [false, true]) {
      for (const currentTime of [0, 6.499, 6.5, 31]) {
        video.currentTime = currentTime;
        video.muted = muted;
        video.defaultMuted = muted;
        video.volume = 0.27;
        video.paused = !muted;
        const expectedState = { currentTime, muted, defaultMuted: muted, volume: 0.27, paused: !muted };
        video.dispatch(event);
        expect(cover.hidden).toBe(currentTime >= 6.5);
        expect(video).toMatchObject(expectedState);
        expect(video.play).not.toHaveBeenCalled();
        expect(video.pause).not.toHaveBeenCalled();
        expect(video.operations).toEqual([]);
      }
    }
  });

  it("reveals a later seek immediately, keeps it revealed after seek completion, and covers a seek back", () => {
    const { video, cover } = createPreview();
    expect(cover.hidden).toBe(false);
    video.currentTime = 43;
    video.dispatch("seeking");
    expect(cover.hidden).toBe(true);
    video.dispatch("seeked");
    video.dispatch("loadeddata");
    expect(cover.hidden).toBe(true);
    expect(video.currentTime).toBe(43);
    video.currentTime = 1;
    video.dispatch("seeking");
    expect(cover.hidden).toBe(false);
    video.dispatch("seeked");
    expect(cover.hidden).toBe(false);
    expect(video.currentTime).toBe(1);
    expect(video.play).not.toHaveBeenCalled();
    expect(video.pause).not.toHaveBeenCalled();
  });

  it("uses an image cover with the same new asset as the video poster", () => {
    const videoMarkup = pageSource.match(/<video\b[^>]*\bdata-preview\b[^>]*>/)?.[0];
    const coverMarkup = pageSource.match(/<img\b[^>]*\bdata-preview-cover\b[^>]*>/)?.[0];
    expect(videoMarkup).toBeDefined();
    expect(coverMarkup).toBeDefined();
    const poster = videoMarkup?.match(/\bposter="([^"]+)"/)?.[1];
    const coverSource = coverMarkup?.match(/\bsrc="([^"]+)"/)?.[1];
    expect(poster).toBeTruthy();
    expect(poster).not.toBe("/manus-storage/replacement-speaking-event-poster_5353b331.jpg");
    expect(coverSource).toBe(poster);
  });

  it("keeps the cover contained and non-interactive within the 16:9 player", () => {
    const playerCss = pageSource.match(/\.player\s*\{([^}]+)\}/)?.[1];
    const coverCss = pageSource.match(/\.player\s+\.preview-cover\s*\{([^}]+)\}/)?.[1];
    expect(playerCss).toMatch(/aspect-ratio\s*:\s*16\s*\/\s*9\s*[;}]/);
    expect(coverCss).toMatch(/object-fit\s*:\s*contain\s*[;}]/);
    expect(coverCss).toMatch(/pointer-events\s*:\s*none\s*(?:;|$)/);
  });
});

function expectPlaybackControl(
  preview: ReturnType<typeof createPreview>,
  state: "playing" | "paused",
) {
  const paused = state === "paused";
  expect(preview.toggle.hidden).toBe(false);
  expect(preview.toggle.getAttribute("aria-label")).toBe(paused ? "Play video" : "Pause video");
  expect(preview.toggleLabel.textContent).toBe(paused ? "Play" : "Pause");
  expect(preview.playIcon.hidden).toBe(!paused);
  expect(preview.pauseIcon.hidden).toBe(paused);
}

const soundStates = [
  { label: "audible", muted: false },
  { label: "muted", muted: true },
];

function setPlaybackPositionAndSound(video: FakeVideo, muted: boolean) {
  video.currentTime = 31;
  video.muted = muted;
  video.defaultMuted = muted;
  video.volume = 0.27;
  video.dispatch("volumechange");
  return { currentTime: 31, muted, defaultMuted: muted, volume: 0.27 };
}

describe("/menopause-webinar centered Play/Pause control", () => {
  it("reveals a usable Play button immediately without starting or seeking the preview", () => {
    const preview = createPreview();
    expect(preview.shell.querySelector("[data-preview-toggle]")).toBe(preview.toggle);
    expect(preview.toggle.querySelector("[data-preview-play]")).toBe(preview.playIcon);
    expect(preview.toggle.querySelector("[data-preview-pause]")).toBe(preview.pauseIcon);
    expect(preview.toggle.querySelector("[data-preview-toggle-label]")).toBe(preview.toggleLabel);
    expectPlaybackControl(preview, "paused");
    expect(preview.video.currentTime).toBe(0);
    expect(preview.video.play).not.toHaveBeenCalled();
    expect(preview.video.pause).not.toHaveBeenCalled();
  });

  it("keeps labels, icons, and aria synchronized with native play, pause, and ended events", async () => {
    const preview = createPreview();
    preview.observers[0].emit({ isIntersecting: true, intersectionRatio: 0.6 });
    await settlePlayback();
    expectPlaybackControl(preview, "playing");
    preview.video.pause();
    expectPlaybackControl(preview, "paused");
    await preview.video.play();
    expectPlaybackControl(preview, "playing");
    // ended alone must present Play, even before another pause event arrives.
    preview.video.ended = true;
    preview.video.dispatch("ended");
    expectPlaybackControl(preview, "paused");
  });

  it.each(soundStates)("pauses $label playback without seeking, muting, or changing volume", async ({ muted }) => {
    const preview = createPreview();
    const { video, toggle, observers, sound } = preview;
    observers[0].emit({ isIntersecting: true, intersectionRatio: 0.6 });
    await settlePlayback();
    const state = setPlaybackPositionAndSound(video, muted);
    video.operations.length = 0;
    toggle.dispatch("click");
    expect(video.operations).toEqual(["pause"]);
    expect(video.pause).toHaveBeenCalledOnce();
    expect(video.play).toHaveBeenCalledOnce();
    expect(video).toMatchObject({ ...state, paused: true });
    expect(sound.hidden).toBe(true);
    expectPlaybackControl(preview, "paused");
    await settlePlayback();
    expect(video).toMatchObject({ ...state, paused: true });
  });

  it.each(soundStates)("preserves a manual $label pause through repeated visible, offscreen, and re-entry callbacks", async ({ muted }) => {
    const preview = createPreview();
    const { video, toggle, observers, sound } = preview;
    observers[0].emit({ isIntersecting: true, intersectionRatio: 0.6 });
    await settlePlayback();
    const state = setPlaybackPositionAndSound(video, muted);
    toggle.dispatch("click");
    for (const entry of [
      { isIntersecting: true, intersectionRatio: 0.85 },
      { isIntersecting: false, intersectionRatio: 0 },
      { isIntersecting: true, intersectionRatio: 0.599 },
      { isIntersecting: true, intersectionRatio: 0.6 },
      { isIntersecting: true, intersectionRatio: 1 },
    ]) {
      observers[0].emit(entry);
      await settlePlayback();
      expect(video.play).toHaveBeenCalledOnce();
      expect(video).toMatchObject({ ...state, paused: true });
      expect(sound.hidden).toBe(true);
      expectPlaybackControl(preview, "paused");
    }
  });

  it.each(soundStates)("resumes $label playback from the same time with unchanged audio settings", async ({ muted }) => {
    const preview = createPreview();
    const { video, toggle, observers, cover, sound } = preview;
    observers[0].emit({ isIntersecting: true, intersectionRatio: 0.6 });
    await settlePlayback();
    const state = setPlaybackPositionAndSound(video, muted);
    video.dispatch("timeupdate");
    toggle.dispatch("click");
    await settlePlayback();
    toggle.dispatch("click");
    expect(video.play).toHaveBeenCalledTimes(2);
    expect(video.playStates[1]).toMatchObject({ ...state, paused: true, playsInline: true });
    await settlePlayback();
    expect(video).toMatchObject({ ...state, paused: false });
    expect(cover.hidden).toBe(true);
    expect(sound.hidden).toBe(!muted);
    expectPlaybackControl(preview, "playing");
  });

  it.each(soundStates)("leaves a usable $label Play retry after failed resume, with no automatic fallback or re-entry resume", async ({ muted }) => {
    const preview = createPreview();
    const { video, toggle, observers, sound } = preview;
    observers[0].emit({ isIntersecting: true, intersectionRatio: 0.6 });
    await settlePlayback();
    const state = setPlaybackPositionAndSound(video, muted);
    toggle.dispatch("click");
    video.playResults.push(new Error("Explicit resume blocked"));
    toggle.dispatch("click");
    await settlePlayback();
    expect(video.play).toHaveBeenCalledTimes(2);
    expect(video).toMatchObject({ ...state, paused: true });
    expect(sound.hidden).toBe(true);
    expectPlaybackControl(preview, "paused");
    observers[0].emit({ isIntersecting: true, intersectionRatio: 0.85 });
    observers[0].emit({ isIntersecting: false, intersectionRatio: 0 });
    observers[0].emit({ isIntersecting: true, intersectionRatio: 0.6 });
    await settlePlayback();
    expect(video.play).toHaveBeenCalledTimes(2);
    expect(video).toMatchObject({ ...state, paused: true });
    toggle.dispatch("click");
    expect(video.playStates[2]).toMatchObject(state);
    await settlePlayback();
    expect(video.play).toHaveBeenCalledTimes(3);
    expect(video).toMatchObject({ ...state, paused: false });
    expectPlaybackControl(preview, "playing");
  });

  it("lets an explicit sound restart clear manual pause, rewind, restore audio, and re-enable normal re-entry", async () => {
    const preview = createPreview();
    const { video, toggle, observers, cover, sound } = preview;
    observers[0].emit({ isIntersecting: true, intersectionRatio: 0.6 });
    await settlePlayback();
    setPlaybackPositionAndSound(video, true);
    video.dispatch("timeupdate");
    expect(cover.hidden).toBe(true);
    toggle.dispatch("click");
    expect(video.paused).toBe(true);
    expectPlaybackControl(preview, "paused");
    // Exercise the sound action directly: it must explicitly supersede manual pause.
    sound.dispatch("click");
    expect(video.playStates[1]).toMatchObject({
      currentTime: 0, muted: false, defaultMuted: false, volume: 1, paused: true,
    });
    expect(cover.hidden).toBe(false);
    await settlePlayback();
    expect(video.paused).toBe(false);
    expect(sound.hidden).toBe(true);
    expectPlaybackControl(preview, "playing");
    video.currentTime = 17;
    observers[0].emit({ isIntersecting: false, intersectionRatio: 0 });
    expectPlaybackControl(preview, "paused");
    observers[0].emit({ isIntersecting: true, intersectionRatio: 0.6 });
    await settlePlayback();
    expect(video.play).toHaveBeenCalledTimes(3);
    expect(video.playStates[2]).toMatchObject({ currentTime: 17, muted: false, defaultMuted: false, volume: 1 });
    expectPlaybackControl(preview, "playing");
  });

  it.each(["audible attempt", "muted fallback"])("does not unpause or change audio after a pending %s rejects following manual pause", async stage => {
    const pending = deferredPlay();
    const preview = createPreview({
      beforeRun(video) {
        if (stage === "muted fallback") video.playResults.push(new Error("Audible autoplay blocked"));
        video.playResults.push(pending.promise);
      },
    });
    const { video, toggle, observers, sound } = preview;
    observers[0].emit({ isIntersecting: true, intersectionRatio: 0.6 });
    await settlePlayback();
    const initialCalls = stage === "muted fallback" ? 2 : 1;
    expect(video.play).toHaveBeenCalledTimes(initialCalls);
    // Native play() may set paused=false while its returned promise is still pending.
    video.paused = false;
    video.dispatch("play");
    expectPlaybackControl(preview, "playing");
    const state = setPlaybackPositionAndSound(video, video.muted);
    toggle.dispatch("click");
    expect(video.paused).toBe(true);
    expectPlaybackControl(preview, "paused");
    pending.reject(new Error("Old autoplay rejected after manual pause"));
    await settlePlayback();
    expect(video.play).toHaveBeenCalledTimes(initialCalls);
    expect(video).toMatchObject({ ...state, paused: true });
    expect(sound.hidden).toBe(true);
    expectPlaybackControl(preview, "paused");
    observers[0].emit({ isIntersecting: false, intersectionRatio: 0 });
    observers[0].emit({ isIntersecting: true, intersectionRatio: 0.6 });
    await settlePlayback();
    expect(video.play).toHaveBeenCalledTimes(initialCalls);
    expect(video).toMatchObject({ ...state, paused: true });
  });

  it("re-pauses a stale native play event from a pending attempt without undoing manual pause", async () => {
    const pending = deferredPlay();
    const preview = createPreview({ beforeRun: video => video.playResults.push(pending.promise) });
    const { video, toggle, observers, sound } = preview;
    observers[0].emit({ isIntersecting: true, intersectionRatio: 0.6 });
    video.paused = false;
    video.dispatch("play");
    const state = setPlaybackPositionAndSound(video, true);
    toggle.dispatch("click");
    expect(video.pause).toHaveBeenCalledOnce();
    pending.resolve();
    await settlePlayback();
    expect(video.pause).toHaveBeenCalledTimes(2);
    expect(video.play).toHaveBeenCalledOnce();
    expect(video).toMatchObject({ ...state, paused: true });
    expect(sound.hidden).toBe(true);
    expectPlaybackControl(preview, "paused");
    observers[0].emit({ isIntersecting: false, intersectionRatio: 0 });
    observers[0].emit({ isIntersecting: true, intersectionRatio: 0.6 });
    await settlePlayback();
    expect(video.play).toHaveBeenCalledOnce();
    expect(video).toMatchObject({ ...state, paused: true });
  });

  it.each(soundStates)("replays an ended $label preview from zero and restores the opening cover before play", async ({ muted }) => {
    const preview = createPreview();
    const { video, toggle, observers, cover } = preview;
    observers[0].emit({ isIntersecting: true, intersectionRatio: 0.6 });
    await settlePlayback();
    setPlaybackPositionAndSound(video, muted);
    video.currentTime = 80;
    video.dispatch("timeupdate");
    expect(cover.hidden).toBe(true);
    video.paused = true;
    video.ended = true;
    video.dispatch("ended");
    expectPlaybackControl(preview, "paused");
    const playImplementation = video.play.getMockImplementation()!;
    let coverHiddenAtPlay: boolean | undefined;
    video.play.mockImplementationOnce(() => {
      coverHiddenAtPlay = cover.hidden;
      return playImplementation();
    });
    toggle.dispatch("click");
    expect(coverHiddenAtPlay).toBe(false);
    expect(video.playStates[1]).toMatchObject({ currentTime: 0, muted, defaultMuted: muted, volume: 0.27 });
    expect(cover.hidden).toBe(false);
    await settlePlayback();
    expect(video).toMatchObject({ currentTime: 0, muted, defaultMuted: muted, volume: 0.27, paused: false, ended: false });
    expect(video.play).toHaveBeenCalledTimes(2);
    expectPlaybackControl(preview, "playing");
  });

  it("supports centered pause and same-position resume without IntersectionObserver", async () => {
    const preview = createPreview({ intersectionObserver: false });
    const { video, toggle, observers, sound } = preview;
    expect(observers).toHaveLength(0);
    await settlePlayback();
    expectPlaybackControl(preview, "playing");
    const state = setPlaybackPositionAndSound(video, true);
    toggle.dispatch("click");
    await settlePlayback();
    expect(video).toMatchObject({ ...state, paused: true });
    expect(video.play).toHaveBeenCalledOnce();
    expect(sound.hidden).toBe(true);
    expectPlaybackControl(preview, "paused");
    toggle.dispatch("click");
    expect(video.playStates[1]).toMatchObject(state);
    await settlePlayback();
    expect(video).toMatchObject({ ...state, paused: false });
    expect(video.play).toHaveBeenCalledTimes(2);
    expect(sound.hidden).toBe(false);
    expectPlaybackControl(preview, "playing");
  });
});
