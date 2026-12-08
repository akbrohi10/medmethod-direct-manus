import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TIRZEPATIDE_LP_PLANS } from "../shared/tirzepatideLpPlans";
import { renderTirzepatideLpPriceHtml } from "./tirzepatideLpPriceHtml";

function shortMoney(price: number): string {
  return "$" + price.toLocaleString("en-US", {
    minimumFractionDigits: price % 1 ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

const fixture = [
  '<span data-lp-price="monthly">Loading price</span>',
  "<strong class='hero' data-lp-price='quarter'>Loading price</strong>",
  '<span data-lp-billed="monthly" data-hj-suppress data-cs-mask>Billed amount shown before checkout</span>',
  "<span data-lp-billed='quarter'>Billed amount shown before checkout</span>",
].join("\n");

function configuredFixture(): string {
  return [
    `<span data-lp-price="monthly">${shortMoney(TIRZEPATIDE_LP_PLANS.monthly.price)}</span>`,
    `<strong class='hero' data-lp-price='quarter'>${shortMoney(TIRZEPATIDE_LP_PLANS.quarter.price)}</strong>`,
    `<span data-lp-billed="monthly" data-hj-suppress data-cs-mask>Billed ${shortMoney(TIRZEPATIDE_LP_PLANS.monthly.price)} + shipping at checkout</span>`,
    `<span data-lp-billed='quarter'>Billed ${shortMoney(TIRZEPATIDE_LP_PLANS.quarter.price)} + shipping at checkout</span>`,
  ].join("\n");
}

afterEach(() => {
  vi.doUnmock("../shared/tirzepatideLpPlans");
  vi.resetModules();
});

describe("standalone Tirzepatide LP server price HTML", () => {
  it("fills both known price and billed markers from the actual shared config", () => {
    expect(renderTirzepatideLpPriceHtml(fixture)).toBe(configuredFixture());
  });

  it("preserves unknown, ambiguous and non-text markers byte for byte", () => {
    const unchanged = [
      '<span data-lp-price="annual">$999</span>',
      '<span data-lp-billed="constructor">Unknown plan</span>',
      '<span data-lp-price="__proto__">Unknown plan</span>',
      '<span data-lp-price="Monthly">Unknown case</span>',
      '<span data-lp-price="monthly-ish">Unknown suffix</span>',
      '<span data-lp-price="monthly" data-lp-price="quarter">Duplicate marker</span>',
      '<span data-lp-price="monthly" data-lp-billed="monthly">Ambiguous marker</span>',
      '<span data-lp-price="monthly"><em>Nested health content</em></span>',
      '<div data-lp-price="monthly">Not a supported text element</div>',
      '<span data-note="data-lp-price=monthly">Not a marker</span>',
      '<span data-note=\'data-lp-price="monthly"\'>Not a marker</span>',
      '<span data-lp-price="monthly" />',
    ].join("\n");
    expect(renderTirzepatideLpPriceHtml(unchanged)).toBe(unchanged);
  });

  it("does not modify inputs, SVG, scripts, styles, comments or attributes", () => {
    const protectedHtml = [
      '<input data-lp-price="monthly" value="$999" aria-label="Price $999">',
      '<svg data-lp-price="quarter"><text>$999</text><foreignObject><span data-lp-price="monthly">$999</span></foreignObject></svg>',
      '<script>const html = \'<span data-lp-price="monthly">$999</span>\';</script>',
      '<script type="application/json">{"html":"<span data-lp-billed=\'quarter\'>$999</span>"}</script>',
      '<style>/* <span data-lp-price="monthly">$999</span> */</style>',
      '<!-- <span data-lp-price="monthly">$999</span> -->',
      '<textarea><span data-lp-price="monthly">$999</span></textarea>',
      '<template><span data-lp-price="monthly">$999</span></template>',
      '<div title=\'<span data-lp-price="monthly">$999</span>\'>$999</div>',
    ].join("\n");
    expect(renderTirzepatideLpPriceHtml(protectedHtml + fixture)).toBe(protectedHtml + configuredFixture());
  });

  it("does not replace global prices, health copy, shipping or dynamic selected-plan summaries", () => {
    const untouched = [
      '<p>Care history and legacy price $999 remain unchanged.</p>',
      '<dd id="sumPlanPrice">$299.00</dd>',
      '<dd id="sumPlanPrice">Loading price</dd>',
      '<dd id="sumShipping">Calculated at next step</dd>',
      '<dd id="sumTotal">Calculated at next step</dd>',
      '<span class="shipping-per">Calculated at next step</span>',
    ].join("\n");
    expect(renderTirzepatideLpPriceHtml(untouched + fixture)).toBe(untouched + configuredFixture());
    expect(renderTirzepatideLpPriceHtml(fixture)).not.toMatch(/shipping(?: fee)?:?\s*\$|\$\d+ shipping/);
  });

  it("is idempotent and handles an already rendered static dollar fallback", () => {
    const once = renderTirzepatideLpPriceHtml(fixture);
    expect(renderTirzepatideLpPriceHtml(once)).toBe(once);
    expect(renderTirzepatideLpPriceHtml('<span data-lp-price="monthly">$999</span>')).toBe(
      `<span data-lp-price="monthly">${shortMoney(TIRZEPATIDE_LP_PLANS.monthly.price)}</span>`,
    );
    expect(renderTirzepatideLpPriceHtml("Unmarked $149 text")).toBe("Unmarked $149 text");
  });

  it("renders the real landing document without changing any non-marker bytes", () => {
    const html = readFileSync(new URL("../client/public/tirzepatide-lp.html", import.meta.url), "utf8");
    const expected = html.replace(
      /(<(?:span|strong)\b[^>]*\bdata-lp-(price|billed)=["'](monthly|quarter)["'][^>]*>)[^<]*(<\/(?:span|strong)>)/g,
      (_match, open: string, marker: string, key: "monthly" | "quarter", close: string) => {
        const price = shortMoney(TIRZEPATIDE_LP_PLANS[key].price);
        return open + (marker === "billed" ? `Billed ${price} + shipping at checkout` : price) + close;
      },
    );
    expect(expected).toContain(`data-lp-price="monthly">${shortMoney(TIRZEPATIDE_LP_PLANS.monthly.price)}`);
    const rendered = renderTirzepatideLpPriceHtml(html);
    expect(rendered).toBe(expected);
    expect(renderTirzepatideLpPriceHtml(rendered)).toBe(rendered);
    expect(rendered.match(/<script\b[\s\S]*?<\/script>/g)).toEqual(html.match(/<script\b[\s\S]*?<\/script>/g));
  });

  it("keeps server labels compatible with the actual browser hydration and no-quote billed rendering", () => {
    const html = readFileSync(new URL("../client/public/tirzepatide-lp.html", import.meta.url), "utf8");
    const hydrate = html.match(/function renderConfiguredPrices\(\) \{[\s\S]*?\n        \}/)?.[0];
    const billed = html.match(/document\.querySelectorAll\("\[data-lp-billed\]"\)\.forEach\(function \(el\) \{[\s\S]*?\n          \}\);/)?.[0];
    expect(hydrate).toBeDefined();
    expect(billed).toBeDefined();
    const nodes = Array.from(renderTirzepatideLpPriceHtml(fixture).matchAll(
      /data-lp-(price|billed)=["'](monthly|quarter)["'][^>]*>([^<]*)</g,
    )).map(match => ({
      marker: match[1],
      getAttribute: () => match[2],
      textContent: match[3],
    }));
    const before = nodes.map(node => node.textContent);
    const document = {
      querySelectorAll: (selector: string) => nodes.filter(node => selector === `[data-lp-${node.marker}]`),
      getElementById: () => null,
    };
    // Run only these isolated actual browser snippets. No transport, providers,
    // network calls or full document execution are involved.
    new Function("document", "PLANS", "shortMoney", "PHASE2_TIME", `${hydrate}\nrenderConfiguredPrices();`)(
      document, TIRZEPATIDE_LP_PLANS, shortMoney, "about 5 minutes",
    );
    new Function("document", "PLANS", "shortMoney", "quotes", billed!)(
      document, TIRZEPATIDE_LP_PLANS, shortMoney, {},
    );
    expect(nodes.map(node => node.textContent)).toEqual(before);
  });

  it("substitutes simulated shared-config prices rather than hardcoded dollar amounts", async () => {
    vi.resetModules();
    vi.doMock("../shared/tirzepatideLpPlans", () => ({
      TIRZEPATIDE_LP_PLANS: {
        monthly: { name: "Monthly test plan", price: 157.25 },
        quarter: { name: "Quarter test plan", price: 1234 },
      },
    }));
    const { renderTirzepatideLpPriceHtml: configuredRender } = await import("./tirzepatideLpPriceHtml");
    const result = configuredRender(fixture);
    expect(result).toContain('data-lp-price="monthly">$157.25</span>');
    expect(result).toContain("data-lp-price='quarter'>$1,234</strong>");
    expect(result).toContain("Billed $157.25 + shipping at checkout");
    expect(result).toContain("Billed $1,234 + shipping at checkout");
    expect(configuredRender(result)).toBe(result);
  });
});
