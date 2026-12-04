import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";

// Offline source/renderer QA only: never evaluate the full intake bundle, start a
// browser/server, fetch images, or import provider/submission/integration modules.
// The baseline commit matches the independently supplied baseline/index.html.
const root = resolve(import.meta.dirname, "..");
const baselineCommit = "51c28a7c8d4c4952149aa7f3a2a17085f4460d92";
const htmlPath = "client/intake/index.html";
const cssPath = "client/public/intake/medication-selection.css";
const selfPath = "server/intakeMedicationCompactUi.test.ts";
const fixturePath = "server/fixtures/intakeMedicationCompactUi.json";
const baselineHtmlSHA = "765001224ce1054a41b667bb916d4558c6471667c673a6cd123b4fcdcfd68d9b";
const approvedRendererSHA = "af6775ea820070cc39c7bbe64282baa371494647fd470a4c3859440850473c2a";
const git = (...args: string[]) => execFileSync("git", args, {
  cwd: root, encoding: "utf8", maxBuffer: 16 * 1024 * 1024,
});
const read = (path: string) => readFileSync(resolve(root, path), "utf8");
const historical = (path: string) => git("show", `${baselineCommit}:${path}`);
const sha256 = (input: string) => createHash("sha256").update(input).digest("hex");
const html = read(htmlPath);
const beforeHtml = historical(htmlPath);
const catalogSource = read("shared/treatmentCatalog.json");
const fixture = JSON.parse(read(fixturePath)) as {
  baselineSHA256: string; baselineCommit: string; rendererBefore: string;
  rendererAfter: string; stylesheetInsertion: string; managedImages: Record<string, string>;
  selectionImages: Record<string, string>;
};

type Spec = { label: string; value: string };
type Option = {
  value: string; name: string; price: string; images: { intake?: string | null };
  imageAlt?: string; image?: string | null; supply?: string;
  note?: string | null; pricingNote?: string | null; specs?: Spec[];
  productInformation?: string | null; [key: string]: unknown;
};
type Catalog = { glp1: { options: Option[]; notSure: { value: string; name: string; helper: string } } };
const catalog = JSON.parse(catalogSource) as Catalog;
const approved = [
  { value: "compounded_semaglutide", name: "Compounded Semaglutide", price: "$129/month — fixed price", note: null, pricingNote: null,
    specs: [{ label: "Vial size", value: "2.5–12.5 mg vial" }, { label: "Form", value: "Injection (multidose vial)" }] },
  { value: "compounded_tirzepatide", name: "Compounded Tirzepatide", price: "$149 to $299/month", note: null, pricingNote: "Price varies by dose.",
    specs: [{ label: "Vial size", value: "10–60 mg vial" }, { label: "Form", value: "Injection (multidose vial)" }] },
  { value: "compounded_liraglutide", name: "Compounded Liraglutide", price: "$115", note: "28-day supply", pricingNote: null,
    specs: [{ label: "Strength", value: "6mg/mL" }, { label: "Form", value: "Injection (multidose vial)" }] },
  { value: "wegovy_direct_novocare", name: "Wegovy® Pen — Direct from NovoCare®", price: "$349/month — fixed price", note: "Four single-dose, prefilled pens", pricingNote: null,
    specs: [{ label: "Dose per Pen", value: "0.25–2.4 mg" }] },
  { value: "wegovy_pill_direct_novocare", name: "Wegovy® Pill — Direct from NovoCare®", price: "$149 to $299/month", note: null, pricingNote: "Price varies by dose.",
    specs: [{ label: "Strength", value: "1.5–25 mg" }] },
  { value: "zepbound_kwikpen_direct_lillydirect", name: "Zepbound® KwikPen — Direct from LillyDirect®", price: "$299 to $449/month", note: "Four prefilled pens", pricingNote: "Price varies by dose.",
    specs: [{ label: "Dose per Pen", value: "2.5–15 mg" }] },
  { value: "foundayo_pill_direct_lillydirect", name: "Foundayo® Pill — Direct from LillyDirect®", price: "$149 to $299/month", note: null, pricingNote: "Price varies by dose.",
    specs: [{ label: "Strength", value: "0.8–17.2 mg" }] },
];
const ids = approved.map(option => option.value);

function rendererSource(input: string) {
  const matches = [...input.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
    .filter(match => match[1].includes("function Le("));
  if (matches.length !== 1) throw new Error("Expected one inline script containing Le.");
  const match = matches[0];
  const offset = match.index! + match[0].indexOf(">") + 1;
  return { offset, file: ts.createSourceFile("intake-renderer.js", match[1], ts.ScriptTarget.Latest, true, ts.ScriptKind.JS) };
}
const currentRenderer = rendererSource(html);
const beforeRenderer = rendererSource(beforeHtml);
function namedFunction(renderer: ReturnType<typeof rendererSource>, name: string) {
  const matches = renderer.file.statements.filter((statement): statement is ts.FunctionDeclaration =>
    ts.isFunctionDeclaration(statement) && statement.name?.text === name);
  if (matches.length !== 1) throw new Error(`Expected one top-level renderer function ${name}.`);
  const node = matches[0];
  return { text: node.getText(renderer.file), start: renderer.offset + node.getStart(renderer.file), end: renderer.offset + node.end };
}
function factory(source: string) {
  const renderer = rendererSource(source);
  return runInNewContext(`${namedFunction(renderer, "MmdIntakeTreatmentOption").text}; MmdIntakeTreatmentOption;`,
    { window: { MMD_TREATMENT_CATALOG: catalog } }, { timeout: 1000 }) as (option: Option) => Option;
}
const options = catalog.glp1.options.map(factory(html));

// Discover the added seven-key constant by its structure, not by a guessed name.
// Restrict it to a literal map (optionally Object.freeze) before VM evaluation.
function imageDeclarations() {
  const oldNames = new Set(beforeRenderer.file.statements.filter(ts.isVariableStatement)
    .flatMap(statement => statement.declarationList.declarations.map(declaration => declaration.name.getText(beforeRenderer.file))));
  return currentRenderer.file.statements.filter(ts.isVariableStatement).filter(statement =>
    statement.declarationList.declarations.some(declaration => !oldNames.has(declaration.name.getText(currentRenderer.file))));
}
function imageMap() {
  const statements = imageDeclarations();
  if (statements.length !== 1) throw new Error("Expected one newly added literal medication image-map constant; update only this seam if its approved shape changes.");
  const statement = statements[0];
  if (!(statement.declarationList.flags & ts.NodeFlags.Const) || statement.declarationList.declarations.length !== 1)
    throw new Error("The image mapping must be one const declaration.");
  const declaration = statement.declarationList.declarations[0];
  if (!ts.isIdentifier(declaration.name) || !declaration.initializer) throw new Error("Expected an identifier and literal initializer.");
  let initializer = declaration.initializer;
  if (ts.isCallExpression(initializer) && initializer.expression.getText(currentRenderer.file) === "Object.freeze" && initializer.arguments.length === 1)
    initializer = initializer.arguments[0];
  if (!ts.isObjectLiteralExpression(initializer)) throw new Error("Image mapping must be a literal object, not executable initialization.");
  const entries = initializer.properties.map(property => {
    if (!ts.isPropertyAssignment(property) || !ts.isStringLiteralLike(property.initializer) ||
      !(ts.isStringLiteralLike(property.name) || ts.isIdentifier(property.name)))
      throw new Error("Image entries must be literal keys and string paths.");
    return [property.name.text, property.initializer.text] as const;
  });
  if (entries.length !== 7 || new Set(entries.map(([key]) => key)).size !== 7 ||
    entries.some(([key]) => !ids.includes(key))) throw new Error("Image map must contain exactly the seven unchanged medication IDs.");
  return { statement, name: declaration.name.text, entries, source: statement.getText(currentRenderer.file) };
}

// JSX objects retain actual onClick closures. Only the four explicitly extracted
// local functions and the literal image map execute; all other globals are absent.
type Node = { type: string | ((props: Record<string, unknown>) => Tree); props: Record<string, any> };
type Tree = Node | Tree[] | string | number | null | undefined | boolean;
const jsx = (type: Node["type"], props: Node["props"]) => ({ type, props });
function expand(tree: Tree): Tree {
  if (Array.isArray(tree)) return tree.map(expand);
  if (!tree || typeof tree !== "object") return tree;
  if (typeof tree.type === "function") return expand(tree.type(tree.props));
  return { ...tree, props: { ...tree.props, children: expand(tree.props.children) } };
}
function nodes(tree: Tree): Node[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== "object") return [];
  return [tree, ...nodes(tree.props.children)];
}
function text(tree: Tree): string {
  if (Array.isArray(tree)) return tree.map(text).join("");
  if (tree === null || tree === undefined || typeof tree === "boolean") return "";
  if (typeof tree !== "object") return String(tree);
  return text(tree.props.children);
}
const hasClass = (node: Node, name: string) => String(node.props.className ?? "").split(/\s+/).includes(name);
const byClass = (tree: Tree, name: string) => nodes(tree).filter(node => hasClass(node, name));
const selectButtons = (tree: Tree) => nodes(tree).filter(node => node.type === "button" && typeof node.props["aria-pressed"] === "boolean");
const screen = { treatment_note: "SYNTHETIC treatment note", why_ask: "SYNTHETIC why we ask" };
function render(value: unknown, source = html) {
  const renderer = rendererSource(source);
  const writes: unknown[] = [];
  const onChange = vi.fn();
  // Baseline can be exercised without any new declaration; no guessed mapping name.
  const addedMap = source === html ? imageDeclarations().map(statement => statement.getText(currentRenderer.file)).join("\n") : "";
  if (addedMap) imageMap(); // Validate literal-only initialization before evaluating.
  const functions = ["MmdIntakeImageSources", "Ie", "MmdIntakeMedicationDetails", "Le"].map(name => namedFunction(renderer, name).text).join("\n");
  const runtime = runInNewContext(`${addedMap}\n${functions}\n({Le,Ie});`, {
    p: source === html ? options : catalog.glp1.options.map(factory(source)), m: catalog.glp1.notSure,
    M: { jsx, jsxs: jsx, Fragment: "fragment" },
    N: (props: Record<string, unknown>) => jsx("why-ask-stub", props),
    l: { useState: (initial: unknown) => [initial, (next: unknown) => writes.push(next)], useEffect: () => undefined },
  }, { timeout: 1000 }) as { Le: (props: Record<string, unknown>) => Tree; Ie: (props: Record<string, unknown>) => Tree };
  return { tree: expand(runtime.Le({ screen, value, onChange })), onChange, writes };
}

function cssLink(input: string) {
  const links = [...input.matchAll(/<link\b[^>]*>/gi)].filter(match => /\/intake\/medication-selection\.css/.test(match[0]));
  if (links.length !== 1) throw new Error("Expected one medication-selection stylesheet link.");
  const link = links[0];
  if (!/\brel=["']stylesheet["']/.test(link[0]) ||
    !/\bhref=["']\/intake\/medication-selection\.css\?v=[A-Za-z0-9._-]+["']/.test(link[0]))
    throw new Error("Expected a versioned local stylesheet link.");
  return { text: link[0], start: link.index!, end: link.index! + link[0].length };
}
function inverseApprovedHtml(input: string) {
  const map = imageMap();
  // The fixture is not trusted to define arbitrary replacement boundaries: its
  // old side must be baseline Le alone and its new side exactly the literal map
  // plus current Le alone. Ie and every other function remain outside this seam.
  if (fixture.baselineSHA256 !== baselineHtmlSHA || fixture.baselineCommit !== baselineCommit ||
    fixture.rendererBefore !== namedFunction(beforeRenderer, "Le").text ||
    sha256(fixture.rendererAfter) !== approvedRendererSHA ||
    fixture.rendererAfter !== map.source + namedFunction(currentRenderer, "Le").text ||
    fixture.stylesheetInsertion !== "\n" + cssLink(html).text)
    throw new Error("Fixture must describe only the independently pinned approved Le and stylesheet seams.");
  cssLink(input); // Reject duplicate/malformed links before the exact substitution.
  let restored = input;
  for (const [approvedSource, baselineSource] of [
    [fixture.rendererAfter, fixture.rendererBefore], [fixture.stylesheetInsertion, ""],
  ]) {
    if (restored.split(approvedSource).length - 1 !== 1) throw new Error("Missing or duplicated exact approved source seam.");
    restored = restored.replace(approvedSource, baselineSource);
  }
  return restored;
}

// 24 focused cases after it.each expansion: seven display contracts, eight
// selection callbacks, and nine UI/scope guards. Tests intentionally remain red
// if scope/content contracts drift; no historical fixture helpers or rewrites.
describe("compact illustrated GLP-1 medication selection — current source only", () => {
  it("pins the supplied baseline and freezes shared catalogs, including HRT and canonical review images", () => {
    expect(sha256(beforeHtml)).toBe(baselineHtmlSHA);
    expect(catalogSource).toBe(historical("shared/treatmentCatalog.json"));
    expect(read("client/public/treatment-catalog.js")).toBe(historical("client/public/treatment-catalog.js"));
    expect(catalog.glp1.options.map(option => option.value)).toEqual(ids);
    expect(catalog.glp1.notSure).toEqual({ value: "not_sure", name: "I'm not sure", helper: "I would like a recommendation" });
  });

  it.each(approved)("preserves the full approved $value display contract and canonical option data", expected => {
    const canonical = catalog.glp1.options.find(option => option.value === expected.value)!;
    const beforeCatalog = JSON.stringify(catalog);
    const mapped = factory(html)(canonical);
    expect(mapped).toEqual(factory(beforeHtml)(canonical));
    expect(mapped).toMatchObject({ ...expected, productInformation: null, image: canonical.images.intake, imageAlt: canonical.imageAlt });
    expect(JSON.stringify(catalog)).toBe(beforeCatalog);
  });

  it.each([...ids, "not_sure"])("emits only the original scalar selection $0 and renders exactly one selected button", selected => {
    const first = render(undefined);
    const buttons = selectButtons(first.tree);
    expect(buttons).toHaveLength(8);
    expect(first.onChange).not.toHaveBeenCalled();
    const index = selected === "not_sure" ? 0 : ids.indexOf(selected) + 1;
    buttons[index].props.onClick();
    expect(first.onChange.mock.calls).toEqual([[selected]]);
    const next = render(selected);
    const nextButtons = selectButtons(next.tree);
    expect(nextButtons.filter(button => button.props["aria-pressed"])).toHaveLength(1);
    expect(nextButtons[index].props["aria-pressed"]).toBe(true);
    expect(next.onChange).not.toHaveBeenCalled();
    // Choosing another option replaces the scalar value; no array or toggle payload.
    const replacement = selected === "not_sure" ? ids[0] : "not_sure";
    nextButtons[selected === "not_sure" ? 1 : 0].props.onClick();
    expect(next.onChange.mock.calls).toEqual([[replacement]]);
  });

  it("never autoselects for undefined, empty, null, invalid, or array-shaped values", () => {
    for (const value of [undefined, "", null, "unknown", [ids[0], ids[1]]]) {
      const result = render(value);
      expect(selectButtons(result.tree).filter(button => button.props["aria-pressed"])).toHaveLength(0);
      expect(result.onChange).not.toHaveBeenCalled();
      expect(result.writes).toEqual([]);
    }
  });

  it("keeps the exact unsure wording, selected-only cost confirmation, treatment note, and Why we ask seam", () => {
    const empty = render("").tree;
    const selected = render("not_sure").tree;
    for (const tree of [empty, selected]) {
      const unsure = byClass(tree, "treatment-unsure")[0];
      expect(text(byClass(unsure, "choice-title")[0])).toBe("I'm not sure – Dr. Al-Deek, recommend for me");
      expect(text(unsure)).toContain("She'll recommend the best option for you.");
      expect(text(byClass(tree, "treatment-note")[0])).toBe(screen.treatment_note);
      expect(nodes(tree).find(node => node.type === "why-ask-stub")?.props.text).toBe(screen.why_ask);
    }
    expect(byClass(empty, "medication-cost-confirmation")).toHaveLength(0);
    const confirmation = byClass(selected, "medication-cost-confirmation");
    expect(confirmation).toHaveLength(1);
    expect(confirmation[0].props["aria-live"]).toBe("polite");
    expect(text(confirmation[0])).toBe("Dr. Al-Deek will confirm the exact medication cost by text before anything is prescribed or charged, and she approves it first.");
  });

  it("renders seven compact cards with grouped title/Rx, exact secondary-name reassembly, and unchanged visible details", () => {
    const tree = render("").tree;
    expect(byClass(tree, "treatment-interest")).toHaveLength(1);
    expect(byClass(tree, "glp1-medication-selection")).toHaveLength(1);
    const cards = byClass(tree, "medication-card");
    expect(cards).toHaveLength(7);
    cards.forEach((card, index) => {
      const expected = approved[index];
      const titles = byClass(card, "choice-title");
      const rx = byClass(card, "pill").filter(node => text(node) === "Rx");
      expect(titles).toHaveLength(1);
      expect(rx).toHaveLength(1);
      const [primary, secondary] = expected.name.split(" — ");
      expect(text(titles[0])).toBe(primary);
      if (secondary) {
        const secondaryNodes = nodes(card).filter(node => node.type === "span" && text(node) === ` — ${secondary}`);
        expect(secondaryNodes.length).toBeGreaterThan(0);
        expect(text(titles[0]) + text(secondaryNodes[0])).toBe(expected.name);
      } else expect(text(titles[0])).toBe(expected.name);
      expect(nodes(card).some(node => {
        const descendants = nodes(node);
        return descendants.includes(titles[0]) && descendants.includes(rx[0]) && byClass(node, "choice-price").length === 0;
      }), `${expected.value}: title and Rx share a header without price/details`).toBe(true);
      expect(byClass(card, "choice-price").map(text)).toEqual([expected.price]);
      expect(byClass(card, "medication-detail").map(text)).toEqual(expected.specs.map(spec => `${spec.label}: ${spec.value}`));
      expect(byClass(card, "medication-dose-note").map(text)).toEqual(expected.pricingNote ? [expected.pricingNote] : []);
      if (expected.note) expect(text(card)).toContain(expected.note);
      expect(nodes(card).filter(node => node.type === "img")).toHaveLength(1);
    });
  });

  it("uses seven distinct same-origin selection image paths only in Le without mutating the catalog/review option images", () => {
    const map = imageMap();
    expect(map.entries.map(([key]) => key).sort()).toEqual([...ids].sort());
    expect(new Set(map.entries.map(([, path]) => path)).size).toBe(7);
    expect(Object.fromEntries(map.entries)).toEqual(fixture.selectionImages);
    const beforeOptions = JSON.stringify(options);
    for (const [id, path] of map.entries) {
      expect(path).toMatch(/^\/api\/intake\/assets\/intake-selection-[A-Za-z0-9._-]+\.webp$/i);
      expect(path).toBe(fixture.managedImages[id].replace("/manus-storage/public/", "/api/intake/assets/"));
      expect(path).not.toBe(catalog.glp1.options.find(option => option.value === id)!.images.intake);
      const image = nodes(byClass(render("").tree, "medication-card")[ids.indexOf(id)]).find(node => node.type === "img")!;
      expect(image.props.src).toBe(path);
      expect(image.props.alt).toBe(catalog.glp1.options.find(option => option.value === id)!.imageAlt);
    }
    expect(JSON.stringify(options)).toBe(beforeOptions);
    // Outside the literal declaration, only Le may reference the map identifier.
    const users = currentRenderer.file.statements.filter(statement => {
      let found = false;
      const visit = (node: ts.Node) => { if (ts.isIdentifier(node) && node.text === map.name) found = true; ts.forEachChild(node, visit); };
      visit(statement);
      return found;
    });
    expect(users.filter(statement => statement !== map.statement).map(statement => ts.isFunctionDeclaration(statement) ? statement.name?.text : "non-function")).toEqual(["Le"]);
    expect(namedFunction(currentRenderer, "MmdIntakeImageSources").text).toBe(namedFunction(beforeRenderer, "MmdIntakeImageSources").text);
    expect(namedFunction(currentRenderer, "Ie").text).toBe(namedFunction(beforeRenderer, "Ie").text);
    expect(namedFunction(currentRenderer, "MmdIntakeMedicationDetails").text).toBe(namedFunction(beforeRenderer, "MmdIntakeMedicationDetails").text);
  });

  it("preserves Ie default sources, alt text, fallback lifecycle, and null-image behavior for unchanged plan-review callers", () => {
    function imageHarness(source: string) {
      let value = 0;
      let deps: unknown[] | undefined;
      const renderer = rendererSource(source);
      const image = runInNewContext(`${namedFunction(renderer, "MmdIntakeImageSources").text}\n${namedFunction(renderer, "Ie").text}\nIe;`, {
        M: { jsx, jsxs: jsx },
        l: { useState: () => [value, (next: any) => { value = typeof next === "function" ? next(value) : next; }],
          useEffect: (effect: () => void, next: unknown[]) => { if (!deps || next.some((entry, index) => entry !== deps![index])) { effect(); deps = next; } } },
      }, { timeout: 1000 }) as (props: { option: Option }) => Tree;
      return (option: Option) => expand(image({ option }));
    }
    for (const option of options) {
      const current = imageHarness(html), before = imageHarness(beforeHtml);
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const actual = current(option), expected = before(option);
        expect(nodes(actual).filter(node => node.type === "img").map(node => [node.props.src, node.props.alt]))
          .toEqual(nodes(expected).filter(node => node.type === "img").map(node => [node.props.src, node.props.alt]));
        nodes(actual).find(node => node.type === "img")?.props.onError();
        nodes(expected).find(node => node.type === "img")?.props.onError();
      }
      expect(current({ ...option, image: null })).toBeNull();
    }
  });

  it("links one cache-versioned local stylesheet and scopes every added selector to .treatment-interest, never .plan-review", () => {
    const cssSource = read(cssPath);
    expect(cssLink(html).text).toContain(`/intake/medication-selection.css?v=${sha256(cssSource).slice(0, 8)}`);
    const css = cssSource.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css).not.toMatch(/\.plan-review\b|@import\b|@font-face\b|@keyframes\b/);
    const selectorGroups = [...css.matchAll(/(?:^|[{}])\s*([^{}]+)\{/g)].map(match => match[1].trim()).filter(group => !group.startsWith("@"));
    expect(selectorGroups.length).toBeGreaterThan(0);
    for (const group of selectorGroups) {
      // These layouts need no functional selector comma; reject it rather than
      // accidentally splitting :is(...) and concealing an unscoped branch.
      expect(group).not.toMatch(/:(?:is|where|not|has)\([^)]*,/);
      for (const selector of group.split(",")) {
        const scoped = selector.trim();
        const medicationStage = ".stage:has(> .treatment-interest.glp1-medication-selection)";
        expect(scoped === medicationStage || /^\.treatment-interest(?:[\s.:#\[>+~]|$)/.test(scoped), selector).toBe(true);
      }
    }
    // Existing focus-visible styles remain byte-frozen by the full HTML inverse;
    // do not require redundant new focus declarations or disable inherited ones.
    expect(css).not.toMatch(/outline\s*:\s*(?:none|0)\s*[;}]/i);
  });

  it("restores every HTML byte outside Le, one literal image map, and one CSS link, and exposes unrelated edits", () => {
    const restored = inverseApprovedHtml(html);
    expect(restored).toBe(beforeHtml);
    expect(sha256(restored)).toBe(baselineHtmlSHA);
    expect(inverseApprovedHtml(html.replace("<title>MMD Intake Form</title>", "<title>UNAPPROVED</title>"))).not.toBe(beforeHtml);
    expect(inverseApprovedHtml(html + "\n<!-- UNAPPROVED -->\n")).not.toBe(beforeHtml);
    expect(() => inverseApprovedHtml(html + cssLink(html).text)).toThrow();
    // Full equality also freezes w04 wiring/summary formatting, questionnaire
    // navigation, plan-review renderer, every inline style, and all integrations.
  });

  it("permits only the authorized selection UI and exactly pinned same-origin public-image repair, with no media or historical fixture changes", () => {
    const changed = git("diff", "--name-only", baselineCommit).trim().split("\n").filter(Boolean);
    const untracked = git("ls-files", "--others", "--exclude-standard").trim().split("\n").filter(Boolean);
    const imageProxy = "server/intakeMedicationImageAssets.ts";
    expect(sha256(historical(imageProxy))).toBe("81cd913ff6faec9446fd01b3c1ca395252741fbba9705150f4a98ce46e6e2b1e");
    expect(sha256(read(imageProxy))).toBe("691e30c2d80a7e0142b574ad23226daf8f2b616147fdd561269f8c1677506f0e");
    const allowed = new Set([htmlPath, cssPath, selfPath, fixturePath, imageProxy, "server/intakeMedicationSelectionAssets.test.ts"]);
    const paths = [...new Set([...changed, ...untracked])];
    expect(paths.filter(path => !allowed.has(path))).toEqual([]);
    expect(paths.filter(path => /\.(?:png|jpe?g|webp|gif|svg|avif)$/i.test(path))).toEqual([]);
  });
});
