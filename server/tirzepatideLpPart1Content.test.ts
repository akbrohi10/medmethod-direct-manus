import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { beforeTirzepatideLpPart1Content } from "./fixtures/tirzepatideLpPart1ContentDelta";
import { beforeTirzepatideLpFunnelFixes, beforeTirzepatideLpFunnelFixesAsset } from "./fixtures/tirzepatideLpFunnelFixesDelta";
import { beforeTirzepatideLpPatientReviews } from "./fixtures/tirzepatideLpPatientReviewsDelta";
import { TIRZEPATIDE_LP_CONTENT_SECURITY_POLICY } from "./tirzepatideLpPrivacy";
import { beforeTirzepatideLpFinalCleanupAsset } from "./fixtures/tirzepatideLpFinalCleanupDelta";
import { beforeTirzepatideLpPaidMeta } from "./fixtures/tirzepatideLpPaidMetaDelta";
import { beforeTirzepatideLpDoctorReviews } from "./fixtures/tirzepatideLpDoctorReviewsDelta";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");
const currentHtml = beforeTirzepatideLpPatientReviews(read("client/public/tirzepatide-lp.html"));
const html = beforeTirzepatideLpFunnelFixes(currentHtml);
const baseline = beforeTirzepatideLpPart1Content(html);
const trustCss = beforeTirzepatideLpDoctorReviews("client/public/assets/tirzepatide-lp-trust.css", read("client/public/assets/tirzepatide-lp-trust.css"));
const refundPage = read("client/public/Tirzepatide-LP/refund-policy.html");
const sha = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
const beforeSHA256 =
  "19b81414607b155b5079d275d846833ff45606f69fc460eac4c2ef969ac7a817";
const afterSHA256 =
  "dc6005bf78a3240604cca3c1feca6864eb9c47b1990507fba60c004e8d62ff41";
const refund =
  "If our doctor finds tirzepatide isn't right for you, you get a full refund. Payment doesn't guarantee a prescription.";
const trialDisclosure =
  "These results are from clinical trials of FDA-approved tirzepatide. Compounded tirzepatide is not FDA-approved. Individual results vary.";
const physicianNote =
  "Weight care works best when someone is actually checking in. Every plan we write is reviewed by a licensed provider, adjusted as you go, and you can message your care team any time.";
const directorCopy =
  "With 50,000+ patients cared for, Dr. Al-Deek brings a whole-health perspective to weight care. She leads MedMethod Direct's team of doctors, nurse practitioners and physician assistants, with a focus on medical review and ongoing follow-up.";

type Block = { markup: string; opening: string; start: number; end: number };
type Patch = { before: string; after: string };
const delta = JSON.parse(
  read("server/fixtures/tirzepatideLpPart1ContentDelta.json")
) as {
  beforeSHA256: string;
  afterSHA256: string;
  patches: Patch[];
};
const occurrences = (source: string, fragment: string) =>
  source.split(fragment).length - 1;
const escapeRE = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const attr = (opening: string, name: string) =>
  opening.match(new RegExp(`\\b${escapeRE(name)}="([^"]*)"`, "i"))?.[1];
const hasClass = (opening: string, name: string) =>
  (attr(opening, "class") || "").split(/\s+/).includes(name);

// Bounded extracts only: never dump or snapshot the page's embedded image data.
function block(source: string, matches: (opening: string) => boolean): Block {
  const opening = [...source.matchAll(/<([a-z][\w-]*)\b[^>]*>/gi)].find(match =>
    matches(match[0])
  );
  if (!opening) throw new Error("Missing expected markup block");
  const start = opening.index!;
  if (/^(?:img|input|meta|link|br|hr)$/i.test(opening[1])) {
    return {
      markup: opening[0],
      opening: opening[0],
      start,
      end: start + opening[0].length,
    };
  }
  const tail = source.slice(start);
  let depth = 0;
  for (const tag of tail.matchAll(
    new RegExp(`<(/?)${escapeRE(opening[1])}\\b[^>]*>`, "gi")
  )) {
    depth += tag[1] ? -1 : 1;
    if (depth === 0) {
      const end = start + tag.index! + tag[0].length;
      return {
        markup: source.slice(start, end),
        opening: opening[0],
        start,
        end,
      };
    }
  }
  throw new Error("Unclosed expected markup block");
}
const byId = (source: string, id: string) =>
  block(source, opening => attr(opening, "id") === id);
const byClass = (source: string, name: string) =>
  block(source, opening => hasClass(opening, name));
const screen = (source: string, id: string) =>
  block(source, opening => attr(opening, "data-screen") === id).markup;
function text(source: string) {
  return source
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&#(?:x([\da-f]+)|(\d+));/gi, (_, hex, decimal) =>
      String.fromCodePoint(parseInt(hex || decimal, hex ? 16 : 10))
    )
    .replace(
      /&(amp|nbsp|rsquo|lsquo|quot|apos|middot|rarr);/g,
      (_, entity: string) =>
        ({
          amp: "&",
          nbsp: " ",
          rsquo: "'",
          lsquo: "'",
          quot: '"',
          apos: "'",
          middot: "·",
          rarr: "→",
        })[entity]!
    )
    .replace(/\s+/g, " ")
    .trim();
}
const withoutArrow = (source: string) => text(source).replace(/\s*→$/, "");
const executableScripts = (source: string) =>
  [...source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(
      match =>
        !/\bsrc\s*=/.test(match[1]) &&
        !/\btype="(?:application\/ld\+json|application\/json)"/.test(match[1])
    )
    .map(match => ({ attrs: match[1], source: match[2] }));
const inline = executableScripts(html);
const originalInline = executableScripts(baseline);
const flowScript = inline.find(script =>
  script.source.includes("function defaultNote")
)!.source;
const originalFlow = originalInline.find(script =>
  script.source.includes("function defaultNote")
)!.source;
const arrayDeclaration = (source: string, name: string) =>
  source.match(new RegExp(`var ${name} = (\\[[^;]+\\]);`))![1];
const quiz = JSON.parse(arrayDeclaration(originalFlow, "QUIZ")) as string[];
const p2 = JSON.parse(arrayDeclaration(originalFlow, "P2")) as string[];
const scriptsWithSrc = (source: string) =>
  [...source.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/g)].map(
    match => ({ tag: match[0], src: match[1] })
  );
const marketingCtas = (source: string) =>
  [...source.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)]
    .filter(match =>
      /\bclass="[^"]*\b(?:header-cta|btn)\b/.test(
        match[0].slice(0, match[0].indexOf(">") + 1)
      )
    )
    .map(match => ({
      markup: match[0],
      start: match.index!,
      end: match.index! + match[0].length,
    }));

const scriptCopy = [
  {
    before:
      '          "v-plan": "If your provider determines you are not eligible, you receive a full refund."',
    after:
      '          "v-plan": "Your selected plan plus calculated shipping is shown before payment."',
  },
  {
    before: 'return "MedMethod Direct · Health on your terms";',
    after: 'return "MedMethod Direct · Doctor-led care, from home";',
  },
];

describe("Tirzepatide LP funnel fixes: exact approved inverses", () => {
  const funnelDelta = JSON.parse(read("server/fixtures/tirzepatideLpFunnelFixesDelta.json")) as {
    beforeSHA256: string;
    afterSHA256: string;
    patches: Array<Patch & { count: number }>;
  };
  const assets = JSON.parse(read("server/fixtures/tirzepatideLpFunnelFixesDelta.assets.json")) as {
    baselineCheckpoint: string;
    assets: Record<string, {
      beforeSHA256: string;
      afterSHA256: string;
      patches: Array<Patch & { beforeOffset: number; afterOffset: number }>;
    }>;
  };

  it("reconstructs all of Part 1 with 42 exact counted patches, including repeated fragments", () => {
    expect(funnelDelta.beforeSHA256).toBe(afterSHA256);
    expect(funnelDelta.patches).toHaveLength(42);
    expect(funnelDelta.patches.some(patch => patch.count > 1)).toBe(true);
    expect(sha(currentHtml)).toBe(funnelDelta.afterSHA256);
    expect(sha(beforeTirzepatideLpFunnelFixes(currentHtml))).toBe(afterSHA256);
    expect(sha(beforeTirzepatideLpFunnelFixes(html))).toBe(afterSHA256);
    expect(sha(beforeTirzepatideLpPart1Content(currentHtml))).toBe(beforeSHA256);
    let forward = html;
    for (const [index, patch] of funnelDelta.patches.entries()) {
      expect(occurrences(forward, patch.before), `counted fragment ${index}`).toBe(patch.count);
      forward = forward.split(patch.before).join(patch.after);
    }
    expect(sha(forward)).toBe(funnelDelta.afterSHA256);
  });

  it.each([
    ["extra byte", (source: string) => source + "\n"],
    ["title", (source: string) => source.replace("<title>", "<title>Unapproved ")],
    ["repeated price fragment", (source: string) => source.replace('<span class="amt" data-lp-price="monthly">', '<span class="amt" data-lp-price="unapproved">')],
    ["consent", (source: string) => source.replace('id="consentTele"', 'id="unapprovedConsent"')],
  ] as const)("rejects unknown current %s edits through both inverse entrypoints", (_, mutate) => {
    const tampered = mutate(currentHtml);
    expect(sha(tampered)).not.toBe(funnelDelta.afterSHA256);
    expect(() => beforeTirzepatideLpFunnelFixes(tampered)).toThrow(/Unrecognized/);
    expect(() => beforeTirzepatideLpPart1Content(tampered)).toThrow(/Unrecognized Tirzepatide Part 1 content document/);
  });

  it("limits asset inverses to the three exact protected files from checkpoint d062d2a4", () => {
    expect(assets.baselineCheckpoint).toBe("d062d2a4");
    expect(Object.keys(assets.assets).sort()).toEqual([
      "client/public/assets/tirzepatide-lp-phase1-graphics.js",
      "client/public/assets/tirzepatide-lp-transport.js",
      "client/tirzepatide-lp-transport.ts",
    ]);
    expect(() => beforeTirzepatideLpFunnelFixesAsset("unknown.js", "")).toThrow(/Unrecognized.*asset path/);
  });

  it.each([
    "client/tirzepatide-lp-transport.ts",
    "client/public/assets/tirzepatide-lp-transport.js",
    "client/public/assets/tirzepatide-lp-phase1-graphics.js",
  ])("round-trips exact per-file chunks and rejects tampering: %s", path => {
    const delta = assets.assets[path];
    const current = path === "client/public/assets/tirzepatide-lp-phase1-graphics.js" ? read(path) : beforeTirzepatideLpPaidMeta(path, read(path));
    const original = beforeTirzepatideLpFunnelFixesAsset(path, current);
    expect(sha(current)).toBe(delta.afterSHA256);
    expect(sha(original)).toBe(delta.beforeSHA256);
    expect(sha(beforeTirzepatideLpFunnelFixesAsset(path, original))).toBe(delta.beforeSHA256);
    let forward = original;
    for (const patch of [...delta.patches].reverse()) {
      expect(sha(forward.slice(patch.beforeOffset, patch.beforeOffset + patch.before.length))).toBe(sha(patch.before));
      forward = forward.slice(0, patch.beforeOffset) + patch.after + forward.slice(patch.beforeOffset + patch.before.length);
    }
    expect(sha(forward)).toBe(delta.afterSHA256);
    for (const source of [current + "\n", original + "\n", current.replace(/\S/, "!")]) {
      expect(() => beforeTirzepatideLpFunnelFixesAsset(path, source)).toThrow(/Unrecognized.*asset/);
    }
  });
});

describe("Tirzepatide LP Part 1: content and trust checkpoint", () => {
  it.each([
    "Health on your terms",
    "Weight loss care that actually cares",
    "Ready to See Results Like These?",
    "Weight loss care designed around your life, your health, and your family.",
    "Compassionate telehealth medical weight loss care with personalized programs, provider guidance, and ongoing support.",
  ])(
    "removes competitor-style phrase %j even across HTML tags and in runtime copy",
    phrase => {
      // Keep executable script text here: defaultNote must not retain the old slogan.
      expect(text(html).toLowerCase()).not.toContain(phrase.toLowerCase());
    }
  );

  it("keeps the title, hero, footer and confirmation note in MedMethod's approved voice", () => {
    expect(text(block(html, opening => /^<title\b/.test(opening)).markup)).toBe(
      "Compounded Tirzepatide | MedMethod Direct"
    );
    expect(text(byClass(html, "hero-lede").markup)).toBe(
      "Doctor-led weight care, from home. Share your health history, get a medical review, and stay connected with your care team as your plan develops."
    );
    expect(text(byClass(html, "footer-blurb").markup)).toBe(
      "Doctor-led weight care, from home. Medical review, a personal plan, and a care team to keep in touch with."
    );
    const taglines = [
      ...html.matchAll(/<span class="logo-tag">([^<]+)<\/span>/g),
    ].map(match => match[1]);
    expect(taglines).toEqual([
      "Doctor-led care, from home",
      "Doctor-led care, from home",
    ]);
    expect(flowScript).toContain(
      'if (id === "v-confirm") return "MedMethod Direct · Doctor-led care, from home";'
    );
  });

  it("uses the exact physician identity, credential, biography and three trust statistics", () => {
    const director = byId(html, "medical-director").markup;
    const chip = byClass(html, "lp-director-chip").markup;
    for (const copy of [
      "Dr. Jumana Al-Deek, DO",
      "Co-Founder & Medical Director",
    ]) {
      expect(text(director)).toContain(copy);
      expect(text(chip)).toContain(copy);
    }
    expect(text(director)).toContain(
      "Menopause Society Certified Practitioner"
    );
    expect(text(director)).toContain(directorCopy);
    const stats = [
      ...byClass(html, "lp-trust-stats").markup.matchAll(
        /<div class="lp-trust-stat">([\s\S]*?)<\/div>/g
      ),
    ].map(match => text(match[1]));
    expect(stats).toEqual([
      "50,000+ patients cared for",
      "Doctor-led, 100% telehealth",
      "Full refund if you don't qualify",
    ]);
  });

  it("shows the exact physician note with a visible pending-approval marker, not a patient quote", () => {
    const note = byClass(html, "lp-doctor-note");
    expect(attr(note.opening, "data-approval")).toBe(
      "pending-medical-director"
    );
    expect(note.opening).not.toMatch(
      /\bhidden\b|aria-hidden="true"|display\s*:\s*none/i
    );
    expect(
      text(block(note.markup, opening => /^<blockquote\b/.test(opening)).markup)
    ).toBe(physicianNote);
    const approval = byClass(note.markup, "lp-note-approval");
    expect(text(approval.markup)).toBe(
      "Draft — Dr. Al-Deek's approval required before publishing"
    );
    expect(approval.opening).not.toMatch(
      /\bhidden\b|aria-hidden="true"|display\s*:\s*none/i
    );
    expect(trustCss).toMatch(
      /\.lp-note-approval\s*\{[^}]*display:inline-block/
    );
    expect(trustCss).not.toMatch(
      /\.lp-(?:doctor-note|note-approval)[^{]*\{[^}]*(?:display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0\s*[;}])/i
    );
    expect(text(note.markup)).not.toMatch(
      /verified patient|patient testimonial|★|⭐/i
    );
  });

  it("reuses only the verified 32 KB WebP director portrait in its two intended placements", () => {
    const images = [...html.matchAll(/<img\b[^>]*>/gi)].filter(match =>
      /Dr\. Jumana Al-Deek/.test(attr(match[0], "alt") || "")
    );
    expect(images).toHaveLength(2);
    const sources = images.map(match => attr(match[0], "src")!);
    expect(sources.map(sha)).toEqual(
      Array(2).fill(
        "b03c2c4b452693a3e8f8a98d7eab1b5bddc8407b57e71a53edf46c916ecb81b9"
      )
    );
    for (const source of sources) {
      expect(source.startsWith("data:image/webp;base64,")).toBe(true);
      expect(Buffer.from(source.split(",")[1], "base64")).toHaveLength(32432);
    }
    expect(
      sha(
        attr(
          byClass(html, "lp-director-chip").markup.match(/<img\b[^>]*>/)![0],
          "src"
        )!
      )
    ).toBe(sha(sources[0]));
    expect(
      sha(
        attr(
          byId(html, "medical-director").markup.match(/<img\b[^>]*>/)![0],
          "src"
        )!
      )
    ).toBe(sha(sources[0]));
    // Stock avatar removal is intentional; do not freeze the historical raw image count.
  });

  it("preserves all six existing marketing CTA hooks and gives every one the same label", () => {
    const current = marketingCtas(html);
    const original = marketingCtas(baseline);
    expect(current).toHaveLength(6);
    expect(original).toHaveLength(6);
    expect(
      current.map(cta => cta.markup.slice(0, cta.markup.indexOf(">") + 1))
    ).toEqual(
      original.map(cta => cta.markup.slice(0, cta.markup.indexOf(">") + 1))
    );
    expect(current.map(cta => withoutArrow(cta.markup))).toEqual(
      Array(6).fill("See If You Qualify")
    );
    expect(flowScript).toContain(
      'var ctaSelectors = ".header-cta, .hero-cta, .mid-cta .btn, .how .btn, .final .btn";'
    );
    expect(flowScript.match(/var ctaSelectors = [^;]+;/)![0]).toBe(
      originalFlow.match(/var ctaSelectors = [^;]+;/)![0]
    );
  });

  it("puts the exact refund line immediately under every marketing CTA except the header", () => {
    const [header, ...ctas] = marketingCtas(html);
    expect(header.markup).toContain('class="header-cta"');
    expect(
      html.slice(header.end).trimStart().startsWith('<p class="lp-refund-line"')
    ).toBe(false);
    for (const [index, cta] of ctas.entries()) {
      const next = html
        .slice(cta.end)
        .match(/^\s*(<p\b[^>]*>[\s\S]*?<\/p>)/)![1];
      expect(
        hasClass(next.slice(0, next.indexOf(">") + 1), "lp-refund-line"),
        `CTA ${index + 2}`
      ).toBe(true);
      expect(text(next), `CTA ${index + 2}`).toBe(refund);
    }
    expect([
      ...html.matchAll(
        /<p\b[^>]*class="[^"]*\blp-refund-line\b[^>]*>[\s\S]*?<\/p>/g
      ),
    ]).toHaveLength(5);
  });

  it("puts the same masked refund line in the shared plan/checkout dock without changing its action", () => {
    const footer = byClass(html, "fn-footer-inner").markup;
    const action = byId(footer, "fnContinue");
    expect(action.markup).toBe(byId(baseline, "fnContinue").markup);
    const next = footer
      .slice(action.end)
      .match(/^\s*(<p\b[^>]*>[\s\S]*?<\/p>)/)![1];
    expect(text(next)).toBe(refund);
    expect(next).toMatch(
      /class="lp-dock-refund"[^>]*data-hj-suppress[^>]*data-cs-mask/
    );
    expect(occurrences(html, 'class="lp-dock-refund"')).toBe(1);
    expect(trustCss).toContain(
      ".fn-footer-inner>.lp-dock-refund{display:none;}"
    );
    expect(trustCss).toMatch(
      /#funnel:has\(\[data-screen="v-plan"\]:not\(\[hidden\]\)\) \.lp-dock-refund,\s*#funnel:has\(\[data-screen="v-checkout"\]:not\(\[hidden\]\)\) \.lp-dock-refund\{display:block;\}/
    );
    expect(byId(html, "fnFootNote").markup).toBe(
      byId(baseline, "fnFootNote").markup
    );
  });

  it("places the exact SURMOUNT disclaimer immediately after the entire study grid", () => {
    const grid = byClass(html, "study-grid");
    expect(grid.markup).toContain("SURMOUNT-1");
    expect(grid.markup).toContain("SURMOUNT-4");
    expect(grid.markup).toContain("SURMOUNT-5");
    const next = html
      .slice(grid.end)
      .match(/^\s*(<p class="lp-trial-disclosure">([\s\S]*?)<\/p>)/)!;
    expect(next).not.toBeNull();
    expect(text(next[1])).toBe(trialDisclosure);
    expect(occurrences(html, trialDisclosure)).toBe(1);
  });

  it("keeps contact details explicit placeholders in support, footer and both final CTA panels", () => {
    const support = byId(html, "support").markup;
    const footer = byClass(html, "lp-footer-contact").markup;
    expect(text(support)).toContain("Questions? Text or call us");
    for (const placeholder of [
      "[SUPPORT PHONE]",
      "[SUPPORT EMAIL]",
      "[BUSINESS ADDRESS]",
    ]) {
      expect(support).toContain(placeholder);
      expect(footer).toContain(placeholder);
      expect(refundPage).toContain(placeholder);
    }
    const questions = [
      ...html.matchAll(/<p class="lp-contact-question">[\s\S]*?<\/p>/g),
    ];
    expect(questions.map(match => text(match[0]))).toEqual(
      Array(2).fill("Questions? Text or call us: [SUPPORT PHONE]")
    );
    expect(/href="(?:tel:|sms:|mailto:)/.test(html)).toBe(false);
    expect(text(support)).toContain("For a medical emergency, call 911.");
  });

  it("links real existing privacy/terms routes and an LP-scoped, explicitly draft refund page", () => {
    const footer = block(html, opening => /^<footer\b/.test(opening)).markup;
    expect(footer).toContain('<a href="/privacy-policy">Privacy Policy</a>');
    expect(footer).toContain('<a href="/terms">Terms</a>');
    expect(footer).toContain(
      '<a href="/Tirzepatide-LP/refund-policy.html">Refund Policy</a>'
    );
    expect(footer).not.toMatch(
      /<a\b[^>]*href="#"[^>]*>\s*(?:Privacy|Terms|Refund)/i
    );
    const app = read("client/src/App.tsx");
    expect(app).toContain(
      '<Route path="/privacy-policy" component={PrivacyPolicy} />'
    );
    expect(app).toContain('<Route path="/terms" component={TermsOfService} />');
    expect(refundPage).toMatch(/^<!doctype html>/i);
    expect(
      text(block(refundPage, opening => /^<h1\b/.test(opening)).markup)
    ).toBe("Tirzepatide eligibility refund policy");
    expect(text(byClass(refundPage, "guarantee").markup)).toBe(refund);
    expect(text(byClass(refundPage, "draft").markup)).toBe(
      "Draft — owner review required before publishing. Contact details are pending."
    );
    expect(refundPage).toContain(
      '<meta name="robots" content="noindex, nofollow" />'
    );
    expect(refundPage).toContain('href="/Tirzepatide-LP"');
    expect(refundPage).not.toMatch(/<(?:script|iframe|form)\b/i);
  });

  it("ships an empty frozen review configuration and hides Google plus both unfilled certification slots", () => {
    const context = createContext({ window: {} });
    runInContext(
      read("client/public/assets/tirzepatide-lp-reviews-config.js"),
      context
    );
    expect(
      runInContext("Object.keys(window.MmdTirzepatideLpReviewsConfig)", context)
    ).toEqual(["reviews", "googleReviewsUrl"]);
    expect(
      runInContext(
        "window.MmdTirzepatideLpReviewsConfig.reviews.length",
        context
      )
    ).toBe(0);
    expect(
      runInContext(
        "window.MmdTirzepatideLpReviewsConfig.googleReviewsUrl",
        context
      )
    ).toBeNull();
    expect(
      runInContext(
        "Object.isFrozen(window.MmdTirzepatideLpReviewsConfig) && Object.isFrozen(window.MmdTirzepatideLpReviewsConfig.reviews)",
        context
      )
    ).toBe(true);
    for (const id of [
      "lpGoogleReviews",
      "lpLegitScriptPricing",
      "lpLegitScriptFooter",
      "lpReviews",
    ]) {
      expect(byId(html, id).opening, id).toMatch(/\shidden(?:\s|>)/);
    }
    expect(attr(byId(html, "lpGoogleReviews").opening, "href")).toBeUndefined();
    const slots = [
      ...html.matchAll(
        /<div\b[^>]*class="lp-legitscript-slot"[^>]*>[\s\S]*?<\/div>/g
      ),
    ];
    expect(slots).toHaveLength(2);
    for (const slot of slots) expect(text(slot[0])).toBe("");
    expect(text(byId(html, "lpReviewTrack").markup)).toBe("");
    expect(byId(html, "lpReviewTrack").markup).not.toMatch(
      /<article|<blockquote|<cite|<img/
    );
    expect(trustCss).toContain("[hidden]{display:none!important;}");
  });
});

describe("Tirzepatide LP Part 1: exact content-only inverse and frozen functional boundaries", () => {
  it("pins both complete checkpoint hashes and all 43 uniquely reversible fragments", () => {
    expect(delta.beforeSHA256).toBe(beforeSHA256);
    expect(delta.afterSHA256).toBe(afterSHA256);
    expect(delta.patches).toHaveLength(43);
    expect(sha(html)).toBe(afterSHA256);
    expect(sha(baseline)).toBe(beforeSHA256);
    let forward = baseline;
    for (const [index, patch] of delta.patches.entries()) {
      expect(
        patch.before.length > 0 && patch.after.length > 0,
        `fragment ${index}`
      ).toBe(true);
      expect(
        occurrences(forward, patch.before),
        `forward fragment ${index}`
      ).toBe(1);
      forward = forward.replace(patch.before, patch.after);
    }
    expect(sha(forward)).toBe(afterSHA256);
    let inverse = html;
    for (const [index, patch] of [...delta.patches].reverse().entries()) {
      expect(
        occurrences(inverse, patch.after),
        `inverse fragment ${index}`
      ).toBe(1);
      inverse = inverse.replace(patch.after, patch.before);
    }
    expect(sha(inverse)).toBe(beforeSHA256);
    expect(sha(beforeTirzepatideLpPart1Content(inverse))).toBe(beforeSHA256);
    expect(
      sha(
        beforeTirzepatideLpPart1Content(beforeTirzepatideLpPart1Content(html))
      )
    ).toBe(beforeSHA256);
  });

  it.each([
    ["one extra byte", (source: string) => source + "\n"],
    [
      "title",
      (source: string) => source.replace("<title>", "<title>Unapproved "),
    ],
    [
      "CTA",
      (source: string) => source.replace("See If You Qualify", "Buy now"),
    ],
    [
      "consent input",
      (source: string) =>
        source.replace('id="consentTele"', 'id="unapprovedConsent"'),
    ],
    [
      "plan price",
      (source: string) => source.replace("price: 149", "price: 1"),
    ],
    [
      "payment logic",
      (source: string) =>
        source.replace(
          "function initializePayment()",
          "function unauthorizedPayment()"
        ),
    ],
    [
      "transport asset",
      (source: string) =>
        source.replace(
          "tirzepatide-lp-transport.js?v=c6f9ccec",
          "unapproved-transport.js"
        ),
    ],
    [
      "doctor text",
      (source: string) =>
        source.replace(
          "Menopause Society Certified Practitioner",
          "Unapproved credential"
        ),
    ],
  ] as const)(
    "rejects unknown %s edits instead of silently normalizing them",
    (_, mutate) => {
      const tampered = mutate(html);
      expect(sha(tampered)).not.toBe(afterSHA256);
      expect(() => beforeTirzepatideLpPart1Content(tampered)).toThrow(
        /Unrecognized Tirzepatide Part 1 content document/
      );
    }
  );

  it("keeps every inline executable script byte-identical except the two exact approved copy strings", () => {
    expect(inline).toHaveLength(3);
    expect(originalInline).toHaveLength(3);
    for (const replacement of scriptCopy) {
      expect(occurrences(originalFlow, replacement.before)).toBe(1);
      expect(occurrences(flowScript, replacement.after)).toBe(1);
      expect(flowScript).not.toContain(replacement.before);
    }
    for (let index = 0; index < inline.length; index++) {
      expect(inline[index].attrs).toBe(originalInline[index].attrs);
      const expected =
        originalInline[index].source === originalFlow
          ? scriptCopy.reduce(
              (source, replacement) =>
                source.replace(replacement.before, replacement.after),
              originalFlow
            )
          : originalInline[index].source;
      expect(
        sha(inline[index].source),
        `inline executable script ${index}`
      ).toBe(sha(expected));
    }
  });

  it("keeps all 14 QUIZ questions, all 12 Phase 2 screens, projection and confirmation markup exact", () => {
    expect(arrayDeclaration(flowScript, "QUIZ")).toBe(
      arrayDeclaration(originalFlow, "QUIZ")
    );
    expect(arrayDeclaration(flowScript, "P2")).toBe(
      arrayDeclaration(originalFlow, "P2")
    );
    expect(quiz).toHaveLength(14);
    expect(p2).toHaveLength(12);
    const ids = (source: string) =>
      [...source.matchAll(/<section\b[^>]*\bdata-screen="([^"]+)"/g)].map(
        match => match[1]
      );
    expect(ids(html)).toEqual(ids(baseline));
    expect(ids(html)).toEqual(
      expect.arrayContaining([
        ...quiz,
        ...p2,
        "q-projection",
        "v-plan",
        "v-checkout",
        "v-confirm",
      ])
    );
    for (const id of ids(baseline).filter(
      id => !["v-plan", "v-checkout"].includes(id)
    )) {
      expect(sha(screen(html, id)), id).toBe(sha(screen(baseline, id)));
    }
  });

  it("changes plan and checkout screen markup only by removing the two exact obsolete guarantee fragments", () => {
    for (const [id, oldText, replacement] of [
      [
        "v-plan",
        "Our guarantee:",
        "            <!-- Plan eligibility guarantee is shown below the action. -->",
      ],
      [
        "v-checkout",
        "Covered by the eligibility guarantee:",
        "            <!-- Checkout eligibility guarantee is shown below the action. -->",
      ],
    ]) {
      const patch = delta.patches.find(
        candidate => candidate.after === replacement
      )!;
      expect(patch).toBeDefined();
      expect(patch.before).toContain(oldText);
      expect(occurrences(screen(baseline, id), patch.before)).toBe(1);
      expect(sha(screen(html, id)), id).toBe(
        sha(screen(baseline, id).replace(patch.before, replacement))
      );
      expect(screen(html, id)).not.toContain('class="fn-guarantee"');
    }
    expect(screen(html, "v-plan")).not.toContain('class="fn-plan-note"');
  });

  it("preserves every input, select/option, textarea, plan control/value and health consent", () => {
    const controls = (source: string) =>
      source.match(
        /<input\b[^>]*>|<select\b[^>]*>[\s\S]*?<\/select>|<textarea\b[^>]*>[\s\S]*?<\/textarea>/gi
      ) || [];
    expect(controls(html).length).toBeGreaterThan(20);
    expect(controls(html)).toEqual(controls(baseline));
    const plans = (source: string) =>
      [
        ...source.matchAll(
          /<button\b[^>]*\bdata-plan\b[^>]*>[\s\S]*?<\/button>/g
        ),
      ].map(match => match[0]);
    expect(plans(html)).toHaveLength(2);
    expect(plans(html)).toEqual(plans(baseline));
    const planValues = (source: string) =>
      source.match(/var PLANS = \{[\s\S]*?\n        \};/)![0];
    expect(planValues(flowScript)).toBe(planValues(originalFlow));
    const context = createContext({});
    runInContext(planValues(flowScript), context);
    expect(runInContext("JSON.stringify(PLANS)", context)).toBe(
      JSON.stringify({
        monthly: { name: "Monthly – Tirzepatide (1-Month Supply)", price: 149 },
        quarter: {
          name: "3 Months – Tirzepatide (3-Month Supply)",
          price: 299,
        },
      })
    );
    expect(screen(html, "p2-consents")).toBe(screen(baseline, "p2-consents"));
    for (const id of ["consentTele", "consentComp", "consentTerms"])
      expect(byId(html, id).markup).toBe(byId(baseline, id).markup);
    expect(screen(html, "p2-sign")).toBe(screen(baseline, "p2-sign"));
  });

  it("adds only the two local review assets and leaves all existing executable asset hooks untouched", () => {
    const current = scriptsWithSrc(html);
    const original = scriptsWithSrc(baseline);
    const added = current.filter(
      script => !original.some(prior => prior.src === script.src)
    );
    expect(added.map(script => script.src)).toEqual([
      "/assets/tirzepatide-lp-reviews-config.js?v=ca1837e4",
      "/assets/tirzepatide-lp-reviews.js?v=d09aa2e9",
    ]);
    expect(current.filter(script => !added.includes(script))).toEqual(original);
    expect(added.every(script => /\sdefer(?:\s|>)/.test(script.tag))).toBe(
      true
    );
    expect(current.every(script => script.src.startsWith("/assets/"))).toBe(
      true
    );
  });

  it.each([
    [
      "client/public/assets/tirzepatide-lp-transport.js",
      "c6f9ccecf62c5802482183b9a69a199c08372c8fa9f742f7db3de883b96c4d4e",
    ],
    [
      "client/tirzepatide-lp-transport.ts",
      "660c297d5605ddee1545bbf92c199fec32581c627c2d6ca1e5313511eed19cda",
    ],
    [
      "client/public/assets/tirzepatide-lp-neutral-events.js",
      "94ceb67955cb03527b945f2466f3455a50694e548beabb9c170dd75d945dfba0",
    ],
    [
      "client/public/assets/tirzepatide-lp-hotjar-test.js",
      "7902a36ecdf1f6464441e51f5becf67b4d575265ef32684212a34ea75fdb0a57",
    ],
    [
      "client/public/assets/tirzepatide-lp-phase1-graphics.js",
      "89a379fa6a2bf66c9d6edfd8aa1bc66bfce6901d3a71698ebc6966b985174ea4",
    ],
    [
      "client/public/assets/tirzepatide-lp-phase1-graphics.css",
      "5b798f4774465efd7610c44d1cd7a3bbea2cd0b37d5d1dd84ab85d89dc7f8b5f",
    ],
    [
      "server/tirzepatideLpPrivacy.ts",
      "ef0a1db8abe7f253ef66f2834f39d2f6a0026186f7c90251b30e1f804033f146",
    ],
    [
      "server/tirzepatideLpRoutes.ts",
      "bacdfc98bab1c44ca4df8cefe764be5f9c9289b0c760eebc414e78e0889bfae3",
    ],
    [
      "server/_core/index.ts",
      "b0a0ba0f16de0b6ff641143d8d00227c3769cce5858ed98509770d05577efa00",
    ],
    [
      "client/src/App.tsx",
      "de0338355430abc2fa6d40b372ef12138a0f8ab1647d4288df6e440c65e9cffb",
    ],
    [
      "client/src/pages/PrivacyPolicy.tsx",
      "49444a1de62b8b8ce847eaa921c3a0b1dcac39b0879e8bcb4350e0cc5905a9fb",
    ],
    [
      "client/src/pages/TermsOfService.tsx",
      "619b5a82315857ddad27b8865b4ec0c1eb414883dfcf04fdd041ba5901aae7f4",
    ],
  ])(
    "freezes the transport/analytics/privacy/routing or global policy boundary: %s",
    (path, expected) => {
      const changedAssets = [
        "client/public/assets/tirzepatide-lp-transport.js",
        "client/tirzepatide-lp-transport.ts",
        "client/public/assets/tirzepatide-lp-phase1-graphics.js",
      ];
      const raw = readFileSync(resolve(root, path));
      const source = path === "server/_core/index.ts" ? beforeTirzepatideLpFinalCleanupAsset(path, raw.toString("utf8")) : raw;
      expect(sha(changedAssets.includes(path)
        ? beforeTirzepatideLpFunnelFixesAsset(path, source.toString("utf8"))
        : source)).toBe(expected);
    }
  );

  it("keeps the original restrictive CSP with only the existing NetValve sandbox exception", () => {
    expect(TIRZEPATIDE_LP_CONTENT_SECURITY_POLICY).toBe(
      [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline' https://tokenfield.uat.sandbox-netvalve.com",
        "connect-src 'self' https://tokenfield.uat.sandbox-netvalve.com",
        "img-src 'self' data:",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' data: https://fonts.gstatic.com",
        "frame-src 'self' https://tokenfield.uat.sandbox-netvalve.com",
        "worker-src 'none'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ].join("; ")
    );
    const metaPolicies = (source: string) =>
      [
        ...source.matchAll(
          /<meta\b[^>]*http-equiv="Content-Security-Policy"[^>]*>/gi
        ),
      ].map(match => match[0]);
    expect(metaPolicies(html)).toEqual(metaPolicies(baseline));
  });
});
