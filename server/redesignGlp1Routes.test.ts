import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { registerRedesignGlp1Routes } from "./redesignGlp1Routes";
import catalog from "../client/src/redesign/components/glp1-catalog.json";

const workspace = path.resolve(import.meta.dirname, "../client/src/redesign");
const root = path.join(workspace, "standalone/website");
let server: Server;
let origin: string;
beforeAll(async () => {
  vi.stubEnv("TIRZ_LP_NETVALVE_MODE", "sandbox");
  const app = express();
  registerRedesignGlp1Routes(app, root, true);
  app.use((_req, res) => res.status(404).end());
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing isolated listener");
  origin = `http://127.0.0.1:${address.port}`;
});
afterAll(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); vi.unstubAllEnvs(); });
const post = (action: string, body: unknown, headers: Record<string,string> = {}) => fetch(`${origin}/redesign/_intake-api/${action}`, {
  method: "POST", headers: { Origin: origin, "Content-Type": "application/json", ...headers }, body: JSON.stringify(body)
});

describe("Isolated redesign intake real HTTP contracts", () => {
  it("serves the copied intake with synchronous catalog before context and privacy headers", async () => {
    const response = await fetch(`${origin}/redesign/intake?drug=semaglutide&plan=3-month`);
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html.indexOf("data-mmd-redesign-catalog")).toBeLessThan(html.indexOf("glp1-intake-context.js"));
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow, noarchive");
    expect(response.headers.get("content-security-policy")).toContain("https://tokenfield.uat.sandbox-netvalve.com");
    expect(response.headers.get("content-security-policy")).not.toContain("frame-ancestors");
    expect(html).not.toContain("<script id=\"manus-runtime\"");
  });
  it("canonicalizes only the trailing slash and preserves complete raw metadata", async () => {
    const q = "?drug=semaglutide-drops&plan=1-month&size=15ml&x=%2F%2b&x=1";
    const response = await fetch(`${origin}/redesign/intake/${q}`, {redirect: "manual"});
    expect(response.status).toBe(302); expect(response.headers.get("location")).toBe(`/redesign/intake${q}`);
  });
  it("supports HEAD without a response body", async () => {
    const response = await fetch(`${origin}/redesign/intake`, {method:"HEAD"});
    expect(response.status).toBe(200); expect(await response.text()).toBe("");
  });
  it.each(["POST", "PUT", "DELETE", "PATCH"])("rejects %s on the intake document", async method => {
    const response = await fetch(`${origin}/redesign/intake`, {method});
    expect(response.status).toBe(405); expect(response.headers.get("allow")).toBe("GET, HEAD");
  });
  it.each(["glp1-catalog.json", "glp1-intake-context.js", "glp1-intake-api.js", "glp1-intake-netvalve.js"])("serves exact dedicated %s bytes", async file => {
    const response = await fetch(`${origin}/redesign/_intake-assets/${file}`);
    expect(response.status).toBe(200);
    expect(Buffer.from(await response.arrayBuffer())).toEqual(readFileSync(path.join(workspace, "components", file)));
  });
  it.each(["unknown.js", "redesignGlp1Payment.ts", "glp1-netvalve-adapter.js", "package.json"])("rejects unlisted asset %s", async file => {
    expect((await fetch(`${origin}/redesign/_intake-assets/${file}`)).status).toBe(404);
  });
  it("replaces only the original config placeholder and appends the exact all-CTA adapter", async () => {
    const response = await fetch(`${origin}/redesign/assets/tirzepatide/config.js`);
    const source = readFileSync(path.join(root, "assets/tirzepatide/config.js"), "utf8");
    const adapter = readFileSync(path.join(workspace, "components/glp1-landing-cta.js"), "utf8");
    expect(await response.text()).toBe(source.replace('"#assessment"', '"/redesign/intake"') + "\n" + adapter);
  });
  it.each(["GET", "HEAD", "PUT", "DELETE"])("rejects %s on API actions", async method => {
    expect((await fetch(`${origin}/redesign/_intake-api/quote`, {method})).status).toBe(405);
  });
  it.each(["https://evil.example", "null", "https://evil.example/path", "http://localhost"])("rejects invalid Origin %s before provider imports", async value => {
    expect((await post("quote", {}, {Origin:value})).status).toBe(403);
  });
  it("rejects missing Origin and non-JSON content", async () => {
    expect((await fetch(`${origin}/redesign/_intake-api/quote`, {method:"POST", headers:{"Content-Type":"application/json"}, body:"{}"})).status).toBe(403);
    expect((await fetch(`${origin}/redesign/_intake-api/quote`, {method:"POST", headers:{Origin:origin,"Content-Type":"text/plain"}, body:"{}"})).status).toBe(415);
  });
  it("uses a safe parser response without echoing malformed patient text", async () => {
    const response = await fetch(`${origin}/redesign/_intake-api/quote`, {method:"POST", headers:{Origin:origin,"Content-Type":"application/json"}, body:'{"name":"DEMO_PRIVATE_UNTERMINATED'});
    expect(response.status).toBe(400); expect(await response.text()).not.toContain("DEMO_PRIVATE");
  });
  it("rejects oversized bodies without echoing them", async () => {
    const response = await post("quote", {text:"X".repeat(132000)});
    expect(response.status).toBe(413); expect((await response.text()).length).toBeLessThan(180);
  });
  it.each(Object.values(catalog).flatMap(drug => drug.variants.map(variant => ({drug:drug.id,...variant}))))("quotes exact $drug / $plan / $size catalog price without payment", async item => {
    const response = await post("quote", {drug:item.drug,plan:item.plan,size:item.size,state:"Georgia"});
    expect(response.status).toBe(200);
    const quote = await response.json();
    expect(quote.served).toBe(true); expect(quote.medication_cents).toBe(item.priceCents);
    expect(Math.round(Number(quote.total)*100)).toBe(item.priceCents + Math.round(Number(quote.shipping_fee)*100));
  });
  it.each([
    {drug:"ozempic",plan:"monthly",size:""},
    {drug:"semaglutide-drops",plan:"quarter",size:"15ml"},
    {drug:"tirzepatide-drops",plan:"monthly",size:"30ml"},
    {drug:"liraglutide",plan:"1-month",size:"5ml"},
    {drug:"semaglutide",plan:"monthly",size:"",patient:"NO_EXTRA_HEALTH_FIELD"}
  ])("rejects invalid metadata and extra fields: %j", async item => {
    const response = await post("quote", {...item,state:"Georgia"});
    expect([400,503]).toContain(response.status); expect(await response.text()).not.toContain("NO_EXTRA_HEALTH_FIELD");
  });
  it("blocks all provider-backed actions in the test runtime without loading card fields", async () => {
    const response = await post("config", {demo_mode:false});
    expect(response.status).toBe(503); expect(await response.text()).not.toContain("API key");
  });
  it.each(["/Tirzepatide-LP", "/my-intake", "/intake", "/assets/tirzepatide/config.js"])("does not register existing route %s", async url => {
    expect((await fetch(origin+url)).status).toBe(404);
  });
});

describe("All-CTA supplemental script executes the actual original-link contract", () => {
  it.each(Object.values(catalog).flatMap(drug => drug.variants.map(variant => ({drug:drug.id,...variant}))))("sets header and body CTAs for $drug / $queryPlan / $size", item => {
    const links = ["Get Started", "See If You Qualify →", "Get Started →", "Read our terms"].map(textContent => ({textContent,attrs:{} as Record<string,string>,setAttribute(k:string,v:string){this.attrs[k]=v;}}));
    const events: Record<string,(() => void)[]> = {};
    const selected = {getAttribute(k:string){return k === "data-plan" ? item.queryPlan : k === "data-size" ? item.size : null;}};
    const document = {querySelector(){return selected;},querySelectorAll(){return links;},addEventListener(k:string,f:() => void){(events[k]??=[]).push(f);}};
    vm.runInNewContext(readFileSync(path.join(workspace,"components/glp1-landing-cta.js"),"utf8"),{window:{MMD_DRUG:item.drug},document});
    for(const link of links.slice(0,3)) {
      const url = new URL(link.attrs.href,"https://example.com");
      expect(url.pathname).toBe("/redesign/intake"); expect(url.searchParams.get("drug")).toBe(item.drug);
      expect(url.searchParams.get("plan")).toBe(item.queryPlan); expect(url.searchParams.get("size")??"").toBe(item.size);
    }
    expect(links[3].attrs).toEqual({}); expect(events.click.length).toBe(2);
  });
});
