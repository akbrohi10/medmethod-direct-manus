import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

// Deliberately read the current production page, without historical inversion and
// without importing an execution test suite or running registration/provider code.
const pageSource = readFileSync(
  resolve(process.cwd(), "client/public/menopause-webinar/index.html"),
  "utf8",
);
const referenceSource = readFileSync(
  resolve(process.cwd(), "client/src/pages/LiveWebinar2.tsx"),
  "utf8",
);
const startMarker = "/* Hero preview: same video and playback treatment as /live-webinar2. */";
const endMarker = "/* Registration:";
const start = pageSource.indexOf(startMarker);
const end = pageSource.indexOf(endMarker, start);
if (start < 0 || end <= start) throw new Error("Actual hero preview IIFE boundaries not found");
const previewScript = pageSource.slice(start + startMarker.length, end).trim();
const configDeclaration = pageSource.match(/const CONFIG = \{[\s\S]*?\n\};/)?.[0];
if (!configDeclaration) throw new Error("Actual page CONFIG not found");
const vmOptions = {
  timeout: 1_000,
  contextCodeGeneration: { strings: false, wasm: false },
};
const captionArray = referenceSource.match(
  /const WEBINAR_VIDEO_CAPTIONS_VTT = (\[[\s\S]*?\])\.join\("\\n"\);/,
)?.[1];
if (!captionArray || !/^\[(?:\s|,|"(?:[^"\\]|\\.)*")*\]$/.test(captionArray)) {
  throw new Error("Expected the reference's string-only captions array");
}
const originalCaptions: string = runInNewContext(
  `(${captionArray}).join("\\n")`, Object.create(null), vmOptions,
);
const videoMarkup = pageSource.match(/<video\b[^>]*\bdata-preview\b[^>]*>/)?.[0];
if (!videoMarkup) throw new Error("Actual preview video markup not found");

type Listener = (event: { type: string; target: FakeElement }) => unknown;
class FakeElement {
  hidden = false;
  textContent = "";
  src = "";
  readonly attributes = new Map<string, string>();
  readonly children = new Map<string, FakeElement>();
  private readonly listeners = new Map<string, Listener[]>();
  querySelector(selector: string) { return this.children.get(selector) ?? null; }
  setAttribute(name: string, value: string) { this.attributes.set(name, value); }
  getAttribute(name: string) { return this.attributes.get(name) ?? null; }
  addEventListener(type: string, listener: Listener) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  // Real dispatch does not await async event listeners.
  dispatch(type: string) {
    for (const listener of this.listeners.get(type) ?? []) listener({ type, target: this });
  }
  set innerHTML(_value: string) { throw new Error("Captions must use literal textContent"); }
}

type AudioPosition = { currentTime: number; muted: boolean; defaultMuted: boolean; volume: number };
class FakeVideo extends FakeElement {
  muted = /\smuted(?:\s|>)/.test(videoMarkup!);
  defaultMuted = this.muted;
  volume = 1;
  paused = true;
  ended = false;
  playsInline = true;
  controls = false;
  loop = false;
  currentTime = 0;
  textTracks: { mode: string; activeCues: { text: string }[] | null }[] = [
    { mode: "disabled", activeCues: null },
  ];
  readonly operations: string[] = [];
  readonly playResults: (Error | Promise<void>)[] = [];
  readonly playStates: (AudioPosition & { paused: boolean; playsInline: boolean })[] = [];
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
      currentTime: this.currentTime, muted: this.muted, defaultMuted: this.defaultMuted,
      volume: this.volume, paused: this.paused, playsInline: this.playsInline,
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
    // Keep `playing` separate: play/loadeddata/seeked are not proof that a
    // first video frame is playing, and must not prematurely dismiss the cover.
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
type Entry = { isIntersecting: boolean; intersectionRatio: number };
const visible: Entry = { isIntersecting: true, intersectionRatio: 0.6 };
const offscreen: Entry = { isIntersecting: false, intersectionRatio: 0 };
function createPreview(options: {
  intersectionObserver?: boolean;
  beforeRun?: (video: FakeVideo) => void;
} = {}) {
  const shell = new FakeElement();
  const video = new FakeVideo();
  const sound = new FakeElement();
  const title = new FakeElement();
  const cover = new FakeElement();
  const caption = new FakeElement();
  const track = new FakeElement();
  const toggle = new FakeElement();
  const playIcon = new FakeElement();
  const pauseIcon = new FakeElement();
  const toggleLabel = new FakeElement();
  title.textContent = pageSource.match(/<strong\b[^>]*\bdata-preview-title[^>]*>([^<]*)<\/strong>/)?.[1] ?? "";
  caption.hidden = true;
  toggle.hidden = true;
  toggle.setAttribute("aria-label", "Play video");
  pauseIcon.hidden = true;
  toggleLabel.textContent = "Play";
  video.setAttribute("playsinline", "");
  video.setAttribute("webkit-playsinline", "");
  shell.children.set("[data-preview]", video);
  shell.children.set("[data-preview-sound]", sound);
  shell.children.set("[data-preview-cover]", cover);
  shell.children.set("[data-preview-toggle]", toggle);
  sound.children.set("[data-preview-title]", title);
  toggle.children.set("[data-preview-play]", playIcon);
  toggle.children.set("[data-preview-pause]", pauseIcon);
  toggle.children.set("[data-preview-toggle-label]", toggleLabel);
  video.children.set("[data-preview-track]", track);
  const document = new FakeElement();
  document.children.set("[data-player]", shell);
  document.children.set("[data-preview-caption]", caption);
  const observers: FakeIntersectionObserver[] = [];
  class FakeIntersectionObserver {
    readonly observe = vi.fn();
    constructor(readonly callback: (entries: Entry[]) => void, readonly options: { threshold: number[] }) {
      observers.push(this);
    }
    emit(entry: Entry) { this.callback([entry]); }
  }
  const window = options.intersectionObserver === false ? {} : { IntersectionObserver: FakeIntersectionObserver };
  options.beforeRun?.(video);
  runInNewContext(`${configDeclaration}\n${previewScript}`, { document, window, ...window }, vmOptions);
  return { shell, video, sound, title, cover, caption, track, toggle, playIcon, pauseIcon, toggleLabel, observers };
}
async function settlePlayback() {
  for (let turn = 0; turn < 8; turn++) await Promise.resolve();
}
function expectControl(preview: ReturnType<typeof createPreview>, paused: boolean) {
  expect(preview.toggle.hidden).toBe(false);
  expect(preview.toggle.getAttribute("aria-label")).toBe(paused ? "Play video" : "Pause video");
  expect(preview.toggleLabel.textContent).toBe(paused ? "Play" : "Pause");
  expect(preview.playIcon.hidden).toBe(!paused);
  expect(preview.pauseIcon.hidden).toBe(paused);
}
async function enableSound(preview: ReturnType<typeof createPreview>) {
  preview.sound.dispatch("click");
  await settlePlayback();
  preview.video.dispatch("playing");
  expect(preview.sound.hidden).toBe(true);
  expectControl(preview, false);
}
const modes = [
  { label: "with IntersectionObserver", intersectionObserver: true },
  { label: "without IntersectionObserver", intersectionObserver: false },
];

describe("/menopause-webinar actual muted setup", () => {
  it("keeps safe muted autoplay inline markup, no native controls/loop, and the actual-frame poster/cover", () => {
    expect(pageSource.match(/<video\b[^>]*\bdata-preview\b[^>]*>/g)).toHaveLength(1);
    expect(videoMarkup).toMatch(/\smuted(?:\s|>)/);
    expect(videoMarkup).toMatch(/\sautoplay(?:\s|>)/);
    expect(videoMarkup).toMatch(/\splaysinline(?:\s|>)/);
    expect(videoMarkup).toMatch(/\swebkit-playsinline(?:\s|>)/);
    expect(videoMarkup).not.toMatch(/\s(?:controls|loop)(?:\s|=|>)/);
    const poster = videoMarkup!.match(/\bposter="([^"]+)"/)?.[1];
    const coverMarkup = pageSource.match(/<img\b[^>]*\bdata-preview-cover\b[^>]*>/)?.[0];
    expect(poster).toBe("/manus-storage/public/menopause-webinar-live-frame_9094a434.webp");
    expect(coverMarkup).toContain(`src="${poster}"`);
  });

  it("retains a full centered purple sound overlay rather than a cover-dependent bottom badge", () => {
    const soundCss = pageSource.match(/(?:^|\n)\.preview-sound\s*\{([^}]+)\}/)?.[1];
    const cardCss = pageSource.match(/(?:^|\n)\.preview-sound-card\s*\{([^}]+)\}/)?.[1];
    const toggleCss = pageSource.match(/(?:^|\n)\.preview-toggle\s*\{([^}]+)\}/)?.[1];
    expect(soundCss).toMatch(/position\s*:\s*absolute\s*;/);
    expect(soundCss).toMatch(/inset\s*:\s*0\s*;/);
    expect(soundCss).toMatch(/place-items\s*:\s*center\s*;/);
    expect(cardCss).toMatch(/background\s*:\s*(?:rgba?\(\s*36\s*,\s*16\s*,\s*68\b|var\(--purple\))/);
    expect(pageSource).not.toMatch(/\.preview-cover:not\(\[hidden\]\)\s*~\s*\.preview-sound/);
    expect(pageSource).not.toMatch(/\.player:has\([^\n]*\)\s+\.preview-sound/);
    expect(pageSource).toContain("Tap to start with sound");
    expect(toggleCss).toMatch(/left\s*:\s*50%\s*;/);
    expect(toggleCss).toMatch(/top\s*:\s*50%\s*;/);
    expect(toggleCss).toMatch(/translate\(-50%\s*,\s*-50%\)/);
  });

  it("enforces muted from initialization, full volume, inline, no-loop, no-controls, with controls hidden before sound", () => {
    const { video, sound, toggle, cover } = createPreview({ beforeRun(video) {
      video.muted = false;
      video.defaultMuted = false;
      video.volume = 0.2;
      video.playsInline = false;
      video.controls = true;
      video.loop = true;
      video.attributes.clear();
    } });
    expect(video).toMatchObject({ muted: true, defaultMuted: true, volume: 1, playsInline: true, controls: false, loop: false });
    expect(video.getAttribute("playsinline")).toBe("");
    expect(video.getAttribute("webkit-playsinline")).toBe("");
    expect(video.webkitExitFullscreen).toHaveBeenCalledOnce();
    expect(video.src).toBe("/manus-storage/replacement-speaking-event-web_3c5c62ae.mp4");
    expect(sound.hidden).toBe(false);
    expect(toggle.hidden).toBe(true);
    expect(cover.hidden).toBe(false);
    expect(video.play).not.toHaveBeenCalled();
    expect(video.pause).not.toHaveBeenCalled();
  });

  it.each([0.6, 0.85, 1])("makes exactly one muted autoplay attempt at %s, even when audible autoplay would be allowed", async ratio => {
    const preview = createPreview();
    const { video, sound, title, toggle, shell, observers } = preview;
    expect(observers).toHaveLength(1);
    expect(observers[0].options.threshold).toEqual([0, 0.6]);
    expect(observers[0].observe).toHaveBeenCalledOnce();
    expect(observers[0].observe).toHaveBeenCalledWith(shell);
    // The fake accepts any play(): an audible-first implementation would succeed
    // and be caught by this snapshot, not be disguised by browser rejection.
    observers[0].emit({ isIntersecting: true, intersectionRatio: ratio });
    expect(video.play).toHaveBeenCalledOnce();
    expect(video.playStates[0]).toMatchObject({ muted: true, defaultMuted: true, volume: 1, playsInline: true });
    await settlePlayback();
    expect(video.play).toHaveBeenCalledOnce();
    expect(video.paused).toBe(false);
    expect(sound.hidden).toBe(false);
    expect(title.textContent).toBe("Your video is playing");
    expect(toggle.hidden).toBe(true);
    video.dispatch("playing");
    video.dispatch("volumechange");
    expect(toggle.hidden).toBe(true);
    expect(sound.hidden).toBe(false);
    for (const intersectionRatio of [0.6, 0.85, 1]) {
      observers[0].emit({ isIntersecting: true, intersectionRatio });
      await settlePlayback();
      expect(video.play).toHaveBeenCalledOnce();
      expect(video.muted).toBe(true);
    }
  });

  it.each([
    { isIntersecting: true, intersectionRatio: 0.599 },
    { isIntersecting: false, intersectionRatio: 0 },
    { isIntersecting: false, intersectionRatio: 1 },
  ])("does not start below the 0.6 visibility threshold and pauses when leaving: %j", async entry => {
    const { video, observers } = createPreview();
    observers[0].emit(entry);
    expect(video.play).not.toHaveBeenCalled();
    video.pause.mockClear();
    observers[0].emit(visible);
    await settlePlayback();
    video.currentTime = 17;
    observers[0].emit(entry);
    expect(video.pause).toHaveBeenCalledOnce();
    expect(video).toMatchObject({ currentTime: 17, paused: true, muted: true, defaultMuted: true });
    expect(video.play).toHaveBeenCalledOnce();
  });

  it("autoplays muted once with no IntersectionObserver and retains the overlay, not the control", async () => {
    const { video, observers, sound, title, toggle } = createPreview({ intersectionObserver: false });
    expect(observers).toHaveLength(0);
    expect(video.play).toHaveBeenCalledOnce();
    expect(video.playStates[0]).toMatchObject({ muted: true, defaultMuted: true, volume: 1 });
    await settlePlayback();
    expect(video.play).toHaveBeenCalledOnce();
    expect(video.paused).toBe(false);
    expect(sound.hidden).toBe(false);
    expect(title.textContent).toBe("Your video is playing");
    expect(toggle.hidden).toBe(true);
  });

  it.each(modes)("offers manual sound retry after the sole muted autoplay is blocked $label", async ({ intersectionObserver }) => {
    const preview = createPreview({ intersectionObserver, beforeRun: video => {
      video.playResults.push(new Error("Muted autoplay blocked"));
    } });
    const { video, observers, sound, toggle } = preview;
    observers[0]?.emit(visible);
    await settlePlayback();
    expect(video.play).toHaveBeenCalledOnce();
    expect(video.playStates[0]).toMatchObject({ muted: true, defaultMuted: true });
    expect(video).toMatchObject({ paused: true, muted: true, defaultMuted: true });
    expect(sound.hidden).toBe(false);
    expect(toggle.hidden).toBe(true);
    video.currentTime = 19;
    video.volume = 0.2;
    sound.dispatch("click");
    expect(video.playStates[1]).toMatchObject({ currentTime: 0, muted: false, defaultMuted: false, volume: 1, playsInline: true });
    await settlePlayback();
    expect(video.play).toHaveBeenCalledTimes(2);
    expect(sound.hidden).toBe(true);
    expectControl(preview, false);
  });

  it.each(modes)("restarts at zero with full sound on click, then replaces the overlay with the control $label", async ({ intersectionObserver }) => {
    const preview = createPreview({ intersectionObserver });
    const { video, sound, cover, observers } = preview;
    observers[0]?.emit(visible);
    await settlePlayback();
    video.currentTime = 43;
    video.volume = 0.2;
    video.playsInline = false;
    video.attributes.clear();
    video.dispatch("playing");
    expect(cover.hidden).toBe(true);
    video.operations.length = 0;
    sound.dispatch("click");
    expect(video.operations).toEqual(["pause", "play"]);
    expect(video.playStates[1]).toEqual({ currentTime: 0, muted: false, defaultMuted: false, volume: 1, paused: true, playsInline: true });
    expect(cover.hidden).toBe(true);
    expect(video.getAttribute("playsinline")).toBe("");
    expect(video.getAttribute("webkit-playsinline")).toBe("");
    await settlePlayback();
    expect(sound.hidden).toBe(true);
    expectControl(preview, false);
  });

  it("leaves a usable manual retry, without muted fallback, after explicit sound play fails", async () => {
    const preview = createPreview({ beforeRun: video => video.playResults.push(new Error("Gesture play blocked")) });
    preview.sound.dispatch("click");
    await settlePlayback();
    expect(preview.video.play).toHaveBeenCalledOnce();
    expect(preview.video).toMatchObject({ currentTime: 0, muted: false, defaultMuted: false, volume: 1, paused: true });
    expect(preview.sound.hidden).toBe(false);
    preview.sound.dispatch("click");
    await settlePlayback();
    expect(preview.video.play).toHaveBeenCalledTimes(2);
    expect(preview.sound.hidden).toBe(true);
    expectControl(preview, false);
  });

  it("does not remute or rewind sound-enabled playback on offscreen re-entry", async () => {
    const preview = createPreview();
    const { video, observers, sound } = preview;
    await enableSound(preview);
    video.currentTime = 43;
    video.volume = 0.27;
    video.dispatch("volumechange");
    observers[0].emit(offscreen);
    expect(video.paused).toBe(true);
    expectControl(preview, true);
    observers[0].emit(visible);
    await settlePlayback();
    expect(video.play).toHaveBeenCalledTimes(2);
    expect(video.playStates[1]).toMatchObject({ currentTime: 43, muted: false, defaultMuted: false, volume: 0.27 });
    expect(video).toMatchObject({ currentTime: 43, muted: false, defaultMuted: false, volume: 0.27, paused: false });
    expect(sound.hidden).toBe(true);
    expectControl(preview, false);
  });

  it.each(modes)("a late failed muted autoplay cannot undo newer sound-enabled playback $label", async ({ intersectionObserver }) => {
    const pending = deferredPlay();
    const preview = createPreview({ intersectionObserver, beforeRun: video => video.playResults.push(pending.promise) });
    const { video, sound, observers } = preview;
    observers[0]?.emit(visible);
    expect(video.playStates[0]).toMatchObject({ muted: true, defaultMuted: true });
    await enableSound(preview);
    video.currentTime = 23;
    pending.reject(new Error("Old muted autoplay rejection"));
    await settlePlayback();
    expect(video.play).toHaveBeenCalledTimes(2);
    expect(video).toMatchObject({ currentTime: 23, muted: false, defaultMuted: false, volume: 1, paused: false });
    expect(sound.hidden).toBe(true);
    expectControl(preview, false);
  });

  it("does not retry or change audio when pending muted autoplay rejects offscreen", async () => {
    const pending = deferredPlay();
    const { video, observers, toggle } = createPreview({ beforeRun: video => video.playResults.push(pending.promise) });
    observers[0].emit(visible);
    observers[0].emit(offscreen);
    pending.reject(new Error("Stale offscreen attempt"));
    await settlePlayback();
    expect(video.play).toHaveBeenCalledOnce();
    expect(video).toMatchObject({ paused: true, muted: true, defaultMuted: true });
    expect(toggle.hidden).toBe(true);
  });

  it("reasserts inline playback on the native fullscreen event", () => {
    const { video } = createPreview();
    video.playsInline = false;
    video.attributes.clear();
    video.dispatch("webkitbeginfullscreen");
    expect(video.playsInline).toBe(true);
    expect(video.getAttribute("playsinline")).toBe("");
    expect(video.getAttribute("webkit-playsinline")).toBe("");
    expect(video.webkitExitFullscreen).toHaveBeenCalledTimes(2);
  });
});

const soundStates = [
  { label: "audible", muted: false },
  { label: "muted", muted: true },
];
function setAudioPosition(video: FakeVideo, muted: boolean): AudioPosition {
  const state = { currentTime: 31, muted, defaultMuted: muted, volume: 0.27 };
  Object.assign(video, state);
  video.dispatch("volumechange");
  return state;
}

describe("/menopause-webinar actual post-sound Play/Pause control", () => {
  it("retains the post-sound control when the existing audio settings later become muted", async () => {
    const preview = createPreview();
    await enableSound(preview);
    const state = setAudioPosition(preview.video, true);
    expect(preview.video).toMatchObject(state);
    expect(preview.sound.hidden).toBe(true);
    expectControl(preview, false);
  });

  it.each(soundStates)("pauses and resumes $label playback with the same time and audio settings", async ({ muted }) => {
    const preview = createPreview();
    const { video, toggle, sound, cover } = preview;
    await enableSound(preview);
    const state = setAudioPosition(video, muted);
    video.operations.length = 0;
    toggle.dispatch("click");
    expect(video.operations).toEqual(["pause"]);
    expect(video).toMatchObject({ ...state, paused: true });
    expectControl(preview, true);
    expect(sound.hidden).toBe(true);
    expect(cover.hidden).toBe(true);
    toggle.dispatch("click");
    expect(video.operations).toEqual(["pause", "play"]);
    expect(video.playStates[1]).toMatchObject({ ...state, paused: true, playsInline: true });
    await settlePlayback();
    expect(video).toMatchObject({ ...state, paused: false });
    expectControl(preview, false);
    expect(sound.hidden).toBe(true);
    expect(cover.hidden).toBe(true);
  });

  it.each(soundStates)("persists a manual $label pause through visible/offscreen/re-entry callbacks", async ({ muted }) => {
    const preview = createPreview();
    const { video, toggle, observers, sound } = preview;
    await enableSound(preview);
    const state = setAudioPosition(video, muted);
    toggle.dispatch("click");
    for (const entry of [
      { isIntersecting: true, intersectionRatio: 0.85 }, offscreen,
      { isIntersecting: true, intersectionRatio: 0.599 }, visible,
      { isIntersecting: true, intersectionRatio: 1 },
    ]) {
      observers[0].emit(entry);
      await settlePlayback();
      expect(video.play).toHaveBeenCalledOnce();
      expect(video).toMatchObject({ ...state, paused: true });
      expect(sound.hidden).toBe(true);
      expectControl(preview, true);
    }
  });

  it.each(soundStates)("keeps a failed $label resume manually paused with no fallback or automatic scroll retry", async ({ muted }) => {
    const preview = createPreview();
    const { video, toggle, observers } = preview;
    await enableSound(preview);
    const state = setAudioPosition(video, muted);
    toggle.dispatch("click");
    video.playResults.push(new Error("Resume blocked"));
    toggle.dispatch("click");
    await settlePlayback();
    expect(video.play).toHaveBeenCalledTimes(2);
    expect(video).toMatchObject({ ...state, paused: true });
    expectControl(preview, true);
    observers[0].emit(offscreen);
    observers[0].emit(visible);
    await settlePlayback();
    expect(video.play).toHaveBeenCalledTimes(2);
    expect(video).toMatchObject({ ...state, paused: true });
    toggle.dispatch("click");
    expect(video.playStates[2]).toMatchObject(state);
    await settlePlayback();
    expect(video).toMatchObject({ ...state, paused: false });
    expectControl(preview, false);
  });

  it("synchronizes Play/Pause labels and icons with native play, pause, and ended", async () => {
    const preview = createPreview();
    await enableSound(preview);
    preview.video.pause();
    expectControl(preview, true);
    await preview.video.play();
    expectControl(preview, false);
    preview.video.ended = true;
    preview.video.dispatch("ended");
    expectControl(preview, true);
  });

  it("keeps replay visible when an ended video emits a late volumechange or playing-state synchronization", async () => {
    const preview = createPreview();
    await enableSound(preview);
    preview.video.paused = true;
    preview.video.ended = true;
    preview.video.dispatch("ended");
    preview.video.dispatch("volumechange");
    expect(preview.sound.hidden).toBe(true);
    expectControl(preview, true);
    preview.observers[0].emit({ isIntersecting: false, intersectionRatio: 0 });
    expect(preview.sound.hidden).toBe(true);
    expectControl(preview, true);
  });

  it("replays ended video from zero without changing audio or restoring the dismissed cover", async () => {
    const preview = createPreview();
    const { video, toggle, cover } = preview;
    await enableSound(preview);
    const state = setAudioPosition(video, false);
    video.currentTime = 80;
    video.paused = true;
    video.ended = true;
    video.dispatch("ended");
    expectControl(preview, true);
    const originalPlay = video.play.getMockImplementation()!;
    let coverAtPlay: boolean | undefined;
    video.play.mockImplementationOnce(() => {
      coverAtPlay = cover.hidden;
      return originalPlay();
    });
    toggle.dispatch("click");
    expect(coverAtPlay).toBe(true);
    expect(video.playStates[1]).toMatchObject({ ...state, currentTime: 0 });
    await settlePlayback();
    expect(cover.hidden).toBe(true);
    expect(video).toMatchObject({ ...state, currentTime: 0, paused: false, ended: false });
    expectControl(preview, false);
  });

  it("sound restart explicitly clears manual pause and enables normal subsequent re-entry", async () => {
    const preview = createPreview();
    const { video, sound, toggle, observers, cover } = preview;
    await enableSound(preview);
    setAudioPosition(video, true);
    toggle.dispatch("click");
    expect(video.paused).toBe(true);
    sound.dispatch("click");
    expect(video.playStates[1]).toMatchObject({ currentTime: 0, muted: false, defaultMuted: false, volume: 1 });
    expect(cover.hidden).toBe(true);
    await settlePlayback();
    video.currentTime = 17;
    observers[0].emit(offscreen);
    observers[0].emit(visible);
    await settlePlayback();
    expect(video.playStates[2]).toMatchObject({ currentTime: 17, muted: false, defaultMuted: false, volume: 1 });
    expect(video.paused).toBe(false);
    expectControl(preview, false);
  });

  it("a stale successful play event cannot undo a newer manual pause", async () => {
    const preview = createPreview();
    const { video, toggle, observers } = preview;
    await enableSound(preview);
    video.currentTime = 21;
    observers[0].emit(offscreen);
    const pending = deferredPlay();
    video.playResults.push(pending.promise);
    observers[0].emit(visible);
    video.paused = false;
    video.dispatch("play");
    toggle.dispatch("click");
    expectControl(preview, true);
    pending.resolve();
    await settlePlayback();
    expect(video).toMatchObject({ currentTime: 21, paused: true, muted: false, defaultMuted: false });
    expectControl(preview, true);
    observers[0].emit(offscreen);
    observers[0].emit(visible);
    await settlePlayback();
    expect(video.play).toHaveBeenCalledTimes(2);
    expect(video.paused).toBe(true);
  });

  it("supports sound setup and same-position pause/resume without IntersectionObserver", async () => {
    const preview = createPreview({ intersectionObserver: false });
    const { video, toggle } = preview;
    await settlePlayback();
    expect(toggle.hidden).toBe(true);
    await enableSound(preview);
    const state = setAudioPosition(video, false);
    toggle.dispatch("click");
    expectControl(preview, true);
    toggle.dispatch("click");
    expect(video.playStates[2]).toMatchObject(state);
    await settlePlayback();
    expect(video).toMatchObject({ ...state, paused: false });
    expectControl(preview, false);
  });
});

describe("/menopause-webinar actual first-playing cover lifecycle", () => {
  it.each([0, 2, 6.499, 6.5, 29])("keeps the initial actual-frame cover at %s until the first playing event, without seeking", currentTime => {
    const { video, cover } = createPreview({ beforeRun: video => { video.currentTime = currentTime; } });
    expect(cover.hidden).toBe(false);
    expect(video.currentTime).toBe(currentTime);
    for (const event of ["loadeddata", "seeking", "seeked", "timeupdate", "play"]) {
      video.dispatch(event);
      expect(cover.hidden).toBe(false);
    }
    expect(video.currentTime).toBe(currentTime);
    expect(video.play).not.toHaveBeenCalled();
  });

  it.each([0, 0.1, 2, 6.499])("removes the cover on first playing at %s, before the old 6.5-second hold", async currentTime => {
    const { video, observers, cover, sound, toggle } = createPreview();
    observers[0].emit(visible);
    await settlePlayback();
    expect(cover.hidden).toBe(false);
    video.currentTime = currentTime;
    video.dispatch("playing");
    expect(cover.hidden).toBe(true);
    expect(video.currentTime).toBe(currentTime);
    expect(sound.hidden).toBe(false);
    expect(toggle.hidden).toBe(true);
  });

  it("stays hidden during all normal events, rewind, manual pause/resume, and sound restart", async () => {
    const preview = createPreview();
    const { video, observers, cover, sound, toggle } = preview;
    observers[0].emit(visible);
    await settlePlayback();
    video.currentTime = 0.1;
    video.dispatch("playing");
    expect(cover.hidden).toBe(true);
    for (const currentTime of [29, 2, 0, 6.5]) {
      video.currentTime = currentTime;
      for (const event of ["loadeddata", "seeking", "seeked", "timeupdate", "pause", "play", "playing"]) {
        video.dispatch(event);
        expect(cover.hidden).toBe(true);
        expect(video.currentTime).toBe(currentTime);
      }
    }
    const originalPlay = video.play.getMockImplementation()!;
    let hiddenInsideRestart: boolean | undefined;
    video.play.mockImplementationOnce(() => {
      hiddenInsideRestart = cover.hidden;
      return originalPlay();
    });
    sound.dispatch("click");
    expect(hiddenInsideRestart).toBe(true);
    expect(video.currentTime).toBe(0);
    expect(cover.hidden).toBe(true);
    await settlePlayback();
    toggle.dispatch("click");
    expect(video.paused).toBe(true);
    expect(cover.hidden).toBe(true);
    toggle.dispatch("click");
    await settlePlayback();
    expect(cover.hidden).toBe(true);
    observers[0].emit(offscreen);
    expect(cover.hidden).toBe(true);
    observers[0].emit(visible);
    await settlePlayback();
    expect(cover.hidden).toBe(true);
  });

  it("only emptied restores the initial cover, until a fresh playing event", async () => {
    const preview = createPreview();
    const { video, cover } = preview;
    await enableSound(preview);
    expect(cover.hidden).toBe(true);
    video.currentTime = 0;
    video.paused = true;
    video.dispatch("emptied");
    expect(cover.hidden).toBe(false);
    for (const event of ["loadeddata", "seeking", "seeked", "timeupdate", "play"]) {
      video.dispatch(event);
      expect(cover.hidden).toBe(false);
    }
    video.paused = false;
    video.dispatch("playing");
    expect(cover.hidden).toBe(true);
    expect(video).toMatchObject({ currentTime: 0, muted: false, defaultMuted: false });
  });

  it("cover lifecycle does not change playback position, audio, or call play/pause", () => {
    const { video, cover } = createPreview();
    const state = setAudioPosition(video, true);
    const operations = [...video.operations];
    video.dispatch("playing");
    expect(cover.hidden).toBe(true);
    expect(video).toMatchObject(state);
    for (const event of ["loadeddata", "seeking", "seeked", "timeupdate", "emptied"]) {
      video.dispatch(event);
      expect(cover.hidden).toBe(event !== "emptied");
      expect(video).toMatchObject(state);
      expect(video.operations).toEqual(operations);
      expect(video.play).not.toHaveBeenCalled();
      expect(video.pause).not.toHaveBeenCalled();
    }
  });
});

describe("/menopause-webinar actual original captions", () => {
  it("generates the exact original LiveWebinar2 English VTT data URL", () => {
    const { track } = createPreview();
    const prefix = "data:text/vtt;charset=utf-8,";
    expect(track.src).toBe(prefix + encodeURIComponent(originalCaptions));
    expect(decodeURIComponent(track.src.slice(prefix.length))).toBe(originalCaptions);
  });

  it("keeps the native track hidden and renders safely on track load", () => {
    const { video, track, caption } = createPreview();
    expect(video.textTracks[0].mode).toBe("hidden");
    expect(caption.hidden).toBe(true);
    video.textTracks = [{ mode: "disabled", activeCues: [{ text: "<b>Literal, not HTML</b>" }] }];
    track.dispatch("load");
    expect(video.textTracks[0].mode).toBe("hidden");
    expect(caption.textContent).toBe("<b>Literal, not HTML</b>");
    expect(caption.hidden).toBe(false);
  });

  it.each(["timeupdate", "seeked"])("renders active cues as literal text on %s and hides empty captions", event => {
    const { video, caption } = createPreview();
    video.textTracks[0].activeCues = [{ text: "First caption" }, { text: "Second line" }];
    video.dispatch(event);
    expect(caption.textContent).toBe("First caption Second line");
    expect(caption.hidden).toBe(false);
    for (const cues of [[], null]) {
      video.textTracks[0].activeCues = cues;
      video.dispatch(event);
      expect(caption.textContent).toBe("");
      expect(caption.hidden).toBe(true);
    }
  });

  it("safely handles a not-yet-available native track", () => {
    const { video, track, caption } = createPreview({ beforeRun: video => { video.textTracks = []; } });
    video.dispatch("timeupdate");
    video.dispatch("seeked");
    expect(caption.hidden).toBe(true);
    expect(caption.textContent).toBe("");
    video.textTracks = [{ mode: "disabled", activeCues: [{ text: "Loaded later" }] }];
    track.dispatch("load");
    expect(video.textTracks[0].mode).toBe("hidden");
    expect(caption.textContent).toBe("Loaded later");
    expect(caption.hidden).toBe(false);
  });
});
