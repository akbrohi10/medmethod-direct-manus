import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const asset = (name: string) =>
  readFileSync(
    resolve(import.meta.dirname, "../client/public/assets", name),
    "utf8"
  );
const componentSource = asset("tirzepatide-lp-reviews.js");
const configSource = asset("tirzepatide-lp-reviews-config.js");

interface Review {
  firstName: string;
  lastInitial: string;
  text: string;
  date: string;
  source: string;
  sourceUrl: string;
  verified: boolean;
  approved: boolean;
}
interface ReviewsApi {
  validReview(review: unknown): boolean;
  validReviews(config: unknown): Review[];
  mount(document: TestDocument, config: unknown): number;
}

// Fabricated UNIT-TEST data only. Never copied into the production config.
// Valid names are ASCII; accepted review text has no figures or outcome claims.
function fixtures(): Review[] {
  return [
    {
      firstName: "Unit Test Alpha",
      lastInitial: "a",
      text: "UNIT-TEST fabricated feedback: The team explained the care process clearly.",
      date: "2025-01-14",
      source: "UNIT-TEST fabricated source Alpha",
      sourceUrl: "https://reviews.example.invalid/unit-test/alpha",
      verified: true,
      approved: true,
    },
    {
      firstName: "Unit Test Bravo",
      lastInitial: "b",
      text: "UNIT-TEST fabricated feedback: My questions were handled respectfully.",
      date: "2025-02-15",
      source: "UNIT-TEST fabricated source Bravo",
      sourceUrl: "https://reviews.example.invalid/unit-test/bravo",
      verified: true,
      approved: true,
    },
    {
      firstName: "Unit Test Charlie",
      lastInitial: "c",
      text: "UNIT-TEST fabricated feedback: Communication felt thoughtful and clear.",
      date: "2025-03-16",
      source: "UNIT-TEST fabricated source Charlie",
      sourceUrl: "https://reviews.example.invalid/unit-test/charlie",
      verified: true,
      approved: true,
    },
  ];
}
const review = (changes: Partial<Review> = {}): Review => ({
  ...fixtures()[0],
  ...changes,
});
const config = (
  reviews: unknown[] = fixtures(),
  googleReviewsUrl: unknown = null
) => ({ reviews, googleReviewsUrl });

type ScrollCall = { left: number; behavior: string };

// Minimal structural DOM, not an HTML parser. HTML sinks fail loudly so a switch
// away from textContent cannot accidentally pass these injection regressions.
class TestElement {
  children: TestElement[] = [];
  className = "";
  hidden = false;
  disabled = false;
  href = "";
  target = "";
  rel = "";
  dateTime = "";
  offsetLeft = 0;
  clientWidth = 302;
  scrollLeft = 0;
  scrollCalls: ScrollCall[] = [];
  onclick: (() => void) | null = null;
  onscroll: (() => void) | null = null;
  private content = "";

  constructor(readonly tagName: string) {}

  get textContent(): string {
    return (
      this.content + this.children.map(child => child.textContent).join("")
    );
  }
  set textContent(value: string) {
    this.content = value;
    this.children = [];
  }
  set innerHTML(_value: string) {
    throw new Error("Unsafe HTML sink: innerHTML");
  }
  set outerHTML(_value: string) {
    throw new Error("Unsafe HTML sink: outerHTML");
  }
  insertAdjacentHTML(): never {
    throw new Error("Unsafe HTML sink: insertAdjacentHTML");
  }

  append(...nodes: TestElement[]) {
    nodes.forEach(node => this.appendChild(node));
  }
  appendChild(node: TestElement) {
    // A nonzero origin verifies navigation subtracts the first card's offset.
    node.offsetLeft = 37 + this.children.length * (this.clientWidth + 18);
    this.children.push(node);
    return node;
  }
  replaceChildren(...nodes: TestElement[]) {
    this.children = [];
    this.content = "";
    this.append(...nodes);
  }
  removeAttribute(name: string) {
    if (name === "href") this.href = "";
  }
  scrollTo(options: ScrollCall) {
    this.scrollCalls.push({ ...options });
    this.scrollLeft = options.left;
  }
  click() {
    if (!this.disabled) this.onclick?.();
  }
}

class TestDocument {
  readonly nodes = {
    lpReviews: new TestElement("section"),
    lpReviewTrack: new TestElement("div"),
    lpReviewPrevious: new TestElement("button"),
    lpReviewNext: new TestElement("button"),
    lpReviewStatus: new TestElement("p"),
    lpGoogleReviews: new TestElement("a"),
  };
  readonly created: TestElement[] = [];
  getElementById(id: string): TestElement | null {
    return this.nodes[id as keyof typeof this.nodes] ?? null;
  }
  createElement(tagName: string) {
    const node = new TestElement(tagName);
    this.created.push(node);
    return node;
  }
}

function runtime(
  options: {
    reducedMotion?: boolean;
    noMatchMedia?: boolean;
    productionConfig?: boolean;
    autoMount?: boolean;
  } = {}
) {
  const document = new TestDocument();
  const matchMedia = vi.fn((_query: string) => ({
    matches: options.reducedMotion === true,
  }));
  const forbiddenNetwork = vi.fn(() => {
    throw new Error("Network is forbidden in UNIT-TEST reviews");
  });
  const window: {
    MmdTirzepatideLpReviews?: ReviewsApi;
    MmdTirzepatideLpReviewsConfig?: {
      reviews: Review[];
      googleReviewsUrl: unknown;
    };
    document?: TestDocument;
    matchMedia?: typeof matchMedia;
    fetch: typeof forbiddenNetwork;
    unitTestInjected: boolean;
  } = { fetch: forbiddenNetwork, unitTestInjected: false };
  if (!options.noMatchMedia) window.matchMedia = matchMedia;
  if (options.autoMount) window.document = document;
  const context = createContext({ window, URL, fetch: forbiddenNetwork });
  if (options.productionConfig)
    runInContext(configSource, context, {
      filename: "tirzepatide-lp-reviews-config.js",
    });
  runInContext(componentSource, context, {
    filename: "tirzepatide-lp-reviews.js",
  });
  return {
    api: window.MmdTirzepatideLpReviews!,
    document,
    nodes: document.nodes,
    window,
    matchMedia,
    forbiddenNetwork,
  };
}

function expectHidden(sample: ReturnType<typeof runtime>) {
  expect(sample.nodes.lpReviews.hidden).toBe(true);
  expect(sample.nodes.lpReviewTrack.children).toHaveLength(0);
  expect(sample.document.created).toHaveLength(0);
}

function expectPosition(
  sample: ReturnType<typeof runtime>,
  index: number,
  behavior = "smooth"
) {
  expect(sample.nodes.lpReviewStatus.textContent).toBe(
    `Review ${index + 1} of 3`
  );
  expect(sample.nodes.lpReviewPrevious.disabled).toBe(index === 0);
  expect(sample.nodes.lpReviewNext.disabled).toBe(index === 2);
  expect(sample.nodes.lpReviewTrack.scrollCalls.at(-1)).toEqual({
    left: index * 320,
    behavior,
  });
}

describe("Tirzepatide LP review production defaults and public API", () => {
  it("keeps the actual production config empty, frozen and Google-free", () => {
    const sample = runtime({ productionConfig: true, autoMount: true });
    const actual = sample.window.MmdTirzepatideLpReviewsConfig!;
    expect(Object.isFrozen(actual)).toBe(true);
    expect(Object.isFrozen(actual.reviews)).toBe(true);
    expect(actual.reviews).toHaveLength(0);
    expect(actual.googleReviewsUrl).toBeNull();
    expect(sample.api.validReviews(actual)).toHaveLength(0);
    expectHidden(sample);
    expect(sample.nodes.lpGoogleReviews.hidden).toBe(true);
    expect(sample.nodes.lpGoogleReviews.href).toBe("");
    expect(sample.forbiddenNetwork).not.toHaveBeenCalled();
  });

  it("exposes only the frozen validation and mounting API", () => {
    const { api } = runtime();
    expect(Object.keys(api).sort()).toEqual([
      "mount",
      "validReview",
      "validReviews",
    ]);
    expect(Object.isFrozen(api)).toBe(true);
    for (const value of fixtures()) expect(api.validReview(value)).toBe(true);
  });

  it("also loads without a window or document via globalThis", () => {
    const context = createContext({ URL });
    runInContext(componentSource, context);
    const api = context.MmdTirzepatideLpReviews as ReviewsApi;
    expect(api.validReview(review())).toBe(true);
    expect(Object.isFrozen(api)).toBe(true);
  });
});

describe("Tirzepatide LP review eligibility", () => {
  it.each([0, 1, 2])(
    "hides and clears the review section with %i eligible entries",
    count => {
      const sample = runtime();
      sample.nodes.lpReviews.hidden = false;
      sample.nodes.lpReviewTrack.appendChild(new TestElement("stale-card"));
      expect(
        sample.api.mount(sample.document, config(fixtures().slice(0, count)))
      ).toBe(0);
      expectHidden(sample);
      expect(sample.nodes.lpReviewTrack.scrollCalls).toHaveLength(0);
    }
  );

  it("shows exactly three separately approved and verified reviews", () => {
    const sample = runtime();
    expect(sample.api.mount(sample.document, config())).toBe(3);
    expect(sample.nodes.lpReviews.hidden).toBe(false);
    expect(sample.nodes.lpReviewTrack.children).toHaveLength(3);
    expect(sample.nodes.lpReviewStatus.textContent).toBe("Review 1 of 3");
    expect(sample.nodes.lpReviewPrevious.disabled).toBe(true);
    expect(sample.nodes.lpReviewNext.disabled).toBe(false);
    expect(sample.nodes.lpReviewTrack.scrollCalls).toHaveLength(0);
    expect(sample.forbiddenNetwork).not.toHaveBeenCalled();
  });

  it("uses a minimum threshold, not an exact-three limit", () => {
    const sample = runtime();
    const extra = review({ firstName: "Unit Test Delta", lastInitial: "d" });
    expect(
      sample.api.mount(sample.document, config([...fixtures(), extra]))
    ).toBe(4);
    expect(sample.nodes.lpReviewTrack.children).toHaveLength(4);
    expect(sample.nodes.lpReviewStatus.textContent).toBe("Review 1 of 4");
  });

  it.each([
    { verified: false },
    { approved: false },
    { verified: "true" },
    { approved: "true" },
    { verified: undefined },
    { approved: undefined },
  ])("requires literal approval and verification flags: %j", changes => {
    const sample = runtime();
    const entries = fixtures();
    const invalid = { ...entries[2], ...changes };
    expect(sample.api.validReview(invalid)).toBe(false);
    expect(
      sample.api.validReviews(config([entries[0], entries[1], invalid]))
    ).toHaveLength(2);
    expect(
      sample.api.mount(
        sample.document,
        config([entries[0], entries[1], invalid])
      )
    ).toBe(0);
    expectHidden(sample);
  });

  it("deduplicates normalized names and text before applying the visibility threshold", () => {
    const sample = runtime();
    const [alpha, bravo] = fixtures();
    const duplicate = {
      ...alpha,
      firstName: `${alpha.firstName.toLowerCase()} `,
      lastInitial: alpha.lastInitial.toUpperCase(),
      text: ` ${alpha.text.toUpperCase()} `,
      date: "2025-04-17",
      source: "UNIT-TEST alternate source",
      sourceUrl: "https://reviews.example.invalid/unit-test/duplicate",
    };
    const value = config([alpha, bravo, duplicate]);
    expect(sample.api.validReview(duplicate)).toBe(true);
    expect(sample.api.validReviews(value)).toEqual([alpha, bravo]);
    expect(sample.api.mount(sample.document, value)).toBe(0);
    expectHidden(sample);
  });

  it("filters invalid and duplicate candidates while preserving eligible order", () => {
    const sample = runtime();
    const [alpha, bravo, charlie] = fixtures();
    const value = config([
      null,
      { ...alpha, approved: false },
      alpha,
      { ...alpha },
      bravo,
      { ...charlie, verified: false },
      charlie,
    ]);
    expect(sample.api.validReviews(value)).toEqual([alpha, bravo, charlie]);
    expect(sample.api.mount(sample.document, value)).toBe(3);
    expect(
      sample.nodes.lpReviewTrack.children.map(
        card => card.children[0].textContent
      )
    ).toEqual([alpha.text, bravo.text, charlie.text]);
  });

  it("clears previously mounted cards when eligibility falls below the threshold", () => {
    const sample = runtime();
    sample.api.mount(sample.document, config());
    expect(sample.nodes.lpReviews.hidden).toBe(false);
    expect(
      sample.api.mount(sample.document, config(fixtures().slice(0, 2)))
    ).toBe(0);
    expect(sample.nodes.lpReviews.hidden).toBe(true);
    expect(sample.nodes.lpReviewTrack.children).toHaveLength(0);
  });

  it.each([
    null,
    undefined,
    {},
    { reviews: null },
    { reviews: {} },
    { reviews: "UNIT-TEST" },
  ])("fails closed for malformed config %j", value => {
    const sample = runtime();
    expect(sample.api.validReviews(value)).toHaveLength(0);
    expect(sample.api.mount(sample.document, value)).toBe(0);
    expectHidden(sample);
  });

  it("does not let a third eligible entry beyond the candidate cap unlock the section", () => {
    const sample = runtime();
    const [alpha, bravo, charlie] = fixtures();
    const value = config([
      ...Array.from({ length: 99 }, () => ({ ...alpha })),
      bravo,
      charlie,
    ]);
    expect(sample.api.validReviews(value)).toEqual([alpha, bravo]);
    expect(sample.api.mount(sample.document, value)).toBe(0);
    expectHidden(sample);
  });
});

describe("Tirzepatide LP review validation and claim safety", () => {
  it.each([
    ["missing entry", null],
    ["nonobject entry", "UNIT-TEST"],
    ["empty first name", review({ firstName: "" })],
    ["oversized first name", review({ firstName: "A".repeat(61) })],
    [
      "HTML in first name",
      review({ firstName: "<img onerror=unitTestInjected=true>" }),
    ],
    ["missing last initial", review({ lastInitial: "" })],
    ["multiple last initials", review({ lastInitial: "AB" })],
    ["HTML in last initial", review({ lastInitial: "<b>" })],
    ["blank text", review({ text: " " })],
    ["oversized text", review({ text: "A".repeat(2001) })],
    ["empty source", review({ source: "" })],
    ["oversized source", review({ source: "A".repeat(121) })],
    ["missing date", review({ date: "" })],
    ["non-ISO date", review({ date: "January fourteenth" })],
    ["invalid calendar date", review({ date: "2025-02-30" })],
    ["invalid leap date", review({ date: "2025-02-29" })],
    ["date with time", review({ date: "2025-01-14T00:00:00Z" })],
    ["future date", review({ date: "2999-01-01" })],
  ])("rejects %s", (_label, value) => {
    expect(runtime().api.validReview(value)).toBe(false);
  });

  it("accepts a real past leap date without altering it", () => {
    expect(runtime().api.validReview(review({ date: "2024-02-29" }))).toBe(
      true
    );
  });

  // Deliberately prohibited, fabricated negative cases; never eligible fixtures.
  it.each([
    "UNIT-TEST prohibited claim: I lost 12 pounds.",
    "UNIT-TEST prohibited claim: My result was 20%.",
    "UNIT-TEST prohibited claim: I lost twenty pounds.",
    "UNIT-TEST prohibited claim: I am down ten.",
    "UNIT-TEST prohibited claim: before and after.",
    "UNIT-TEST prohibited claim: before-and-after photos.",
    "UNIT-TEST prohibited claim: weight loss.",
    "UNIT-TEST prohibited claim: weight-loss success.",
    "UNIT-TEST prohibited claim: A transformation made me slimmer.",
    "UNIT-TEST prohibited claim: My waist and dress size changed.",
    "UNIT-TEST prohibited claim: ★★★★★",
    "UNIT-TEST prohibited claim: ⭐",
  ])("rejects a prohibited text claim: %s", text => {
    const sample = runtime();
    const entries = fixtures();
    const invalid = { ...entries[2], text };
    expect(sample.api.validReview(invalid)).toBe(false);
    expect(
      sample.api.mount(
        sample.document,
        config([entries[0], entries[1], invalid])
      )
    ).toBe(0);
    expectHidden(sample);
  });

  it.each(["UNIT-TEST source ★", "UNIT-TEST source ⭐"])(
    "rejects star claims in source attribution: %s",
    source => {
      expect(runtime().api.validReview(review({ source }))).toBe(false);
    }
  );

  it.each([
    "javascript:unitTestInjected=true",
    "data:text/html,<script>unitTestInjected=true</script>",
    "http://reviews.example.invalid/unit-test",
    "ftp://reviews.example.invalid/unit-test",
    "//reviews.example.invalid/unit-test",
    "/unit-test",
    "not a URL",
    "",
    "https://unit-test@reviews.example.invalid/",
    "https://unit-test:unit-test@reviews.example.invalid/",
    `https://reviews.example.invalid/${"a".repeat(2050)}`,
    null,
    { toString: () => "https://reviews.example.invalid/unit-test" },
  ])("rejects unsafe or malformed source URL %j", sourceUrl => {
    const sample = runtime();
    const entries = fixtures();
    const invalid = { ...entries[2], sourceUrl };
    expect(sample.api.validReview(invalid)).toBe(false);
    expect(
      sample.api.mount(
        sample.document,
        config([entries[0], entries[1], invalid])
      )
    ).toBe(0);
    expectHidden(sample);
  });
});

describe("Tirzepatide LP review text rendering", () => {
  it("renders exact approved text, trimmed name, initial, date and source attribution", () => {
    const sample = runtime();
    const entries = fixtures();
    entries[0].firstName += "  ";
    entries[0].source += " & UNIT-TEST archive";
    sample.api.mount(sample.document, config(entries));
    entries.forEach((entry, index) => {
      const card = sample.nodes.lpReviewTrack.children[index];
      expect(card.tagName).toBe("article");
      expect(card.className).toBe("lp-review");
      expect(card.children.map(child => child.tagName)).toEqual([
        "blockquote",
        "cite",
        "time",
        "a",
      ]);
      const [quote, name, date, source] = card.children;
      expect(quote.textContent).toBe(entry.text);
      expect(name.textContent).toBe(
        `${entry.firstName.trim()} ${entry.lastInitial.toUpperCase()}.`
      );
      expect(date.dateTime).toBe(entry.date);
      expect(date.textContent).toBe(entry.date);
      expect(source.textContent).toBe(entry.source);
      expect(source.className).toBe("lp-review-source");
      expect(source.href).toBe(new URL(entry.sourceUrl).href);
      expect(source.target).toBe("_blank");
      expect(source.rel).toBe("noopener noreferrer");
      for (const child of card.children) expect(child.children).toHaveLength(0);
    });
  });

  it("renders malicious-looking config strings as literal text, never HTML", () => {
    const sample = runtime();
    const entries = fixtures();
    entries[0].text =
      'UNIT-TEST <img src=x onerror="unitTestInjected=true"> <script>unitTestInjected=true</script> & literal feedback.';
    entries[0].source =
      'UNIT-TEST <svg onload="unitTestInjected=true"> & source';
    entries[0].sourceUrl =
      'https://reviews.example.invalid/unit-test?q=<script>&label="quote"';
    expect(sample.api.validReview(entries[0])).toBe(true);
    expect(sample.api.mount(sample.document, config(entries))).toBe(3);
    const card = sample.nodes.lpReviewTrack.children[0];
    expect(card.children[0].textContent).toBe(entries[0].text);
    expect(card.children[3].textContent).toBe(entries[0].source);
    expect(card.children[3].href).toBe(new URL(entries[0].sourceUrl).href);
    expect(sample.document.created.map(node => node.tagName)).toEqual(
      Array.from({ length: 3 }, () => [
        "article",
        "blockquote",
        "cite",
        "time",
        "a",
      ]).flat()
    );
    expect(sample.window.unitTestInjected).toBe(false);
    expect(sample.forbiddenNetwork).not.toHaveBeenCalled();
  });

  it("replaces rather than duplicates cards on repeat mounting", () => {
    const sample = runtime();
    sample.api.mount(sample.document, config());
    sample.nodes.lpReviewNext.click();
    sample.api.mount(sample.document, config());
    expect(sample.nodes.lpReviewTrack.children).toHaveLength(3);
    expect(sample.nodes.lpReviewStatus.textContent).toBe("Review 1 of 3");
    expect(sample.nodes.lpReviewPrevious.disabled).toBe(true);
    expect(sample.nodes.lpReviewNext.disabled).toBe(false);
  });
});

describe("Tirzepatide LP review carousel navigation", () => {
  it("moves next and previous, updates status, and clamps both ends", () => {
    const sample = runtime();
    sample.api.mount(sample.document, config());
    sample.nodes.lpReviewPrevious.click();
    expect(sample.nodes.lpReviewTrack.scrollCalls).toHaveLength(0);
    sample.nodes.lpReviewNext.click();
    expectPosition(sample, 1);
    sample.nodes.lpReviewNext.click();
    expectPosition(sample, 2);
    const calls = sample.nodes.lpReviewTrack.scrollCalls.length;
    sample.nodes.lpReviewNext.click();
    expect(sample.nodes.lpReviewTrack.scrollCalls).toHaveLength(calls);
    // Direct calls also verify bounds even if disabled UI events are bypassed.
    sample.nodes.lpReviewNext.onclick!();
    expectPosition(sample, 2);
    sample.nodes.lpReviewPrevious.click();
    expectPosition(sample, 1);
    sample.nodes.lpReviewPrevious.click();
    expectPosition(sample, 0);
    sample.nodes.lpReviewPrevious.onclick!();
    expectPosition(sample, 0);
    expect(sample.matchMedia).toHaveBeenCalledWith(
      "(prefers-reduced-motion: reduce)"
    );
  });

  it.each([true, false])(
    "honors reduced-motion preference %s for both navigation directions",
    reducedMotion => {
      const sample = runtime({ reducedMotion });
      sample.api.mount(sample.document, config());
      sample.nodes.lpReviewNext.click();
      expectPosition(sample, 1, reducedMotion ? "auto" : "smooth");
      sample.nodes.lpReviewPrevious.click();
      expectPosition(sample, 0, reducedMotion ? "auto" : "smooth");
    }
  );

  it("supports navigation when matchMedia is absent", () => {
    const sample = runtime({ noMatchMedia: true });
    sample.api.mount(sample.document, config());
    sample.nodes.lpReviewNext.click();
    expectPosition(sample, 1);
  });

  it("tracks native swipe/scroll position without starting another animated scroll", () => {
    const sample = runtime();
    sample.api.mount(sample.document, config());
    const track = sample.nodes.lpReviewTrack;
    for (const [left, index] of [
      [0, 0],
      [159, 0],
      [161, 1],
      [320, 1],
      [640, 2],
      [5000, 2],
      [-1000, 0],
    ]) {
      track.scrollLeft = left;
      track.onscroll!();
      expect(sample.nodes.lpReviewStatus.textContent).toBe(
        `Review ${index + 1} of 3`
      );
      expect(sample.nodes.lpReviewPrevious.disabled).toBe(index === 0);
      expect(sample.nodes.lpReviewNext.disabled).toBe(index === 2);
      expect(track.scrollCalls).toHaveLength(0);
    }
    track.scrollLeft = 320;
    track.onscroll!();
    sample.nodes.lpReviewNext.click();
    expectPosition(sample, 2);
  });
});

describe("Tirzepatide LP optional Google review link", () => {
  it.each([
    null,
    undefined,
    "",
    "not a URL",
    "javascript:unitTestInjected=true",
    "data:text/html,UNIT-TEST",
    "http://www.google.com/maps",
    "/maps",
    "https://example.invalid/unit-test",
    "https://evilgoogle.com/unit-test",
    "https://google.com.example.invalid/unit-test",
    "https://g.page.example.invalid/unit-test",
    "https://maps.app.goo.gl.example.invalid/unit-test",
    "https://google.com@evil.example.invalid/unit-test",
    "https://unit-test@www.google.com/maps",
    "https://unit-test:unit-test@www.google.com/maps",
    { toString: () => "https://www.google.com/maps" },
  ])(
    "hides and removes a stale href for absent or unsafe Google URL %j",
    googleUrl => {
      const sample = runtime();
      sample.nodes.lpGoogleReviews.hidden = false;
      sample.nodes.lpGoogleReviews.href =
        "https://www.google.com/maps?unit-test=stale";
      sample.api.mount(sample.document, config([], googleUrl));
      expect(sample.nodes.lpGoogleReviews.hidden).toBe(true);
      expect(sample.nodes.lpGoogleReviews.href).toBe("");
      expect(sample.forbiddenNetwork).not.toHaveBeenCalled();
    }
  );

  it.each([
    "https://google.com/maps?query=UNIT-TEST",
    "https://www.google.com/maps?query=UNIT-TEST&source=UNIT-TEST",
    "https://maps.google.com/maps?query=UNIT-TEST",
    "https://g.page/r/UNIT-TEST/review",
    "https://maps.app.goo.gl/UNIT-TEST",
  ])(
    "shows only the supplied safe Google URL without inventing a destination: %s",
    googleUrl => {
      const sample = runtime();
      sample.nodes.lpGoogleReviews.textContent = "UNIT-TEST Google review link";
      expect(sample.api.mount(sample.document, config([], googleUrl))).toBe(0);
      expectHidden(sample);
      expect(sample.nodes.lpGoogleReviews.hidden).toBe(false);
      expect(sample.nodes.lpGoogleReviews.href).toBe(new URL(googleUrl).href);
      expect(sample.nodes.lpGoogleReviews.target).toBe("_blank");
      expect(sample.nodes.lpGoogleReviews.rel).toBe("noopener noreferrer");
      expect(sample.nodes.lpGoogleReviews.textContent).toBe(
        "UNIT-TEST Google review link"
      );
      expect(sample.forbiddenNetwork).not.toHaveBeenCalled();
    }
  );

  it("keeps eligible review cards independent from a missing Google link", () => {
    const sample = runtime();
    expect(sample.api.mount(sample.document, config())).toBe(3);
    expect(sample.nodes.lpReviews.hidden).toBe(false);
    expect(sample.nodes.lpGoogleReviews.hidden).toBe(true);
    expect(sample.nodes.lpGoogleReviews.href).toBe("");
  });

  it("removes a previously enabled Google URL when owner config is withdrawn", () => {
    const sample = runtime();
    sample.api.mount(
      sample.document,
      config([], "https://g.page/r/UNIT-TEST/review")
    );
    expect(sample.nodes.lpGoogleReviews.hidden).toBe(false);
    sample.api.mount(sample.document, config([], null));
    expect(sample.nodes.lpGoogleReviews.hidden).toBe(true);
    expect(sample.nodes.lpGoogleReviews.href).toBe("");
  });
});
