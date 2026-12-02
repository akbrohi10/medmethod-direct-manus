import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import express from "express";
import { registerMenopauseWebinarRoutes } from "./menopauseWebinarRoutes";
import { beforeMobileLogo } from "./testHelpers/menopauseWebinarMobileLogo";

const root = path.resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");
// Historical scope checks reverse only the later approved mobile-header CSS.
const currentHtml = () => read("client/public/menopause-webinar/index.html");
const html = () => beforeMobileLogo(currentHtml());
const protectedHashes = JSON.parse(read("server/fixtures/menopause-webinar-scope.json")) as Record<string, string>;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const oldURL = "/manus-storage/public/menopause-webinar-cover_de3345bf.webp";
const newURL = "/manus-storage/public/menopause-webinar-live-frame_9094a434.webp";
const mobileFixture = JSON.parse(read("server/fixtures/menopause-webinar-mobile.json")) as {
  baselineSha256: string;
  deltas: Array<{ before: string; after: string }>;
};
const previewFixture = JSON.parse(read("server/fixtures/menopause-webinar-preview.json")) as {
  baselineSha256: string;
  deltas: Array<{ before: string; after: string }>;
};
const audioFixture = JSON.parse(read("server/fixtures/menopause-webinar-audio.json")) as {
  baselineSha256: string;
  deltas: Array<{ before: string; after: string }>;
};
const thumbnailFixture = JSON.parse(read("server/fixtures/menopause-webinar-thumbnail.json")) as {
  baselineSha256: string;
  deltas: Array<{ before: string; after: string }>;
};
const controlsFixture = JSON.parse(read("server/fixtures/menopause-webinar-controls.json")) as {
  baselineSha256: string;
  deltas: Array<{ before: string; after: string }>;
};
const mutedSetupFixture = JSON.parse(read("server/fixtures/menopause-webinar-muted-setup.json")) as {
  baselineSha256: string;
  deltas: Array<{ before: string; after: string }>;
};

// The later, explicitly approved FTP deletion must not weaken the original MMD hashes.
const removalFixture = JSON.parse(read("server/fixtures/replace-9to5-removal.json")) as {
  deletedPage: { path: string; sha256: string };
  unmodifiedWebinarSha256: string;
  files: Record<string, { beforeSha256: string; afterSha256: string; deltas: Array<{ before: string; after: string }> }>;
};
// Reverse only the later approved URL consolidation before the older scope checks.
const canonicalFixture = JSON.parse(read("server/fixtures/menopause-webinar-canonical.json")) as {
  files: Record<string, { beforeSha256: string; afterSha256: string; deltas: Array<{ before: string; after: string }> }>;
};
function beforeApprovedCanonicalCleanup(file: string) {
  let value = read(file);
  const change = canonicalFixture.files[file];
  if (!change) return value;
  expect(hash(value), file).toBe(change.afterSha256);
  expect(change.deltas, file).toHaveLength(1);
  for (const delta of change.deltas) {
    expect(delta.before.length).toBeGreaterThan(0);
    expect(delta.after.length).toBeGreaterThan(0);
    expect(value.split(delta.after), file).toHaveLength(2);
    value = value.replace(delta.after, delta.before);
  }
  expect(hash(value), file).toBe(change.beforeSha256);
  return value;
}
function beforeApprovedFtpRemoval(file: string) {
  let value = beforeApprovedCanonicalCleanup(file);
  const change = removalFixture.files[file];
  if (!change) return value;
  expect(hash(value), file).toBe(change.afterSha256);
  const counts: Record<string, number> = {
    "client/src/App.tsx": 3,
    "server/_core/index.ts": 2,
    "server/franchiseTopPicksRoutes.ts": 1,
  };
  expect(change.deltas, file).toHaveLength(counts[file]);
  for (const delta of change.deltas) {
    expect(delta.before.length).toBeGreaterThan(0);
    expect(delta.after.length).toBeGreaterThan(0);
    expect(value.split(delta.after), file).toHaveLength(2);
    value = value.replace(delta.after, delta.before);
  }
  expect(hash(value), file).toBe(change.beforeSha256);
  return value;
}

function beforeMutedSetup() {
  let value = html();
  expect(mutedSetupFixture.deltas).toHaveLength(12);
  expect(mutedSetupFixture.baselineSha256).toBe("344305a314120f0ad012e649dd510ed0b02165c738afa69f067ea420f4c81bdf");
  for (const delta of mutedSetupFixture.deltas) {
    expect(delta.before.length).toBeGreaterThan(0);
    expect(delta.after.length).toBeGreaterThan(0);
    expect(delta.after).not.toBe(delta.before);
    expect(value.split(delta.after)).toHaveLength(2);
    value = value.replace(delta.after, delta.before);
  }
  expect(hash(value)).toBe(mutedSetupFixture.baselineSha256);
  return value;
}

function beforeCenteredControls() {
  let value = beforeMutedSetup();
  expect(controlsFixture.deltas).toHaveLength(7);
  expect(controlsFixture.baselineSha256).toBe("6f3980cfc9c2643645ac32cd1f59c85592723296d628fb83c3b8104a4c775f32");
  for (const delta of controlsFixture.deltas) {
    expect(delta.before.length).toBeGreaterThan(0);
    expect(delta.after.length).toBeGreaterThan(0);
    expect(delta.after).not.toBe(delta.before);
    expect(value.split(delta.after)).toHaveLength(2);
    value = value.replace(delta.after, delta.before);
  }
  expect(hash(value)).toBe("6f3980cfc9c2643645ac32cd1f59c85592723296d628fb83c3b8104a4c775f32");
  expect(hash(value)).toBe(controlsFixture.baselineSha256);
  return value;
}

function beforeRealFrameSwap() {
  const current = beforeCenteredControls();
  expect(current.split(newURL)).toHaveLength(3);
  expect(current).not.toContain(oldURL);
  const value = current.replace(newURL, oldURL).replace(newURL, oldURL);
  expect(value).not.toContain(newURL);
  expect(value.split(oldURL)).toHaveLength(3);
  expect(hash(value)).toBe("4ea49b26e04d65fc41f9201b0c3a5f84fd8b7b41e145a2128d6f0be8ee7d4d37");
  return value;
}

function beforeThumbnailUpdate() {
  let value = beforeRealFrameSwap();
  expect(thumbnailFixture.deltas).toHaveLength(5);
  for (const delta of thumbnailFixture.deltas) {
    expect(value.split(delta.after)).toHaveLength(2);
    value = value.replace(delta.after, delta.before);
  }
  expect(hash(value)).toBe("c44003ce3abe73a78ae243ddf60d2c0ab691e539351b70a100f86d9bd52e57dc");
  expect(hash(value)).toBe(thumbnailFixture.baselineSha256);
  return value;
}

function beforeSoundFirstAutoplay() {
  let value = beforeThumbnailUpdate();
  expect(audioFixture.deltas).toHaveLength(1);
  for (const delta of audioFixture.deltas) {
    expect(value.split(delta.after)).toHaveLength(2);
    value = value.replace(delta.after, delta.before);
  }
  expect(hash(value)).toBe("10fc6f13a7c0ebfd6112da05f1122d64e75fb21257a65d27db05c81bfe973e68");
  expect(hash(value)).toBe(audioFixture.baselineSha256);
  return value;
}

function beforePreviewSwap() {
  let value = beforeSoundFirstAutoplay();
  expect(previewFixture.deltas).toHaveLength(5);
  for (const delta of previewFixture.deltas) {
    expect(value.split(delta.after)).toHaveLength(2);
    value = value.replace(delta.after, delta.before);
  }
  expect(hash(value)).toBe("79e5fcfa673f57f3cbf3bf7753fdd9ee976350e862e0346e202dce5340cfdee2");
  expect(hash(value)).toBe(previewFixture.baselineSha256);
  return value;
}

function beforeMobileRefinements() {
  let value = beforePreviewSwap();
  expect(mobileFixture.deltas).toHaveLength(3);
  for (const delta of mobileFixture.deltas) {
    expect(value.split(delta.after)).toHaveLength(2);
    value = value.replace(delta.after, delta.before);
  }
  expect(hash(value)).toBe("05c4ccec7d406ba2224382fd91bb312c690bc140ff96ebfd5e8f480632b319c7");
  expect(hash(value)).toBe(mobileFixture.baselineSha256);
  return value;
}

const APP_ADDITIONS = [
  '/** Keep the new webinar\'s copied layout isolated from the global React theme. */\nfunction MenopauseWebinarStandaloneRedirect() {\n  useEffect(() => {\n    window.location.replace(window.location.pathname + window.location.search + window.location.hash);\n  }, []);\n\n  return <a href="/menopause-webinar">Opening MedMethod Direct webinar…</a>;\n}\n\n',
  '        <Route path="/menopause-webinar" component={MenopauseWebinarStandaloneRedirect} />\n',
  '        <Route path="/menopause-webinar/" component={MenopauseWebinarStandaloneRedirect} />\n',
  '  if (location === "/menopause-webinar" || location === "/menopause-webinar/") return null;\n',
];
const CORE_ADDITIONS = [
  'import { registerMenopauseWebinarRoutes } from "../menopauseWebinarRoutes";\n',
  '  registerMenopauseWebinarRoutes(app);\n',
];

function inverse(file: string, additions: string[]) {
  let value = beforeApprovedFtpRemoval(file);
  for (const addition of additions) {
    expect(value.split(addition)).toHaveLength(2);
    value = value.replace(addition, "");
  }
  return value;
}

describe("separate MMD menopause webinar page", () => {
  it("has the correct canonical, brand and educational topic", () => {
    const value = html();
    expect(value).toContain('https://medmethoddirect.com/menopause-webinar');
    expect(value).toContain("MedMethod Direct");
    expect(value).toContain("Dr. Jumana Al-Deek");
    expect(value).toContain("Hot flashes. Broken sleep. Low libido. Weight that won’t budge.");
    expect(value).toContain("What’s really going on?");
  });

  it("adds low libido only to the headline and matching social description", () => {
    const value = beforeMobileRefinements();
    const updated = "Hot flashes. Broken sleep. Low libido. Weight that won’t budge.";
    const original = "Hot flashes. Broken sleep. Weight that won’t budge.";
    expect(value.split(updated)).toHaveLength(3);
    expect(hash(value.split(updated).join(original))).toBe("43783c92095d40ceb198936aec29d7c389ba69c6a28ca54fba5c18962fb55cb3");
  });

  it("reverses exactly the mobile styles, table affordance and sticky visibility delta", () => {
    const original = beforeMobileRefinements();
    const value = beforePreviewSwap();
    expect(original).not.toContain("Mobile balance pass");
    expect(value).toContain("Mobile balance pass");
    expect(value.slice(value.indexOf("/* ===== CONFIG:"), value.indexOf("/* Sticky mobile button")))
      .toBe(original.slice(original.indexOf("/* ===== CONFIG:"), original.indexOf("/* Sticky mobile button")));
    expect(mobileFixture.deltas[0].after).toContain("@media (max-width:720px)");
    expect(mobileFixture.deltas[1].after).toContain('role="region"');
    expect(mobileFixture.deltas[2].after).toContain("registrationAreas");
  });

  it("changes only the approved preview while leaving both forms and mobile refinements byte-identical", () => {
    const old = beforePreviewSwap();
    const value = html();
    expect(value.match(/<form\b[^>]*data-reg[\s\S]*?<\/form>/g))
      .toEqual(old.match(/<form\b[^>]*data-reg[\s\S]*?<\/form>/g));
    expect(value.slice(value.indexOf("/* Mobile balance pass:"), value.indexOf("</style>")))
      .toBe(old.slice(old.indexOf("/* Mobile balance pass:"), old.indexOf("</style>")));
    expect(value.slice(value.indexOf("/* Sticky mobile button")))
      .toBe(old.slice(old.indexOf("/* Sticky mobile button")));
    expect(value).not.toContain("player.addEventListener('click'");
    expect(value).toContain('data-preview-sound type="button"');
    expect(value).toContain("Tap to start with sound");
    expect(value).toContain('data-preview-caption aria-live="polite"');
  });

  it("changes only the approved audio controller, retaining every other page byte", () => {
    const before = beforeSoundFirstAutoplay();
    const start = "/* Hero preview: same video and playback treatment as /live-webinar2. */";
    const end = "/* Registration:";
    const current = beforeThumbnailUpdate();
    expect(before.slice(0, before.indexOf(start))).toBe(current.slice(0, current.indexOf(start)));
    expect(before.slice(before.indexOf(end))).toBe(current.slice(current.indexOf(end)));
    expect(audioFixture.deltas[0].after).toContain("video.volume = 1;");
    expect(audioFixture.deltas[0].after).toContain("if (attempt !== playbackAttempt) return;");
  });

  it("limits the thumbnail update to the approved cover, player styles and visual reveal", () => {
    const old = beforeThumbnailUpdate();
    const value = beforeRealFrameSwap();
    const marker = "/* Registration:";
    expect(value.slice(value.indexOf(marker))).toBe(old.slice(old.indexOf(marker)));
    expect(value.match(/<form\b[^>]*data-reg[\s\S]*?<\/form>/g))
      .toEqual(old.match(/<form\b[^>]*data-reg[\s\S]*?<\/form>/g));
    expect(value.slice(value.indexOf("/* Mobile balance pass:"), value.indexOf("</style>")))
      .toBe(old.slice(old.indexOf("/* Mobile balance pass:"), old.indexOf("</style>")));
    expect(value).toContain('data-preview-cover src="/manus-storage/public/menopause-webinar-cover_de3345bf.webp"');
    expect(value).toContain("function syncCover(){ cover.hidden = video.currentTime >= 6.5; }");
    expect(value).not.toContain('poster="/manus-storage/replacement-speaking-event-poster_5353b331.jpg"');
  });

  it("swaps only the two cover URLs, preserving every other byte, CSS, preview controller, forms and audio timing", () => {
    const before = beforeRealFrameSwap();
    const value = beforeCenteredControls();
    expect(value.match(/<video\b[^>]*>/g)).toEqual([
      expect.stringContaining(`poster="${newURL}"`),
    ]);
    expect(value).toContain(`data-preview-cover src="${newURL}"`);
    expect(value).toBe(before
      .replace(`poster="${oldURL}"`, `poster="${newURL}"`)
      .replace(`data-preview-cover src="${oldURL}"`, `data-preview-cover src="${newURL}"`));
    const styles = value.match(/<style\b[^>]*>[\s\S]*?<\/style>/g);
    expect(styles).toHaveLength(1);
    expect(styles).toEqual(before.match(/<style\b[^>]*>[\s\S]*?<\/style>/g));
    const scripts = value.match(/<script\b[^>]*>[\s\S]*?<\/script>/g);
    expect(scripts).toHaveLength(1);
    expect(scripts).toEqual(before.match(/<script\b[^>]*>[\s\S]*?<\/script>/g));
    const previewStart = "/* Hero preview: same video and playback treatment as /live-webinar2. */";
    const registrationStart = "/* Registration:";
    expect(value.slice(value.indexOf(previewStart), value.indexOf(registrationStart)))
      .toBe(before.slice(before.indexOf(previewStart), before.indexOf(registrationStart)));
    const forms = value.match(/<form\b[^>]*data-reg[\s\S]*?<\/form>/g);
    expect(forms).toHaveLength(2);
    expect(forms).toEqual(before.match(/<form\b[^>]*data-reg[\s\S]*?<\/form>/g));
  });

  it("limits current centered controls to seven approved deltas with unchanged media, captions, configuration, registration and mobile behavior", () => {
    const value = beforeMutedSetup();
    const before = beforeCenteredControls();
    let restored = before;
    for (const delta of controlsFixture.deltas) {
      expect(restored.split(delta.before)).toHaveLength(2);
      restored = restored.replace(delta.before, delta.after);
    }
    expect(restored).toBe(value);
    expect(before).not.toContain("data-preview-toggle");

    const forms = value.match(/<form\b[^>]*data-reg[\s\S]*?<\/form>/g);
    expect(forms).toHaveLength(2);
    expect(forms).toEqual(before.match(/<form\b[^>]*data-reg[\s\S]*?<\/form>/g));
    for (const marker of ["/* Registration:", "/* Sticky mobile button"]) {
      expect(value.split(marker)).toHaveLength(2);
      expect(before.split(marker)).toHaveLength(2);
      expect(value.slice(value.indexOf(marker))).toBe(before.slice(before.indexOf(marker)));
    }
    for (const [start, end] of [
      ["/* ===== CONFIG:", "/* Hero preview:"],
      ["/* Mobile balance pass:", "</style>"],
      ["  const captionsVtt = [", "  function syncSound(){"],
    ]) {
      expect(value.split(start)).toHaveLength(2);
      expect(before.split(start)).toHaveLength(2);
      expect(value.indexOf(end, value.indexOf(start))).toBeGreaterThan(value.indexOf(start));
      expect(before.indexOf(end, before.indexOf(start))).toBeGreaterThan(before.indexOf(start));
      expect(value.slice(value.indexOf(start), value.indexOf(end, value.indexOf(start))))
        .toBe(before.slice(before.indexOf(start), before.indexOf(end, before.indexOf(start))));
    }
    const videos = value.match(/<video\b[^>]*>[\s\S]*?<\/video>/g);
    expect(videos).toHaveLength(1);
    expect(videos).toEqual(before.match(/<video\b[^>]*>[\s\S]*?<\/video>/g));
    expect(videos![0]).toContain(`poster="${newURL}"`);
    expect(videos![0]).toContain('muted autoplay playsinline webkit-playsinline');
    expect(videos![0]).toContain('<track data-preview-track kind="captions" srclang="en" label="English">');
    const captions = value.match(/<p\b[^>]*data-preview-caption[^>]*>[\s\S]*?<\/p>/g);
    expect(captions).toHaveLength(1);
    expect(captions).toEqual(before.match(/<p\b[^>]*data-preview-caption[^>]*>[\s\S]*?<\/p>/g));
    for (const source of [
      'previewVideoUrl: "/manus-storage/replacement-speaking-event-web_3c5c62ae.mp4"',
      'video.src = CONFIG.previewVideoUrl;',
      "track.src = 'data:text/vtt;charset=utf-8,' + encodeURIComponent(captionsVtt);",
      'function syncCover(){ cover.hidden = video.currentTime >= 6.5; }',
    ]) {
      expect(value).toContain(source);
      expect(before).toContain(source);
    }

    const toggleCss = value.match(/\.preview-toggle\{([^}]+)\}/g);
    expect(toggleCss).toHaveLength(1);
    for (const declaration of ["position:absolute", "left:50%", "top:50%", "transform:translate(-50%,-50%)", "width:64px", "height:64px"]) {
      expect(toggleCss![0]).toContain(declaration);
    }
    for (const dimension of ["width", "height"]) {
      const pixels = toggleCss![0].match(new RegExp(`(?:[;{])${dimension}:(\\d+)px(?:;|})`));
      expect(pixels).not.toBeNull();
      expect(Number(pixels![1])).toBeGreaterThanOrEqual(44);
    }
    expect(value).toContain('.preview-toggle:focus-visible{outline:3px solid #fff;outline-offset:3px}');
    const buttons = value.match(/<button\b[^>]*data-preview-toggle[^>]*>[\s\S]*?<\/button>/g);
    expect(buttons).toHaveLength(1);
    expect(buttons![0]).toContain('type="button" aria-label="Play video" hidden');
    expect(buttons![0]).not.toMatch(/\b(?:role|tabindex)=/);
    const icons = buttons![0].match(/<svg\b[^>]*>/g);
    expect(icons).toHaveLength(2);
    for (const icon of icons!) expect(icon).toContain('aria-hidden="true"');
    expect(buttons![0]).toContain('<span data-preview-play><svg');
    expect(buttons![0]).toContain('<span data-preview-pause hidden><svg');
    expect(value).toContain('.preview-toggle svg{display:block;');
    expect(buttons![0]).toContain('<span data-preview-toggle-label>Play</span>');
    expect(value).toContain("toggle.setAttribute('aria-label', paused ? 'Play video' : 'Pause video');");
    expect(value).toContain("toggleLabel.textContent = paused ? 'Play' : 'Pause';");
    expect(value).toContain('playIcon.hidden = !paused;');
    expect(value).toContain('pauseIcon.hidden = paused;');
    expect(value).toContain('async function attemptPlayback(){\n    if (userPaused) return;');
    expect(value).toContain('userPaused = true;\n      video.pause();\n      syncSound();\n      return;');
    expect(value).toContain("video.addEventListener('play', () => {\n    if (userPaused) video.pause();");
    expect(value).toContain('if (entry.isIntersecting && entry.intersectionRatio >= 0.6) attemptPlayback();');
    expect(value).toContain('else { ++playbackAttempt; video.pause(); }');
    expect(value).not.toMatch(/<script[^>]+src=|fbq\(|hj\(|_uxa|gtag\(|GTM-|localStorage|sessionStorage|indexedDB|document\.cookie|sendBeacon\s*\(/i);
  });

  it("limits the approved muted setup to twelve exact video-only deltas, preserving forms, media, captions and the rest of the page", () => {
    const value = html();
    const before = beforeMutedSetup();
    let restored = before;
    for (const delta of mutedSetupFixture.deltas) {
      expect(restored.split(delta.before)).toHaveLength(2);
      restored = restored.replace(delta.before, delta.after);
    }
    expect(restored).toBe(value);
    expect(value.match(/<form\b[^>]*data-reg[\s\S]*?<\/form>/g))
      .toEqual(before.match(/<form\b[^>]*data-reg[\s\S]*?<\/form>/g));
    for (const marker of ["/* Registration:", "/* Sticky mobile button", "/* Mobile balance pass:"]) {
      const end = marker === "/* Mobile balance pass:" ? "</style>" : undefined;
      const section = (text: string) => text.slice(text.indexOf(marker), end ? text.indexOf(end, text.indexOf(marker)) : undefined);
      expect(section(value)).toBe(section(before));
    }
    expect(value.match(/<video\b[^>]*>[\s\S]*?<\/video>/g))
      .toEqual(before.match(/<video\b[^>]*>[\s\S]*?<\/video>/g));
    expect(value.match(/<img\b[^>]*data-preview-cover[^>]*>/g))
      .toEqual(before.match(/<img\b[^>]*data-preview-cover[^>]*>/g));
    expect(value.match(/const CONFIG = \{[\s\S]*?\n\};/)?.[0])
      .toBe(before.match(/const CONFIG = \{[\s\S]*?\n\};/)?.[0]);
    expect(value.match(/const captionsVtt = \[[\s\S]*?\]\.join\("\\n"\);/)?.[0])
      .toBe(before.match(/const captionsVtt = \[[\s\S]*?\]\.join\("\\n"\);/)?.[0]);
    expect(value).toContain("function syncCover(){ cover.hidden = hasPlaybackStarted; }");
    expect(value).not.toContain("video.currentTime >= 6.5");
    expect(value).toContain("toggle.hidden = !sound.hidden;");
    expect(value).toContain("video.muted = true;\n  video.defaultMuted = true;");
    expect(value).toContain(".preview-sound-card{width:min(86%,368px)");
    expect(value).toContain("Tap to start with sound");
    expect(value).not.toMatch(/<script[^>]+src=|fbq\(|hj\(|_uxa|gtag\(|GTM-|localStorage|sessionStorage|indexedDB|document\.cookie|sendBeacon\s*\(/i);
  });

  it("keeps readable phone inputs, consent and educational text without clipping long CTAs", () => {
    const value = html();
    expect(value).toContain("font:16px var(--sans)");
    expect(value).toContain(".consent{font-size:14px;line-height:1.5;min-height:44px");
    expect(value).toContain(".consent input{width:20px;height:20px");
    expect(value).toContain(".card-visual .cmp{min-width:520px;table-layout:auto;font-size:14px}");
    expect(value).toContain("text-align:center;white-space:normal");
    expect(value).toContain(".get,.next,.hosts{padding:56px 0}");
  });

  it("makes the mobile table a labelled keyboard-scrollable region with a phone-only hint", () => {
    const value = html();
    expect(value).toContain('class="cmp-scroll" tabindex="0" role="region"');
    expect(value).toContain('aria-describedby="topic-table-hint"');
    expect(value).toContain('id="topic-table-hint">Swipe across to read all three columns.</p>');
    expect(value).toContain(".mobile-table-hint{display:none}");
    expect(value).toContain("@media (max-width:600px){.card .mobile-table-hint{display:block}}");
    expect(value.match(/<tr><th scope="row">/g)).toHaveLength(5);
  });

  it("keeps the mobile sticky CTA clear of both registration forms, focused contact inputs and safe areas", () => {
    const value = html();
    expect(value).toContain("[card, document.querySelector('.final-form')].filter(Boolean)");
    expect(value).toContain("document.activeElement.matches('form[data-reg] input')");
    expect(value).toContain("s.hidden = formVisible || enteringContact || window.scrollY < 600");
    expect(value).toContain("addEventListener('resize', on");
    expect(value).toContain("addEventListener('focusin', on)");
    expect(value).toContain("window.visualViewport.addEventListener('resize', on");
    expect(value).toContain("bottom:calc(16px + env(safe-area-inset-bottom,0px))");
    expect(value).toContain("padding-bottom:calc(88px + env(safe-area-inset-bottom,0px))");
    expect(value).toContain('class="sticky-cta" href="#watch" data-sticky hidden');
  });

  it("retains readable normal-size text on the MMD pink action fill", () => {
    const value = html();
    const foreground = value.match(/--navy:(#[0-9a-f]{6})/i)?.[1];
    const background = value.match(/--orange:(#[0-9a-f]{6})/i)?.[1];
    expect(foreground).toBeTruthy();
    expect(background).toBe("#E2388E");
    const luminance = (hex: string) => [1, 3, 5]
      .map(index => parseInt(hex.slice(index, index + 2), 16) / 255)
      .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
      .reduce((total, channel, index) => total + channel * [0.2126, 0.7152, 0.0722][index], 0);
    const contrast = (luminance(background!) + 0.05) / (luminance(foreground!) + 0.05);
    expect(contrast).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the actual template section order and split hero format", () => {
    const value = html();
    const sections = ['class="hero"', 'class="stats"', 'class="press"', 'class="get"', 'class="next"', 'class="hosts"', 'class="final"', '<footer>'];
    let previous = -1;
    for (const section of sections) {
      const index = value.indexOf(section);
      expect(index, section).toBeGreaterThan(previous);
      previous = index;
    }
    for (const declaration of [
      'grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr)',
      '.hero-copy{display:contents}',
      '.form-card{order:2;margin-top:22px}',
      '.card-text{padding:26px}',
    ]) expect(value).toContain(declaration);
    expect(value).toContain('class="card card-wide"');
    expect(value).toContain('class="final-form"');
    expect(value).toContain('data-sticky');
  });

  it("retains two native registration forms, actual source and a distinct API", () => {
    const value = html();
    expect(value.match(/<form\b[^>]*data-reg/g)).toHaveLength(2);
    expect(value.match(/action="\/api\/menopause-webinar\/register"/g)).toHaveLength(2);
    for (const name of ["name", "email", "phone", "sms"]) {
      expect(value.match(new RegExp(`name="${name}"`, "g"))).toHaveLength(2);
    }
    expect(value).toContain("source: location.pathname");
    expect(value).toContain("sms: smsField.checked");
    expect(value).toContain("Consent is not required to watch.");
  });

  it("uses actual MMD media and the existing full masterclass, not franchise assets", () => {
    const value = html();
    for (const asset of [
      "/manus-storage/medmethod-logo-navbar_99a2ea82.png",
      "/manus-storage/replacement-speaking-event-web_3c5c62ae.mp4",
      newURL,
      "/manus-storage/abom-diplomate-v3_d049b68f.webp",
      "/manus-storage/mscp-badge-2026_09c3feaa.webp",
    ]) expect(value).toContain(asset);
    expect(value).toContain("https://www.youtube.com/watch?v=UNYMLkd61z8");
    expect(value).toContain('muted autoplay playsinline webkit-playsinline');
    expect(value).toContain("video.loop = false");
    expect(value).not.toMatch(/franchise|ftp-|muhssin|muhsin|zoom\.us|Wall Street|Investor Profile|Send Me a Pro/i);
  });

  it("honestly describes on-demand education without a live date or fake scarcity", () => {
    const value = html();
    expect(value).toMatch(/on-demand/i);
    expect(value).not.toMatch(/accessWindowHours|data-cd=|data-cd-wrap|limited time|only \d+ spots|September 23|2026-09-23/);
    expect(value).toMatch(/educational purposes only/i);
    expect(value).toContain("Menopause Society Certified Practitioner");
    expect(value).toContain("Obesity Medicine");
  });

  it("does not promise unimplemented bonus downloads or expose any server configuration", () => {
    const value = html();
    expect(value).not.toMatch(/MMD_MENOPAUSE_WEBINAR_WEBHOOK_URL|FTP_GHL_PRIVATE_INTEGRATION_TOKEN|GHL_QUIZ_WEBHOOK_URL|Bearer /);
    expect(value).not.toContain("Resource Guide");
    expect(value).not.toMatch(/<script[^>]+src=|fbq\(|hj\(|_uxa|gtag\(|GTM-/);
    expect(value).not.toMatch(/localStorage\.setItem\([^,]+,\s*(?:name|email|phone|body)/);
    expect(value).toContain("data-hj-suppress");
    expect(value).toContain("data-cs-mask");
  });

  it("keeps success-only video navigation, busy protection and honest setup failure", () => {
    const value = html();
    expect(value).toContain("if (submitting) return;");
    expect(value).toContain("saved = response.ok && result && result.ok === true");
    expect(value).toContain("if (!saved) {");
    expect(value).toContain("unavailable = response.status === 503");
    expect(value).toMatch(/connect.*MedMethod Direct|MedMethod Direct.*connect/);
    expect(value).toContain("pendingTab.location.replace(CONFIG.watchUrl)");
    expect(value).toContain("setTimeout(goWatch, CONFIG.redirectDelayMs)");
    expect(value).toContain("formArea.hidden = false");
  });

  it("preserves all existing page, integration, template and tracking files", () => {
    for (const [file, expected] of Object.entries(protectedHashes)) {
      if (["client/src/App.tsx", "server/_core/index.ts"].includes(file)) continue;
      if (file === "client/public/replace-9to5/index.html") {
        expect(removalFixture.deletedPage).toEqual({ path: file, sha256: expected });
        expect(existsSync(path.join(root, file))).toBe(false);
        continue;
      }
      expect(hash(beforeApprovedFtpRemoval(file)), file).toBe(expected);
    }
    expect(hash(inverse("client/src/App.tsx", APP_ADDITIONS))).toBe(protectedHashes["client/src/App.tsx"]);
    expect(hash(inverse("server/_core/index.ts", CORE_ADDITIONS))).toBe(protectedHashes["server/_core/index.ts"]);
  });

  it("keeps the latest approved webinar document byte-identical during the FTP deletion", () => {
    const expected = "c8d08460ed69c576be7a583291fbe6d58a8384aeaf122cb8c24e4a99c17c39e5";
    expect(removalFixture.unmodifiedWebinarSha256).toBe(expected);
    expect(hash(html())).toBe(expected);
    expect(Object.keys(removalFixture.files).sort()).toEqual([
      "client/src/App.tsx", "server/_core/index.ts", "server/franchiseTopPicksRoutes.ts",
    ]);
  });

  it("limits the later canonical URL cleanup to one exact delta in each approved route file", () => {
    expect(Object.keys(canonicalFixture.files).sort()).toEqual([
      "client/src/App.tsx", "server/menopauseWebinarRoutes.ts",
    ]);
    for (const file of Object.keys(canonicalFixture.files)) beforeApprovedCanonicalCleanup(file);
    expect(hash(html())).toBe("c8d08460ed69c576be7a583291fbe6d58a8384aeaf122cb8c24e4a99c17c39e5");
  });

  it("registers the separate endpoint before global JSON parsing without altering webhook order", () => {
    const core = read("server/_core/index.ts");
    const hook = core.indexOf("  registerMenopauseWebinarRoutes(app);");
    expect(hook).toBeGreaterThan(core.indexOf("paypalPaymentWebhookHandler\n"));
    expect(hook).toBeGreaterThan(core.indexOf("  registerRetiredFranchiseTopPicksRoutes(app);"));
    expect(hook).toBeLessThan(core.indexOf('  app.use(express.json({ limit: "50mb" }));'));
  });
});

describe("new standalone HTTP routing without global workers or provider access", () => {
  let server: Server;
  let base: string;
  beforeAll(async () => {
    vi.stubEnv("MMD_MENOPAUSE_WEBINAR_WEBHOOK_URL", "");
    const app = express();
    registerMenopauseWebinarRoutes(app, path.join(root, "client/public/menopause-webinar/index.html"));
    app.use((_req, res) => res.status(418).send("untouched fallback"));
    server = createServer(app);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await new Promise<void>(resolve => server.close(() => resolve()));
  });

  it.each(["/menopause-webinar"])("serves %s as the isolated complete document", async route => {
    const response = await fetch(base + route);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/text\/html/);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(await response.text()).toBe(currentHtml());
  });

  it.each(["/menopause-webinar/", "/menopause-webinar/index.html", "/menopause-webinar/index.html/"])("canonicalizes %s preserving raw query data", async route => {
    const query = "?utm_source=qa&x=%2B&x=two+words&empty=";
    const response = await fetch(base + route + query, { redirect: "manual" });
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe("/menopause-webinar" + query);
  });

  it.each(["/masterclass2", "/masterclass3", "/masterclass4", "/replace-9to5", "/menopause-webinar-extra", "/menopause-webinar/deeper"])("does not capture existing or neighboring route %s", async route => {
    const response = await fetch(base + route);
    expect(response.status).toBe(418);
    expect(await response.text()).toBe("untouched fallback");
  });

  it("fails honestly when the separate MMD webhook is missing", async () => {
    const response = await fetch(base + "/api/menopause-webinar/register", {
      method: "POST", headers: { "Content-Type": "application/json", Origin: base },
      body: JSON.stringify({ name: "Test Webinar", email: "test.webinar@example.com", phone: "(404) 555-0123", sms: false, source: "/menopause-webinar", submissionId: "77777777-7777-4777-8777-777777777777" }),
    });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false, error: expect.any(String) });
  });
});
