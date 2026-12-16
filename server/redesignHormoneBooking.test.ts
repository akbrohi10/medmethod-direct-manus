import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { prepareRedesignPreviewHtml, registerRedesignPreviewRoutes } from "./redesignPreview";
import { replaceRedesignReserveForm } from "./redesignReserveActions";
import { applyRedesignSupplementsLink } from "./redesignSupplementsLink";

const workspace = path.resolve(import.meta.dirname, "../client/src/redesign");
const root = path.join(workspace, "standalone/website");
const source = readFileSync(path.join(root, "hormone-therapy.html"), "utf8");
const bridge = readFileSync(path.join(workspace, "components/hormone-deposit-bridge.js"), "utf8");
const files = new Set<string>(JSON.parse(readFileSync(path.join(workspace, "import-manifest.json"), "utf8")).files.map((f: {path: string}) => f.path));
const html = prepareRedesignPreviewHtml(source, files, "hormone-therapy.html");
const servers: Server[] = [];
let origin: string, production: string;
beforeAll(async () => {
  for (const enabled of [true, false]) {
    const app = express();
    registerRedesignPreviewRoutes(app, enabled ? root : "/missing-source", enabled);
    const server = createServer(app); servers.push(server);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing test listener");
    if (enabled) origin = `http://127.0.0.1:${address.port}`;
    else production = `http://127.0.0.1:${address.port}`;
  }
});
afterAll(async () => { await Promise.all(servers.map(s => new Promise<void>(resolve => { s.closeAllConnections(); s.close(() => resolve()); }))); });

function guardHarness(page = "hormone-therapy.html") {
  const handlers: Record<string, (event: any) => void> = {};
  const output = prepareRedesignPreviewHtml(source, files, page);
  vm.runInNewContext(output.match(/<script data-mmd-redesign-preview>([\s\S]*?)<\/script>/)![1], {
    document: { baseURI: "https://preview.example/redesign/hormone-therapy", addEventListener: (type: string, callback: any) => { handlers[type] = callback; } },
    URL, location: { origin: "https://preview.example" }, alert: () => {},
  });
  return {
    blocked(href: string, approved = true) {
      let blocked = false;
      handlers.click({ target: { closest: () => ({ getAttribute: (name: string) => name === "href" ? href : approved ? "approved" : null }) }, preventDefault: () => { blocked = true; }, stopImmediatePropagation() {} });
      return blocked;
    },
    submitBlocked() {
      let blocked = false; handlers.submit({ preventDefault: () => { blocked = true; }, stopImmediatePropagation() {} }); return blocked;
    },
  };
}

function bridgeHarness(pathname = "/redesign/hormone-therapy") {
  const docHandlers: Record<string, (event: any) => void> = {}, winHandlers: Record<string, (event: any) => void> = {};
  const children: any[] = [], created: any[] = [], navigations: string[] = [];
  const trigger = { focused: 0, focus() { this.focused++; } };
  const body = { style: { overflow: "scroll" }, appendChild(node: any) { children.push(node); } };
  vm.runInNewContext(bridge, {
    URL, location: { pathname, origin: "https://preview.example", assign: (value: string) => navigations.push(value) },
    document: {
      body, addEventListener: (type: string, callback: any, capture: boolean) => { expect(capture).toBe(true); docHandlers[type] = callback; },
      createElement(tag: string) {
        const node: any = {
          tag, style: {}, attrs: {}, events: {}, contentWindow: { location: { href: "https://preview.example/redesign/_deposit" } },
          setAttribute(key: string, value: string) { this.attrs[key] = value; }, appendChild(child: any) { this.child = child; },
          addEventListener(type: string, callback: any) { this.events[type] = callback; }, focus() {},
          remove() { children.splice(children.indexOf(this), 1); },
        };
        created.push(node); return node;
      },
    },
    window: { addEventListener: (type: string, callback: any) => { winHandlers[type] = callback; } },
  });
  return {
    children, created, body, trigger, navigations, docHandlers,
    click(approved = true) {
      let prevented = false;
      docHandlers.click?.({ target: { closest: () => approved ? trigger : null }, preventDefault: () => { prevented = true; }, stopImmediatePropagation() {} });
      return prevented;
    },
    message(type = "mmd-redesign-deposit-close", messageOrigin = "https://preview.example", messageSource?: any) {
      winHandlers.message?.({ origin: messageOrigin, source: messageSource ?? children[0]?.child.contentWindow, data: { type } });
    },
  };
}

describe("Approved hormone draft CTA wiring", () => {
  it("wires all four deposit links and all four free-call links, including the Reserve actions", async () => {
    const response = await fetch(origin + "/redesign/hormone-therapy");
    expect(await response.text()).toBe(html);
    expect(html.match(/href="\/redesign\/_deposit" data-mmd-redesign-deposit="approved"/g)).toHaveLength(4);
    expect(html.match(/href="\/care-team-booking" data-mmd-redesign-care-call="approved"/g)).toHaveLength(4);
    expect(html).toContain('data-track="hormone-therapy_form_call"');
  });
  it("preserves original inline CSS and scripts outside the approved Reserve replacement and CTA wiring", () => {
    const baseline = prepareRedesignPreviewHtml(replaceRedesignReserveForm(source, "hormone-therapy.html"), files);
    const restored = html
      .replace(/\n<script data-mmd-redesign-hormone-booking>[\s\S]*?<\/script>/, "")
      .replace('    if (link.getAttribute("data-mmd-redesign-care-call") === "approved" && target.origin === location.origin && target.pathname === "/care-team-booking" && !target.search && !target.hash) return;\n', "")
      .replace(/ href="\/redesign\/_deposit" data-mmd-redesign-deposit="approved"/g, ' href="#book"')
      .replace(/ href="\/care-team-booking" data-mmd-redesign-care-call="approved"/g, ' href="tel:+18883627011"');
    expect(restored).toBe(baseline);
  });
  it.each(["index.html", "care-team.html", "weight-loss.html", "tirzepatide.html"])("does not change other draft responses: %s", file => {
    const original = readFileSync(path.join(root, file), "utf8");
    expect(prepareRedesignPreviewHtml(original, files, file)).toBe(applyRedesignSupplementsLink(prepareRedesignPreviewHtml(original, files), file));
  });
  it("does not apply approved attributes or bridge to an identical CTA on another page", () => {
    const other = prepareRedesignPreviewHtml(source, files, "weight-loss.html");
    expect(other).not.toContain("data-mmd-redesign-deposit");
    expect(other).not.toContain("data-mmd-redesign-care-call");
    expect(other).not.toContain("data-mmd-redesign-hormone-booking");
  });
  it("serves the isolated child without the App template, trackers, or a copied checkout", async () => {
    const response = await fetch(origin + "/redesign/_deposit");
    expect(response.status).toBe(200);
    expect(response.headers.get("x-robots-tag")).toContain("noindex");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("cache-control")).toBe("no-store");
    const document = await response.text();
    expect(document).toContain("/src/redesign/components/HormoneDepositForm.tsx");
    expect(document).not.toMatch(/src\/main|GTM-|hotjar|fbq|gtm\.medmethoddirect|dataLayer/);
    const entry = readFileSync(path.join(workspace, "components/HormoneDepositForm.tsx"), "utf8");
    expect(entry).toContain('import LpConsultationModal2 from "@/components/home1/LpConsultationModal2"');
    expect(entry).toContain('<LpConsultationModal2 open onClose={close} landingPage="/" startAtPayment homepageDemo={false} />');
    expect(entry).toContain('import "@/index.css"');
    expect(entry).toContain('credentials: "include"');
    expect(entry).not.toMatch(/import.*\bApp\b|paypal\.createOrder|stripe\.createDepositIntent|cardNumber|captureOrder/);
  });
  it.each(["/redesign/_deposit", "/redesign/hormone-therapy"])("does not expose the authorized UI in production: %s", async route => {
    expect((await fetch(production + route)).status).toBe(404);
  });
  it.each(["POST", "PUT", "DELETE"])("rejects writes to the new child: %s", async method => {
    expect((await fetch(origin + "/redesign/_deposit", { method })).status).toBe(405);
  });
  it("supports an empty-body child HEAD", async () => {
    const response = await fetch(origin + "/redesign/_deposit", { method: "HEAD" });
    expect(response.status).toBe(200); expect(await response.text()).toBe("");
  });
  it("allows only marked exact care-call links while keeping prototype submissions blocked", () => {
    const guard = guardHarness();
    expect(guard.blocked("/care-team-booking")).toBe(false);
    expect(guard.blocked("/care-team-booking", false)).toBe(true);
    expect(guard.submitBlocked()).toBe(true);
  });
  it.each(["/care-team-booking?x=1", "/care-team-booking#x", "https://other.example/care-team-booking", "tel:+18883627011", "/", "/api/trpc/paypal.createOrder"])("retains other navigation blocks: %s", href => {
    expect(guardHarness().blocked(href)).toBe(true);
  });
  it("does not allow even marked care links on another draft", () => { expect(guardHarness("weight-loss.html").blocked("/care-team-booking")).toBe(true); });
});

describe("Actual overlay script state and message trust", () => {
  it("opens one masked full-screen child and suppresses duplicate opens", () => {
    const h = bridgeHarness(); expect(h.click()).toBe(true); h.click();
    expect(h.children).toHaveLength(1); expect(h.created).toHaveLength(2);
    expect(h.body.style.overflow).toBe("hidden");
    expect(h.children[0].attrs["aria-modal"]).toBe("true");
    expect(h.children[0].attrs).toHaveProperty("data-hj-suppress");
    expect(h.children[0].child.src).toBe("/redesign/_deposit");
    expect(h.children[0].child.referrerPolicy).toBe("no-referrer");
  });
  it("closes, restores scrolling/focus and creates a fresh instance on reopen", () => {
    const h = bridgeHarness(); h.click(); const old = h.children[0].child;
    h.message(); expect(h.children).toHaveLength(0); expect(h.body.style.overflow).toBe("scroll"); expect(h.trigger.focused).toBe(1);
    h.click(); expect(h.children[0].child).not.toBe(old); h.message("mmd-redesign-deposit-close", "https://preview.example", old.contentWindow);
    expect(h.children).toHaveLength(1);
  });
  it.each(["https://evil.example", "null"])("ignores an untrusted origin: %s", value => {
    const h = bridgeHarness(); h.click(); h.message("mmd-redesign-deposit-close", value); expect(h.children).toHaveLength(1);
  });
  it("ignores wrong-window and unknown messages", () => {
    const h = bridgeHarness(); h.click(); h.message("mmd-redesign-deposit-close", "https://preview.example", {}); h.message("unknown");
    expect(h.children).toHaveLength(1); expect(h.navigations).toHaveLength(0);
  });
  it("hands the shared modal's exact care-call action to its parent", () => {
    const h = bridgeHarness(); h.click(); h.message("mmd-redesign-deposit-care-call"); expect(h.navigations).toEqual(["/care-team-booking"]);
  });
  it.each(["/thank-you", "/thanks-payment?paymentId=mock"])("preserves an existing confirmation handoff: %s", destination => {
    const h = bridgeHarness(); h.click(); const frame = h.children[0].child;
    frame.contentWindow.location.href = "https://preview.example" + destination; frame.events.load(); expect(h.navigations).toEqual([destination]);
  });
  it.each(["https://other.example/thank-you", "https://preview.example/other", "https://preview.example/redesign/_deposit"])("does not hand off an arbitrary child address: %s", destination => {
    const h = bridgeHarness(); h.click(); const frame = h.children[0].child;
    frame.contentWindow.location.href = destination; frame.events.load(); expect(h.navigations).toHaveLength(0);
  });
  it("does not start on another draft or react to unapproved clicks", () => {
    expect(bridgeHarness("/redesign/weight-loss").docHandlers).toEqual({});
    const h = bridgeHarness(); h.click(false); expect(h.children).toHaveLength(0);
  });
});

describe("Menopause draft reuses the approved homepage popup", () => {
  const menopauseSource = readFileSync(path.join(root, "menopause.html"), "utf8");
  const menopauseHtml = prepareRedesignPreviewHtml(menopauseSource, files, "menopause.html");
  it("serves all four deposit and four call links with the same existing overlay", async () => {
    const response = await fetch(origin + "/redesign/menopause");
    expect(await response.text()).toBe(menopauseHtml);
    expect(menopauseHtml.match(/href="\/redesign\/_deposit" data-mmd-redesign-deposit="approved"/g)).toHaveLength(4);
    expect(menopauseHtml.match(/href="\/care-team-booking" data-mmd-redesign-care-call="approved"/g)).toHaveLength(4);
    expect(menopauseHtml).toContain('data-track="menopause_form_call"');
    expect(menopauseHtml).toContain(bridge);
    expect(response.headers.get("content-security-policy")).toContain("frame-src 'self'");
    expect(response.headers.get("content-security-policy")).toContain("connect-src 'none'");
  });
  it("preserves the complete original design and scripts through an exact response inverse", () => {
    const restored = menopauseHtml
      .replace(/\n<script data-mmd-redesign-hormone-booking>[\s\S]*?<\/script>/, "")
      .replace('    if (link.getAttribute("data-mmd-redesign-care-call") === "approved" && target.origin === location.origin && target.pathname === "/care-team-booking" && !target.search && !target.hash) return;\n', "")
      .replace(/ href="\/redesign\/_deposit" data-mmd-redesign-deposit="approved"/g, ' href="#book"')
      .replace(/ href="\/care-team-booking" data-mmd-redesign-care-call="approved"/g, ' href="tel:+18883627011"');
    expect(restored).toBe(prepareRedesignPreviewHtml(replaceRedesignReserveForm(menopauseSource, "menopause.html"), files));
  });
  it("does not wire a different page's CTA prefix", () => {
    const unrelated = prepareRedesignPreviewHtml(source, files, "menopause.html");
    const anchors = (unrelated.match(/<a\b[^>]*>/g) || []).join("\n");
    expect(anchors).not.toContain('data-mmd-redesign-deposit="approved"');
    expect(anchors).not.toContain('data-mmd-redesign-care-call="approved"');
  });
  it("allows only the exact marked care-call destination and still blocks prototype submissions", () => {
    const guard = guardHarness("menopause.html");
    expect(guard.blocked("/care-team-booking")).toBe(false);
    expect(guard.blocked("/care-team-booking", false)).toBe(true);
    expect(guard.blocked("/care-team-booking?x=1")).toBe(true);
    expect(guard.blocked("https://other.example/care-team-booking")).toBe(true);
    expect(guard.submitBlocked()).toBe(true);
  });
  it("opens, rejects untrusted close, closes, and reopens a fresh instance on menopause", () => {
    const h = bridgeHarness("/redesign/menopause");
    h.click(); h.click(); expect(h.children).toHaveLength(1);
    const old = h.children[0].child;
    h.message("mmd-redesign-deposit-close", "https://other.example"); expect(h.children).toHaveLength(1);
    h.message(); expect(h.children).toHaveLength(0); expect(h.trigger.focused).toBe(1);
    h.click(); expect(h.children[0].child).not.toBe(old); expect(h.children[0].child.src).toBe("/redesign/_deposit");
  });
  it("preserves the shared modal's exact care-call handoff on menopause", () => {
    const h = bridgeHarness("/redesign/menopause"); h.click(); h.message("mmd-redesign-deposit-care-call");
    expect(h.navigations).toEqual(["/care-team-booking"]);
  });
  it("keeps menopause unavailable when registration is explicitly disabled", async () => { expect((await fetch(production + "/redesign/menopause")).status).toBe(404); });
});
