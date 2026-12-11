import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { beforeTirzepatideLpPatientReviews } from "./fixtures/tirzepatideLpPatientReviewsDelta";
import { beforeTirzepatideLpFinalCleanup } from "./fixtures/tirzepatideLpFinalCleanupDelta";
import { beforeTirzepatideLpPaidMeta } from "./fixtures/tirzepatideLpPaidMetaDelta";
import { beforeTirzepatideLpDoctorReviews } from "./fixtures/tirzepatideLpDoctorReviewsDelta";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");
const asset = (name: string) => {
  const path = `client/public/assets/${name}`, source = read(path);
  return ["tirzepatide-lp-patient-reviews.js", "tirzepatide-lp-patient-reviews-config.js", "tirzepatide-lp-patient-reviews-config.json", "tirzepatide-lp-patient-reviews.css", "tirzepatide-lp-trust.css"].includes(name) ? beforeTirzepatideLpDoctorReviews(path, source) : source;
};
const componentSource = asset("tirzepatide-lp-patient-reviews.js");
const configSource = asset("tirzepatide-lp-patient-reviews-config.js");
const configJsonSource = asset("tirzepatide-lp-patient-reviews-config.json");
const css = asset("tirzepatide-lp-patient-reviews.css");
const html = beforeTirzepatideLpFinalCleanup(read("client/public/tirzepatide-lp.html"));
const sha = (source: string | Buffer) =>
  createHash("sha256").update(source).digest("hex");
const checkpointSHA256 =
  "96c88965b82e8593eb7d0aab4adc34cc88a583f48738e666a1071b4466ec73e1";
const delta = JSON.parse(
  read("server/fixtures/tirzepatideLpPatientReviewsDelta.json")
) as {
  baselineCheckpoint: string;
  beforeSHA256: string;
  afterSHA256: string;
  patches: Array<{ before: string; after: string }>;
};
// No external QA baseline: the strict inverse must recover the pinned full page.
const baseline = beforeTirzepatideLpPatientReviews(html);
const occurrences = (source: string, fragment: string) =>
  source.split(fragment).length - 1;

interface Photo {
  src: string;
  width: number;
  height: number;
  managedKey?: string;
}
interface Review {
  id: string;
  name: string;
  age: number;
  lossLbs: number;
  months: number;
  program: string;
  quote: string;
  stars: number;
  verified: boolean;
  permission: boolean;
  before: Photo;
  after: Photo;
}
interface ReviewConfig {
  reviews: Review[];
}
interface ReviewsApi {
  // The public validator is used as a predicate, not a strict boolean contract.
  validReview(review: unknown): unknown;
  imageSource(source: unknown): string | null;
  mount(document: TestDocument, config: unknown): number;
}

const supplied = [
  {
    id: "maryam",
    name: "Maryam A.",
    age: 39,
    lossLbs: 21,
    months: 4,
    program: "Post-pregnancy + hormones",
    quote:
      "After my second baby I couldn't lose the weight no matter what I did. Four years of struggling and feeling invisible in my own body. MedMethod found I had insulin resistance and low progesterone — two things my OB never tested for. In 4 months I lost 21 lbs and finally feel like me again.",
    before: {
      src: "/manus-storage/public/tirz-patient-maryam-before-5ef048cf_06e11292.webp",
      width: 696,
      height: 870,
    },
    after: {
      src: "/manus-storage/public/tirz-patient-maryam-after-bf91d4e4_affac90d.webp",
      width: 696,
      height: 870,
    },
  },
  {
    id: "diane",
    name: "Diane M.",
    age: 63,
    lossLbs: 68,
    months: 11,
    program: "GLP-1 + hormone therapy",
    quote:
      "At 63 I thought my best years were behind me. I was 75 lbs overweight, exhausted all the time, and couldn't sleep through the night. My MedMethod doctor ran labs my PCP never ordered and completely changed my protocol. Within a year I lost 68 lbs. I'm hiking and traveling again — things I hadn't done in a decade.",
    before: {
      src: "/manus-storage/public/tirz-patient-diane-before-d5bb98e9_dbd8a2f6.webp",
      width: 340,
      height: 425,
    },
    after: {
      src: "/manus-storage/public/tirz-patient-diane-after-e1c80214_220dba5c.webp",
      width: 340,
      height: 425,
    },
  },
  {
    id: "cassie",
    name: "Cassie R.",
    age: 34,
    lossLbs: 58,
    months: 10,
    program: "Post-pregnancy weight loss",
    quote:
      "After three pregnancies I was 65 lbs over my pre-baby weight and nothing was working. My hormones were a mess postpartum and my regular OB just said 'diet and exercise.' MedMethod actually ran the right labs and got me on a plan. Ten months later I've lost 58 lbs and finally feel like myself again.",
    before: {
      src: "/manus-storage/public/tirz-patient-cassie-before-a1e437e4_3095e629.webp",
      width: 976,
      height: 1220,
    },
    after: {
      src: "/manus-storage/public/tirz-patient-cassie-after-6f98b200_e384fbb2.webp",
      width: 976,
      height: 1220,
    },
  },
].map(review => ({
  ...review,
  stars: 5,
  verified: true,
  permission: true,
  before: {
    ...review.before,
    src: review.before.src.replace(
      "/manus-storage/public/",
      "/api/intake/assets/"
    ),
    managedKey: review.before.src.replace("/manus-storage/", ""),
  },
  after: {
    ...review.after,
    src: review.after.src.replace(
      "/manus-storage/public/",
      "/api/intake/assets/"
    ),
    managedKey: review.after.src.replace("/manus-storage/", ""),
  },
}));

// Clones of owner-supplied records only. Adversarial mutations below are confined
// to this unit test and never written back into the public config or photographs.
const entries = (): Review[] => JSON.parse(JSON.stringify(supplied));
const review = (changes: Record<string, unknown> = {}) => ({
  ...entries()[0],
  ...changes,
});
const config = (reviews: unknown[] = entries()) => ({ reviews });

class TestElement {
  readonly attributes = new Map<string, string>();
  children: TestElement[] = [];
  parent: TestElement | null = null;
  className = "";
  hidden = false;
  alt = "";
  loading = "";
  decoding = "";
  width = 0;
  height = 0;
  src = "";
  private content = "";

  constructor(
    readonly tagName: string,
    readonly owner: TestDocument,
    readonly namespaceURI: string | null = null,
    readonly created = true
  ) {}

  get textContent(): string {
    return (
      this.content + this.children.map(child => child.textContent).join("")
    );
  }
  set textContent(value: string) {
    this.children.forEach(child => {
      child.parent = null;
    });
    this.children = [];
    this.content = String(value);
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
  setAttribute(name: string, value: string) {
    if (/^on/i.test(name)) this.owner.forbidden(`event attribute ${name}`);
    this.attributes.set(name, String(value));
  }
  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }
  append(...nodes: TestElement[]) {
    nodes.forEach(node => this.appendChild(node));
  }
  appendChild(node: TestElement) {
    // Check at the first append, even into a detached parent. Checking only the
    // finished tree would miss a transient unmasked node visible to a recorder.
    if (node.created) {
      const masked =
        node.hasAttribute("data-hj-suppress") &&
        node.hasAttribute("data-cs-mask");
      this.owner.attachments.push({ node, masked });
      if (!masked) throw new Error(`Unmasked attachment: ${node.tagName}`);
      if (
        node.tagName === "img" &&
        (node.loading !== "lazy" ||
          node.decoding !== "async" ||
          node.width <= 0 ||
          node.height <= 0 ||
          node.width * 5 !== node.height * 4)
      ) {
        throw new Error(
          "Image loading/dimensions were not ready before attachment"
        );
      }
    }
    if (node.parent) {
      node.parent.children = node.parent.children.filter(
        child => child !== node
      );
    }
    node.parent = this;
    this.children.push(node);
    return node;
  }
  replaceChildren(...nodes: TestElement[]) {
    this.children.forEach(child => {
      child.parent = null;
    });
    this.children = [];
    this.content = "";
    this.append(...nodes);
  }
  addEventListener(): never {
    return this.owner.forbidden("element event listener");
  }
  dispatchEvent(): never {
    return this.owner.forbidden("element event dispatch");
  }
}

class TestDocument {
  readonly nodes: Record<string, TestElement> = {
    lpPatientReviews: new TestElement("section", this, null, false),
    lpPatientReviewGrid: new TestElement("div", this, null, false),
  };
  readonly created: TestElement[] = [];
  readonly attachments: Array<{ node: TestElement; masked: boolean }> = [];
  readonly forbidden = vi.fn((operation: string): never => {
    throw new Error(`Forbidden review side effect: ${operation}`);
  });

  constructor() {
    Object.values(this.nodes).forEach(node => {
      node.setAttribute("data-hj-suppress", "");
      node.setAttribute("data-cs-mask", "");
    });
    this.nodes.lpPatientReviews.hidden = true;
    this.nodes.lpPatientReviews.append(this.nodes.lpPatientReviewGrid);
  }
  getElementById(id: string): TestElement | null {
    return this.nodes[id] ?? null;
  }
  createElement(tag: string) {
    return this.create(tag, null);
  }
  createElementNS(namespace: string, tag: string) {
    return this.create(tag, namespace);
  }
  private create(tag: string, namespace: string | null) {
    const node = new TestElement(tag, this, namespace);
    this.created.push(node);
    // Also forbid handler assignment, not just addEventListener/attributes.
    ["onclick", "onload", "onerror", "onscroll"].forEach(name => {
      Object.defineProperty(node, name, {
        set: () => this.forbidden(`event property ${name}`),
      });
    });
    return node;
  }
  get cookie(): never {
    return this.forbidden("cookie read");
  }
  set cookie(_value: string) {
    this.forbidden("cookie write");
  }
  addEventListener(): never {
    return this.forbidden("document event listener");
  }
  dispatchEvent(): never {
    return this.forbidden("document event dispatch");
  }
}

function runtime(
  options: {
    autoMount?: boolean;
    productionConfig?: boolean;
    failure?: "network" | "http" | "json" | "shape";
  } = {}
) {
  const document = new TestDocument();
  const window: {
    document?: TestDocument;
    MmdTirzepatideLpPatientReviews?: ReviewsApi;
    MmdTirzepatideLpPatientReviewsConfig?: ReviewConfig;
    MmdTirzepatideLpPatientReviewsReady?: Promise<ReviewConfig | null>;
    unitTestInjected: boolean;
  } = { unitTestInjected: false };
  if (options.autoMount) window.document = document;
  let bootstrapping = false;
  const publicFetch = vi.fn((_url: string, _options: unknown) => {
    if (options.failure === "network")
      return Promise.reject(new Error("UNIT-TEST offline"));
    return Promise.resolve({
      ok: options.failure !== "http",
      json: () =>
        options.failure === "json"
          ? Promise.reject(new Error("UNIT-TEST invalid JSON"))
          : Promise.resolve(
              options.failure === "shape"
                ? { reviews: null }
                : JSON.parse(configJsonSource)
            ),
    });
  });
  const sandbox: Record<string, unknown> = { window };
  for (const target of [window, sandbox]) {
    Object.defineProperty(target, "fetch", {
      get: () =>
        bootstrapping ? publicFetch : document.forbidden("renderer fetch"),
    });
    for (const name of [
      "XMLHttpRequest",
      "WebSocket",
      "EventSource",
      "Image",
      "navigator",
      "localStorage",
      "sessionStorage",
      "indexedDB",
      "caches",
      "analytics",
      "dataLayer",
      "hj",
      "clarity",
      "_uxa",
      "gtag",
      "fbq",
      "addEventListener",
      "dispatchEvent",
      "CustomEvent",
      "Event",
      "setTimeout",
      "setInterval",
      "requestAnimationFrame",
    ]) {
      Object.defineProperty(target, name, {
        get: () => document.forbidden(name),
      });
    }
  }
  const context = createContext(sandbox);
  if (options.productionConfig) {
    bootstrapping = true;
    runInContext(configSource, context);
    bootstrapping = false;
  }
  runInContext(componentSource, context);
  return {
    api: window.MmdTirzepatideLpPatientReviews!,
    get actual() {
      return window.MmdTirzepatideLpPatientReviewsConfig;
    },
    ready: window.MmdTirzepatideLpPatientReviewsReady ?? Promise.resolve(null),
    publicFetch,
    document,
    section: document.nodes.lpPatientReviews,
    grid: document.nodes.lpPatientReviewGrid,
    window,
    context,
  };
}
const all = (node: TestElement): TestElement[] => [
  node,
  ...node.children.flatMap(all),
];
const byTag = (node: TestElement, tag: string) =>
  all(node).filter(child => child.tagName === tag);
const byClass = (node: TestElement, cls: string) =>
  all(node).filter(child => child.className.split(/\s+/).includes(cls));
const one = (node: TestElement, cls: string) => {
  const matches = byClass(node, cls);
  expect(matches, cls).toHaveLength(1);
  return matches[0];
};
const expectEmpty = (sample: ReturnType<typeof runtime>) => {
  expect(sample.section.hidden).toBe(true);
  expect(sample.grid.children).toHaveLength(0);
};

function section(source: string, opening: string) {
  const start = source.indexOf(opening);
  if (start < 0) throw new Error(`Missing section ${opening}`);
  let depth = 0;
  for (const match of source.slice(start).matchAll(/<(\/?)section\b[^>]*>/g)) {
    depth += match[1] ? -1 : 1;
    if (depth === 0) {
      const end = start + match.index! + match[0].length;
      return { start, end, markup: source.slice(start, end) };
    }
  }
  throw new Error(`Unclosed section ${opening}`);
}
const reviewSection = () => section(html, '<section id="lpPatientReviews"');
const inlineScripts = (source: string) =>
  [...source.matchAll(/<script\b([^>]*)>[\s\S]*?<\/script>/gi)]
    .filter(match => !/\bsrc\s*=/.test(match[1]))
    .map(match => match[0]);
const externalScripts = (source: string) =>
  [...source.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/g)].map(
    match => ({ markup: match[0], src: match[1] })
  );

// Do not unfreeze or include the historical Tirzepatide LP page/phase-1 UX suites
// in this focused invocation. Their existing exclusion is a parent concern.
describe("Tirzepatide LP supplied patient review config", () => {
  it.each(supplied)(
    "pins the exact supplied record for $name",
    async expected => {
      const sample = runtime({ productionConfig: true });
      await sample.ready;
      expect(sample.actual?.reviews).toHaveLength(3);
      const actual = sample.actual!.reviews.find(
        value => value.id === expected.id
      );
      expect(actual).toEqual(expected);
      expect(sample.api.validReview(actual)).toBeTruthy();
    }
  );

  it("deep-freezes the config, list, records and both photo descriptors", async () => {
    const sample = runtime({ productionConfig: true });
    await sample.ready;
    const actual = sample.actual!;
    expect(Object.keys(actual)).toEqual(["reviews"]);
    expect(actual.reviews.map(value => value.id)).toEqual([
      "maryam",
      "diane",
      "cassie",
    ]);
    for (const value of [
      actual,
      actual.reviews,
      ...actual.reviews.flatMap(value => [value, value.before, value.after]),
    ])
      expect(Object.isFrozen(value)).toBe(true);
    const before = JSON.stringify(actual);
    expect(Reflect.set(actual.reviews[0], "quote", "UNIT-TEST mutation")).toBe(
      false
    );
    expect(
      Reflect.set(
        actual.reviews[0].before,
        "src",
        "/manus-storage/mutation.jpg"
      )
    ).toBe(false);
    expect(Reflect.set(actual.reviews, "3", actual.reviews[0])).toBe(false);
    expect(JSON.stringify(actual)).toBe(before);
  });

  it("exposes a frozen predicate/mount API and also loads through globalThis", async () => {
    const sample = runtime();
    expect(Object.keys(sample.api).sort()).toEqual([
      "imageSource",
      "mount",
      "validReview",
    ]);
    expect(Object.isFrozen(sample.api)).toBe(true);
    const context = createContext({
      fetch: vi.fn(() =>
        Promise.resolve({
          ok: true,
          json: () => Promise.resolve(JSON.parse(configJsonSource)),
        })
      ),
    });
    runInContext(configSource, context);
    runInContext(componentSource, context);
    await context.MmdTirzepatideLpPatientReviewsReady;
    const fallback = context.MmdTirzepatideLpPatientReviews as ReviewsApi;
    expect(Object.isFrozen(fallback)).toBe(true);
    expect(fallback.validReview(entries()[0])).toBeTruthy();
    expect(context.MmdTirzepatideLpPatientReviewsConfig.reviews).toEqual(
      supplied
    );
  });

  it("auto-mounts the supplied config but stays hidden when it is not loaded", async () => {
    const ready = runtime({ productionConfig: true, autoMount: true });
    expectEmpty(ready);
    expect(ready.document.created).toHaveLength(0);
    await ready.ready;
    expect(ready.section.hidden).toBe(false);
    expect(ready.grid.children).toHaveLength(3);
    const absent = runtime({ autoMount: true });
    expectEmpty(absent);
    expect(absent.document.created).toHaveLength(0);
  });

  it("bootstraps once from the single JSON source using an identifier-free local GET", async () => {
    const sample = runtime({ productionConfig: true, autoMount: true });
    const actual = await sample.ready;
    expect(actual).toEqual(JSON.parse(configJsonSource));
    expect(sample.publicFetch).toHaveBeenCalledTimes(1);
    expect(sample.publicFetch).toHaveBeenCalledWith(
      `/assets/tirzepatide-lp-patient-reviews-config.json?v=${sha(configJsonSource).slice(0, 8)}`,
      { credentials: "omit" }
    );
    sample.api.mount(sample.document, actual);
    expect(sample.publicFetch).toHaveBeenCalledTimes(1);
    expect(sample.document.forbidden).not.toHaveBeenCalled();
    for (const value of actual!.reviews) {
      for (const photo of [value.before, value.after]) {
        expect(photo.src).toBe(
          `/api/intake/assets/${photo.managedKey!.replace(/^public\//, "")}`
        );
      }
    }
    expect(
      sample.document.created.every(
        node =>
          ![...node.attributes.values()].some(value =>
            value.includes("public/tirz-patient-")
          )
      )
    ).toBe(true);
  });

  it("resolves null and creates no cards for network, HTTP, JSON or config-shape failure", async () => {
    for (const failure of ["network", "http", "json", "shape"] as const) {
      const sample = runtime({
        autoMount: true,
        productionConfig: true,
        failure,
      });
      expect(await sample.ready, failure).toBeNull();
      expect(sample.actual, failure).toBeUndefined();
      expectEmpty(sample);
      expect(sample.document.created, failure).toHaveLength(0);
      expect(sample.publicFetch, failure).toHaveBeenCalledTimes(1);
      expect(sample.document.forbidden, failure).not.toHaveBeenCalled();
    }
  });
});

describe("Tirzepatide LP patient review literal and masked DOM rendering", () => {
  it("renders the exact quotations, names, ages, program and loss/month labels", () => {
    const sample = runtime();
    const values = entries();
    expect(sample.api.mount(sample.document, config(values))).toBe(3);
    expect(sample.section.hidden).toBe(false);
    values.forEach((value, index) => {
      const card = sample.grid.children[index];
      expect(card.tagName).toBe("article");
      expect(card.className).toBe("pr-card");
      expect(card.getAttribute("aria-label")).toBe(
        `Patient review from ${value.name}`
      );
      expect(one(card, "pr-quote").textContent).toBe(value.quote);
      expect(one(card, "pr-quote").children).toHaveLength(0);
      const who = one(card, "pr-who");
      expect(byTag(who, "b")[0].textContent).toBe(value.name);
      expect(byTag(who, "span")[0].textContent).toBe(`Age ${value.age}`);
      expect(one(card, "pr-avatar").textContent).toBe(value.name.charAt(0));
      expect(one(card, "pr-tag").textContent).toBe(value.program);
      const result = one(card, "pr-result");
      expect(result.children.map(child => child.textContent)).toEqual([
        `−${value.lossLbs}`,
        "lbs",
        `in ${value.months} months`,
      ]);
      expect(byTag(card, "figcaption").map(child => child.textContent)).toEqual(
        ["Before", "After"]
      );
    });
  });

  it("gives all six images lazy/async loading, exact sources, alt text and 4:5 dimensions", () => {
    const sample = runtime();
    sample.api.mount(sample.document, config());
    expect(byTag(sample.grid, "img")).toHaveLength(6);
    entries().forEach((value, index) => {
      const images = byTag(sample.grid.children[index], "img");
      expect(images).toHaveLength(2);
      (["before", "after"] as const).forEach((kind, photoIndex) => {
        const image = images[photoIndex];
        expect(image.src).toBe(value[kind].src);
        expect(image.alt).toBe(`${value.name} — ${kind}`);
        expect(image.loading).toBe("lazy");
        expect(image.decoding).toBe("async");
        expect([image.width, image.height]).toEqual([
          value[kind].width,
          value[kind].height,
        ]);
        expect(image.width * 5).toBe(image.height * 4);
      });
    });
  });

  it("masks EVERY HTML/SVG node before its first attachment, including paths and labels", () => {
    const sample = runtime();
    sample.api.mount(sample.document, config());
    const attached = new Set(
      sample.document.attachments.map(value => value.node)
    );
    expect(sample.document.created.length).toBeGreaterThan(0);
    expect(attached.size).toBe(sample.document.created.length);
    for (const node of sample.document.created) {
      expect(node.hasAttribute("data-hj-suppress"), node.tagName).toBe(true);
      expect(node.hasAttribute("data-cs-mask"), node.tagName).toBe(true);
      expect(attached.has(node), node.tagName).toBe(true);
    }
    expect(sample.document.attachments.every(value => value.masked)).toBe(true);
    const svgNodes = sample.document.created.filter(node => node.namespaceURI);
    expect(svgNodes.filter(node => node.tagName === "svg")).toHaveLength(3);
    expect(svgNodes.filter(node => node.tagName === "path")).toHaveLength(6);
    expect(
      svgNodes.every(node => node.namespaceURI === "http://www.w3.org/2000/svg")
    ).toBe(true);
  });

  it("labels five stars and verification accessibly without interactive controls", () => {
    const sample = runtime();
    sample.api.mount(sample.document, config());
    for (const card of sample.grid.children) {
      const stars = one(card, "pr-stars");
      expect(stars.textContent).toBe("★★★★★");
      expect(stars.getAttribute("role")).toBe("img");
      expect(stars.getAttribute("aria-label")).toBe("5 out of 5 stars");
      const verified = one(card, "pr-verified");
      expect(verified.textContent).toBe("Verified patient");
      expect(byTag(verified, "svg")[0].getAttribute("aria-hidden")).toBe(
        "true"
      );
      expect(one(card, "pr-avatar").getAttribute("aria-hidden")).toBe("true");
    }
    expect(
      sample.document.created.some(node =>
        ["a", "button", "input", "form", "iframe", "script"].includes(
          node.tagName
        )
      )
    ).toBe(false);
  });

  it("keeps arbitrary name, quotation and program markup as literal text", () => {
    const sample = runtime();
    const value = review({
      name: '<img onerror="unitTestInjected=true"> & Name',
      quote:
        '<script>unitTestInjected=true</script> <svg onload="unitTestInjected=true"> & "literal"',
      program: '<b onclick="unitTestInjected=true">UNIT-TEST</b>',
    });
    expect(sample.api.validReview(value)).toBeTruthy();
    expect(sample.api.mount(sample.document, config([value]))).toBe(1);
    const card = sample.grid.children[0];
    expect(one(card, "pr-quote").textContent).toBe(value.quote);
    expect(one(card, "pr-quote").children).toHaveLength(0);
    expect(byTag(one(card, "pr-who"), "b")[0].textContent).toBe(value.name);
    expect(one(card, "pr-tag").textContent).toBe(value.program);
    expect(byTag(card, "img")).toHaveLength(2);
    expect(byTag(card, "script")).toHaveLength(0);
    expect(byTag(card, "svg")).toHaveLength(1);
    expect(sample.window.unitTestInjected).toBe(false);
    expect(sample.document.forbidden).not.toHaveBeenCalled();
  });

  it("does not access analytics, providers, fetch, storage, cookies or events on any mount path", async () => {
    const sample = runtime({ autoMount: true, productionConfig: true });
    await sample.ready;
    sample.api.mount(sample.document, config());
    sample.api.mount(sample.document, null);
    sample.api.mount(sample.document, config([review({ permission: false })]));
    expect(sample.document.forbidden).not.toHaveBeenCalled();
    // Strip comments so the explanatory header itself is not a false positive.
    const executable = componentSource.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(executable).not.toMatch(
      /\b(?:fetch|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB|cookie|analytics|dataLayer|gtag|fbq|dispatchEvent|addEventListener|CustomEvent|initializePayment|NetValve)\b|\.(?:onclick|onload|onerror)\s*=/i
    );
  });
});

describe("Tirzepatide LP patient review eligibility and config-only changes", () => {
  it("fails closed for missing/invalid config and clears stale cards", () => {
    for (const value of [
      undefined,
      null,
      {},
      { reviews: null },
      { reviews: {} },
      { reviews: "invalid" },
      { reviews: [] },
    ]) {
      const sample = runtime();
      sample.api.mount(sample.document, config());
      const created = sample.document.created.length;
      expect(sample.api.mount(sample.document, value)).toBe(0);
      expectEmpty(sample);
      expect(sample.document.created).toHaveLength(created);
    }
  });

  it("returns safely without creating nodes when either mount target is missing", () => {
    for (const id of ["lpPatientReviews", "lpPatientReviewGrid"]) {
      const sample = runtime();
      delete sample.document.nodes[id];
      expect(sample.api.mount(sample.document, config())).toBe(0);
      expect(sample.document.created).toHaveLength(0);
    }
  });

  it("rejects malformed records, IDs, text and out-of-range numeric fields", () => {
    const invalid: unknown[] = [
      null,
      undefined,
      "invalid",
      {},
      ...["", " ", "has space", "UPPER", "<b>", "a".repeat(81)].map(id =>
        review({ id })
      ),
      ...["", " ", 7, "a".repeat(81)].map(name => review({ name })),
      ...["", " ", null, "a".repeat(3001)].map(quote => review({ quote })),
      ...["", " ", {}, "a".repeat(121)].map(program => review({ program })),
      ...[17, 121, 39.5, "39", NaN, Infinity].map(age => review({ age })),
      ...[0, -1, 1000, 1.5, "21"].map(lossLbs => review({ lossLbs })),
      ...[0, -1, 121, 1.5, "4"].map(months => review({ months })),
      ...[0, 4, "5", null].map(stars => review({ stars })),
    ];
    const sample = runtime();
    for (const value of invalid) {
      expect(sample.api.validReview(value), JSON.stringify(value)).toBeFalsy();
      expect(sample.api.mount(sample.document, config([value]))).toBe(0);
      expectEmpty(sample);
    }
    expect(sample.document.created).toHaveLength(0);
  });

  it("requires literal true for sharing permission and verified-patient status", () => {
    const sample = runtime();
    for (const field of ["permission", "verified"]) {
      for (const flag of [false, undefined, null, "true", 1]) {
        const value = review({ [field]: flag });
        expect(
          sample.api.validReview(value),
          `${field}: ${String(flag)}`
        ).toBeFalsy();
        expect(sample.api.mount(sample.document, config([value]))).toBe(0);
        expectEmpty(sample);
      }
    }
    expect(sample.document.created).toHaveLength(0);
  });

  it("rejects missing photos and nonpositive, fractional or non-4:5 dimensions on either side", () => {
    const sample = runtime();
    for (const kind of ["before", "after"]) {
      const invalidPhotos: unknown[] = [
        null,
        undefined,
        {},
        { src: entries()[0].before.src },
        ...[
          [0, 5],
          [4, 0],
          [-4, -5],
          [4, 4],
          [4.8, 6],
          ["4", 5],
          [4, Infinity],
        ].map(([width, height]) => ({
          src: entries()[0].before.src,
          width,
          height,
        })),
      ];
      for (const photo of invalidPhotos) {
        const value = review({ [kind]: photo });
        expect(
          sample.api.validReview(value),
          `${kind}: ${JSON.stringify(photo)}`
        ).toBeFalsy();
        expect(sample.api.mount(sample.document, config([value]))).toBe(0);
        expectEmpty(sample);
      }
    }
    expect(sample.document.created).toHaveLength(0);
  });

  it("accepts only the narrowly scoped local patient-photo WebP API paths without rewriting them", () => {
    const sample = runtime();
    for (const src of [
      "/api/intake/assets/tirz-patient-a.webp",
      "/api/intake/assets/tirz-patient-photo_1-2.webp",
      ...entries().flatMap(value => [value.before.src, value.after.src]),
    ]) {
      expect(sample.api.imageSource(src)).toBe(src);
      expect(
        sample.api.validReview(review({ before: { src, width: 4, height: 5 } }))
      ).toBeTruthy();
    }
  });

  it("rejects malformed, remote, executable and non-allowlisted photo URLs before attachment", () => {
    const sample = runtime();
    const invalid: unknown[] = [
      null,
      undefined,
      {},
      "",
      "not a URL",
      "https://example.invalid/photo.webp",
      "http://example.invalid/photo.jpg",
      "//example.invalid/photo.png",
      "javascript:unitTestInjected=true",
      "data:image/png;base64,AAAA",
      "/assets/photo.webp",
      "/manus-storage/public/photo.webp",
      "/api/intake/assets/tirz-patient-photo.png",
      "/api/intake/assets/tirz-patient-photo.jpg",
      "/api/intake/assets/tirz-patient-photo.jpeg",
      "/api/intake/assets/tirz-patient-photo.svg",
      "/api/intake/assets/tirz-patient-photo.WEBP",
      "/api/intake/assets/tirz-patient-PHOTO.webp",
      "/api/intake/assets/photo.webp",
      "/api/intake/assets/tirz-patient-.webp",
      "/api/intake/assets/tirz-patient-photo/extra.webp",
      "/api/intake/assets/tirz-patient-../photo.webp",
      "/api/intake/assets/tirz-patient-%2e%2e.webp",
      "/api/intake/assets/tirz-patient-photo.webp?tracking=1",
      "/api/intake/assets/tirz-patient-photo.webp#fragment",
      "/api/intake/assets/tirz-patient-photo.webp\n",
      "/api/intake/assets/tirz-patient-photo name.webp",
      "/api/intake/assets/tirz-patient-photo\\name.webp",
      '/api/intake/assets/tirz-patient-photo" onerror="x.webp',
      `/api/intake/assets/tirz-patient-${"a".repeat(2050)}.webp`,
      "/manus-storage/photo.svg",
      "/manus-storage/photo.gif",
      "/manus-storage/photo.jpeg",
      "/manus-storage/photo.WEBP",
      "/manus-storage/../photo.webp",
      "/manus-storage/a/../../photo.png",
      "/manus-storage/%2e%2e/photo.jpg",
      "/manus-storage/photo.webp?tracking=1",
      "/manus-storage/photo.jpg#fragment",
      '/manus-storage/photo" onerror="x.jpg',
      "/manus-storage/photo name.png",
      "/manus-storage/a\\photo.jpg",
      "/manus-storage/photo\n.jpg",
      `/manus-storage/${"a".repeat(2050)}.webp`,
    ];
    for (const src of invalid) {
      expect(sample.api.imageSource(src), `source: ${String(src)}`).toBeNull();
      for (const kind of ["before", "after"]) {
        const value = review({ [kind]: { src, width: 4, height: 5 } });
        expect(
          sample.api.validReview(value),
          `${kind}: ${String(src)}`
        ).toBeFalsy();
        expect(sample.api.mount(sample.document, config([value]))).toBe(0);
        expectEmpty(sample);
      }
    }
    expect(sample.document.created).toHaveLength(0);
  });

  it("deduplicates review IDs without collapsing distinct supplied patients", () => {
    const sample = runtime();
    const [maryam, diane, cassie] = entries();
    const duplicate = {
      ...maryam,
      quote: "UNIT-TEST duplicate ID must not replace the supplied quote",
    };
    expect(
      sample.api.mount(
        sample.document,
        config([maryam, duplicate, diane, cassie, diane])
      )
    ).toBe(3);
    expect(
      sample.grid.children.map(card => one(card, "pr-quote").textContent)
    ).toEqual([maryam.quote, diane.quote, cassie.quote]);
    expect(
      sample.document.created.every(node => !node.hasAttribute("id"))
    ).toBe(true);
  });

  it("remounts and reruns the script without duplicate cards or modifying the config", async () => {
    const sample = runtime({ autoMount: true, productionConfig: true });
    await sample.ready;
    const before = JSON.stringify(sample.actual);
    const oldCards = [...sample.grid.children];
    expect(sample.api.mount(sample.document, sample.actual)).toBe(3);
    expect(sample.grid.children).toHaveLength(3);
    expect(oldCards.every(card => card.parent === null)).toBe(true);
    runInContext(componentSource, sample.context);
    await sample.ready;
    expect(sample.grid.children).toHaveLength(3);
    expect(byTag(sample.grid, "img")).toHaveLength(6);
    expect(JSON.stringify(sample.actual)).toBe(before);
  });

  it("hides and removes all old records when sharing permission is withdrawn", () => {
    const sample = runtime();
    sample.api.mount(sample.document, config());
    const withdrawn = entries().map(value => ({ ...value, permission: false }));
    expect(sample.api.mount(sample.document, config(withdrawn))).toBe(0);
    expectEmpty(sample);
    expect(sample.grid.textContent).toBe("");
  });

  it("bounds candidate processing to the first 100 entries", () => {
    const sample = runtime();
    const [maryam, diane, cassie] = entries();
    const candidates = [
      ...Array.from({ length: 99 }, () => maryam),
      diane,
      cassie,
    ];
    expect(sample.api.mount(sample.document, config(candidates))).toBe(2);
    expect(
      sample.grid.children.map(card => one(card, "pr-quote").textContent)
    ).toEqual([maryam.quote, diane.quote]);
  });

  it("supports swapping and adding actual supplied patients through config alone", () => {
    const sample = runtime();
    const [maryam, diane, cassie] = entries();
    expect(sample.api.mount(sample.document, config([maryam, diane]))).toBe(2);
    expect(sample.api.mount(sample.document, config([cassie, diane]))).toBe(2);
    expect(one(sample.grid.children[0], "pr-quote").textContent).toBe(
      cassie.quote
    );
    expect(byTag(sample.grid.children[0], "img")[0].src).toBe(
      cassie.before.src
    );
    expect(
      sample.api.mount(sample.document, config([cassie, diane, maryam]))
    ).toBe(3);
    expect(
      sample.grid.children.map(card => one(card, "pr-tag").textContent)
    ).toEqual([cassie.program, diane.program, maryam.program]);
    expect(sample.document.forbidden).not.toHaveBeenCalled();
  });

  it("filters invalid candidates while preserving valid supplied records and order", () => {
    const sample = runtime();
    const [maryam, diane, cassie] = entries();
    expect(
      sample.api.mount(
        sample.document,
        config([
          null,
          review({ permission: false }),
          cassie,
          {},
          maryam,
          review({ after: null }),
          diane,
        ])
      )
    ).toBe(3);
    expect(
      sample.grid.children.map(card => one(card, "pr-quote").textContent)
    ).toEqual([cassie.quote, maryam.quote, diane.quote]);
  });
});

describe("Tirzepatide LP patient reviews exact insertion-only checkpoint", () => {
  it("pins the whole baseline document and accepts only exact before/after documents", () => {
    expect(delta.baselineCheckpoint).toBe(
      "5f47854297084ecee7e11dd34bb088db33c50628"
    );
    expect(delta.beforeSHA256).toBe(checkpointSHA256);
    expect(sha(baseline)).toBe(checkpointSHA256);
    expect(sha(html)).toBe(delta.afterSHA256);
    expect(beforeTirzepatideLpPatientReviews(baseline)).toBe(baseline);
    expect(
      beforeTirzepatideLpPatientReviews(beforeTirzepatideLpPatientReviews(html))
    ).toBe(baseline);
  });

  it("round-trips exactly three unique insertions with no removals or unrelated byte edits", () => {
    expect(delta.patches).toHaveLength(3);
    expect(delta.patches.map(patch => patch.before)).toEqual([
      "  </head>",
      "      <!-- Marquee -->",
      '    <script src="/assets/tirzepatide-lp-reviews-config.js?v=ca1837e4" defer></script>',
    ]);
    let forward = baseline;
    for (const [index, patch] of delta.patches.entries()) {
      expect(
        occurrences(patch.after, patch.before),
        `retained anchor ${index}`
      ).toBe(1);
      expect(
        patch.after.endsWith(patch.before),
        `insertion only ${index}`
      ).toBe(true);
      expect(
        occurrences(forward, patch.before),
        `forward anchor ${index}`
      ).toBe(1);
      forward = forward.replace(patch.before, patch.after);
    }
    expect(sha(forward)).toBe(sha(html));
    expect(forward === html).toBe(true);
    let reverse = html;
    for (const [index, patch] of [...delta.patches].reverse().entries()) {
      expect(occurrences(reverse, patch.after), `inverse anchor ${index}`).toBe(
        1
      );
      reverse = reverse.replace(patch.after, patch.before);
    }
    expect(sha(reverse)).toBe(checkpointSHA256);
    expect(reverse === baseline).toBe(true);
  });

  it("keeps EVERY original inline script and style block byte-identical", () => {
    const currentScripts = inlineScripts(html);
    const originalScripts = inlineScripts(baseline);
    expect(originalScripts).toHaveLength(3);
    expect(currentScripts).toEqual(originalScripts);
    const styles = (source: string) =>
      source.match(/<style\b[^>]*>[\s\S]*?<\/style>/gi) ?? [];
    expect(styles(baseline)).toHaveLength(1);
    expect(styles(html).map(sha)).toEqual(styles(baseline).map(sha));
    expect(
      styles(html).every((value, index) => value === styles(baseline)[index])
    ).toBe(true);
  });

  it("adds only the two deferred review scripts and scoped stylesheet/font links", () => {
    const original = externalScripts(baseline);
    const current = externalScripts(html);
    const added = current.filter(
      value => !original.some(old => old.src === value.src)
    );
    expect(added.map(value => value.src.split("?")[0])).toEqual([
      "/assets/tirzepatide-lp-patient-reviews-config.js",
      "/assets/tirzepatide-lp-patient-reviews.js",
    ]);
    expect(added.every(value => /\sdefer(?:\s|>)/.test(value.markup))).toBe(
      true
    );
    expect(current.filter(value => !added.includes(value))).toEqual(original);
    const links = (source: string) => source.match(/<link\b[^>]*>/g) ?? [];
    const newLinks = links(html).filter(
      value => !links(baseline).includes(value)
    );
    expect(newLinks).toHaveLength(2);
    expect(newLinks[0]).toContain(
      "https://fonts.googleapis.com/css2?family=Fraunces:"
    );
    expect(newLinks[0]).toContain("family=Inter:");
    expect(newLinks[1]).toMatch(
      /href="\/assets\/tirzepatide-lp-patient-reviews\.css\?v=[a-f0-9]+"/
    );
    expect(links(html).filter(value => !newLinks.includes(value))).toEqual(
      links(baseline)
    );
    for (const script of added) {
      const name = script.src.split("?")[0].split("/").at(-1)!;
      expect(script.src.split("?v=")[1]).toBe(sha(asset(name)).slice(0, 8));
    }
    expect(newLinks[1]).toContain(`?v=${sha(css).slice(0, 8)}"`);
  });

  it("places reviews immediately after the complete hero, before marquee and Science", () => {
    const hero = section(html, '<section class="hero">');
    const reviews = reviewSection();
    const marquee = html.indexOf("<!-- Marquee -->");
    const science = section(html, '<section class="science">');
    expect(
      html
        .slice(hero.end, reviews.start)
        .replace(/<!--[\s\S]*?-->/g, "")
        .trim()
    ).toBe("");
    expect(html.slice(reviews.end, marquee).trim()).toBe("");
    expect(hero.end).toBeLessThan(reviews.start);
    expect(reviews.end).toBeLessThan(marquee);
    expect(marquee).toBeLessThan(science.start);
    expect(reviews.markup).not.toMatch(
      /<(?:script|form|input|button|iframe)\b/i
    );
    const ids = [
      ...html.matchAll(
        /<[^>]+\bid="(lpPatientReviews|lpPatientReviewsHeading|lpPatientReviewGrid)"/g
      ),
    ].map(match => match[1]);
    expect(ids.sort()).toEqual([
      "lpPatientReviewGrid",
      "lpPatientReviews",
      "lpPatientReviewsHeading",
    ]);
  });

  it("masks every static section node and includes the exact results/permission disclaimer", () => {
    const markup = reviewSection().markup;
    const openingTags = [...markup.matchAll(/<[a-z][\w-]*\b[^>]*>/gi)].map(
      match => match[0]
    );
    expect(openingTags.length).toBeGreaterThan(0);
    for (const tag of openingTags) {
      expect(tag, tag).toMatch(/\sdata-hj-suppress(?:\s|>)/);
      expect(tag, tag).toMatch(/\sdata-cs-mask(?:\s|>)/);
    }
    expect(openingTags[0]).toContain(
      'aria-labelledby="lpPatientReviewsHeading"'
    );
    expect(openingTags[0]).toMatch(/\shidden(?:\s|>)/);
    expect(markup).toContain(
      '<div id="lpPatientReviewGrid" class="pr-grid" data-hj-suppress data-cs-mask></div>'
    );
    expect(markup).toContain(
      "Individual results vary and are not typical. Results shown reflect each patient's personalized plan, which may include medication, hormone therapy, nutrition and lifestyle changes. Compounded medications are not FDA-approved. Shared with patient permission."
    );
  });

  it("uses a section-scoped three-column desktop and one-column mobile grid with 4:5 photos", () => {
    expect(css).toMatch(
      /#lpPatientReviews \.pr-grid\{[^}]*display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/
    );
    expect(css).toMatch(
      /@media\(max-width:900px\)\{[\s\S]*?#lpPatientReviews \.pr-grid\{grid-template-columns:1fr;/
    );
    expect(css).toMatch(/#lpPatientReviews figure\{[^}]*aspect-ratio:4\/5;/);
    expect(css).toMatch(/#lpPatientReviews figure img\{[^}]*object-fit:cover;/);
    const selectors = [
      ...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{/g),
    ]
      .map(match => match[1].trim())
      .filter(value => !value.startsWith("@media"));
    expect(selectors.length).toBeGreaterThan(0);
    for (const selector of selectors) {
      expect(
        selector
          .split(",")
          .every(value => value.trim().startsWith("#lpPatientReviews")),
        selector
      ).toBe(true);
    }
    expect(css).not.toMatch(/@import|url\(|(?:^|\})\s*(?:body|html|:root)\b/i);
  });

  it("leaves the old empty review config and hidden review/certification slots intact", () => {
    const context = createContext({ window: {} });
    runInContext(asset("tirzepatide-lp-reviews-config.js"), context);
    expect(
      runInContext(
        "JSON.stringify(window.MmdTirzepatideLpReviewsConfig)",
        context
      )
    ).toBe(JSON.stringify({ reviews: [], googleReviewsUrl: null }));
    expect(
      runInContext(
        "Object.isFrozen(window.MmdTirzepatideLpReviewsConfig) && Object.isFrozen(window.MmdTirzepatideLpReviewsConfig.reviews)",
        context
      )
    ).toBe(true);
    for (const id of [
      "lpReviews",
      "lpGoogleReviews",
      "lpLegitScriptPricing",
      "lpLegitScriptFooter",
    ]) {
      const pattern = new RegExp(`<[^>]+\\bid="${id}"[^>]*>`);
      const original = baseline.match(pattern)?.[0];
      expect(original, id).toBeDefined();
      expect(html.match(pattern)?.[0], id).toBe(original);
      expect(original, id).toMatch(/\shidden(?:\s|>)/);
    }
    expect(html.match(/<[^>]+\bid="lpGoogleReviews"[^>]*>/)?.[0]).not.toMatch(
      /\bhref=/
    );
  });

  it("keeps every pre-existing LP asset byte-identical to checkpoint 5f478542", () => {
    // Repository checkpoint hashes, not a mutable external fixture or git call
    // at test runtime. This list covers every local asset hook on the old page.
    const protectedAssets: Record<string, string> = {
      "tirzepatide-lp-hotjar-test.js":
        "7902a36ecdf1f6464441e51f5becf67b4d575265ef32684212a34ea75fdb0a57",
      "tirzepatide-lp-neutral-events.js":
        "94ceb67955cb03527b945f2466f3455a50694e548beabb9c170dd75d945dfba0",
      "tirzepatide-lp-phase1-graphics.css":
        "5b798f4774465efd7610c44d1cd7a3bbea2cd0b37d5d1dd84ab85d89dc7f8b5f",
      "tirzepatide-lp-phase1-graphics.js":
        "db8d77e433aa47059db30d48b8f6086f69b84016fa160a3bc0841edb9832a749",
      "tirzepatide-lp-reviews-config.js":
        "ca1837e404a2614dfca850279f69a8da242c6be6366bd962bdc1313556f10f4d",
      "tirzepatide-lp-reviews.js":
        "d09aa2e927064b5d521d961ac12f0c8d02b11ed05c74a953f19a04af028a5380",
      "tirzepatide-lp-transport.js":
        "96506969d4b07467c75466698dd13c4b181d1e99ec5dc2da7566de657d78ee7d",
      "tirzepatide-lp-trust.css":
        "2e1a4bf7e3953fefc1c30131cdb929adbbeaae580122ba2a8e23da49d141da0e",
    };
    const originalHooks = [
      ...baseline.matchAll(/(?:src|href)="\/assets\/([^"?#]+)/g),
    ].map(match => match[1]);
    expect([...new Set(originalHooks)].sort()).toEqual(
      Object.keys(protectedAssets).sort()
    );
    for (const [name, expected] of Object.entries(protectedAssets)) {
      expect(
        sha(name === "tirzepatide-lp-transport.js" ? beforeTirzepatideLpPaidMeta("client/public/assets/" + name, asset(name)) : asset(name)),
        name
      ).toBe(expected);
    }
  });

  it.each([
    [
      "tampered section",
      (source: string) =>
        source.replace("Real patients · Real results", "Unapproved results"),
    ],
    [
      "moved section",
      (source: string) => {
        const block = section(source, '<section id="lpPatientReviews"').markup;
        return source
          .replace(block, "")
          .replace(
            '<section class="science">',
            `${block}\n<section class="science">`
          );
      },
    ],
    [
      "duplicate section",
      (source: string) => {
        const block = section(source, '<section id="lpPatientReviews"').markup;
        return source.replace(block, block + block);
      },
    ],
    ["extra byte", (source: string) => source + "\n"],
    [
      "title",
      (source: string) => source.replace("<title>", "<title>Unapproved "),
    ],
    [
      "consent",
      (source: string) =>
        source.replace('id="consentTele"', 'id="unapprovedConsent"'),
    ],
    [
      "inline script",
      (source: string) =>
        source.replace(
          "function initializePayment()",
          "function unauthorizedPayment()"
        ),
    ],
  ] as const)(
    "rejects %s rather than normalizing unknown document bytes",
    (_label, mutate) => {
      const tampered = mutate(html);
      expect(sha(tampered)).not.toBe(sha(html));
      expect(() => beforeTirzepatideLpPatientReviews(tampered)).toThrow(
        /Unrecognized Tirzepatide patient reviews document/
      );
      expect(() => beforeTirzepatideLpPatientReviews(baseline + "\n")).toThrow(
        /Unrecognized/
      );
    }
  );
});
