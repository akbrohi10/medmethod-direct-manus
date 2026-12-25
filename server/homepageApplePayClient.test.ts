import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import { CONSULTATION_APPLE_PAY_SOURCES, isConsultationApplePaySource } from "@shared/consultationApplePay";

const root = resolve(import.meta.dirname, "..");
const componentFiles = {
  modal: "client/src/components/home1/LpConsultationModal2.tsx",
  form: "client/src/components/home1/PayPalPaymentForm.tsx",
  wallet: "client/src/components/home1/PayPalApplePayOption.tsx",
};
const newDepositEntries = [
  { route: "/free-masterclass", source: "/free-masterclass", page: "FreeMasterclass" },
  { route: "/lp/hrt2", source: "/lp/hrt2", page: "LpHrt2" },
  { route: "/lp/hrt3", source: "/lp/hrt3", page: "LpHrt3" },
  { route: "/lp/WL", source: "/lp/WL", page: "LpGlp1" },
  { route: "/redesign/hormone-therapy", source: "/", page: "HormoneDepositForm", redesign: true },
  { route: "/redesign/menopause", source: "/", page: "HormoneDepositForm", redesign: true },
] as const;
type DepositEntry = typeof newDepositEntries[number];
const redesignEntry = (entry: DepositEntry) => "redesign" in entry && entry.redesign;

/** Read existing JSX entry props rather than inventing a replacement route/source map.
 * LpHrt2 intentionally omits landingPage and uses the actual modal's default. */
function existingEntryProps(entry: DepositEntry) {
  const file = redesignEntry(entry)
    ? "client/src/redesign/components/HormoneDepositForm.tsx"
    : `client/src/pages/${entry.page}.tsx`;
  if (redesignEntry(entry)) {
    const bridge = readFileSync(resolve(root, "client/src/redesign/components/hormone-deposit-bridge.js"), "utf8");
    expect(bridge).toContain(`location.pathname !== "${entry.route}"`);
    expect(bridge).toContain('frame.src = "/redesign/_deposit"');
  } else {
    const app = readFileSync(resolve(root, "client/src/App.tsx"), "utf8");
    expect(app).toContain(`<Route path="${entry.route}" component={${entry.page}} />`);
  }
  const ast = ts.createSourceFile(file, readFileSync(resolve(root, file), "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let attributes: ts.JsxAttributes | undefined;
  const visit = (node: ts.Node) => {
    if ((ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) && node.tagName.getText(ast) === "LpConsultationModal2") attributes = node.attributes;
    ts.forEachChild(node, visit);
  };
  visit(ast);
  expect(attributes, `actual modal entry JSX on ${entry.route}`).toBeDefined();
  const props: Record<string, any> = {};
  for (const attribute of attributes!.properties) {
    if (!ts.isJsxAttribute(attribute)) continue;
    const name = attribute.name.getText(ast);
    if (!["landingPage", "startAtPayment", "homepageDemo"].includes(name)) continue;
    const value = attribute.initializer;
    if (!value) props[name] = true;
    else if (ts.isStringLiteral(value)) props[name] = value.text;
    else if (ts.isJsxExpression(value) && value.expression) {
      expect(["true", "false"]).toContain(value.expression.getText(ast));
      props[name] = value.expression.kind === ts.SyntaxKind.TrueKeyword;
    }
  }
  if (redesignEntry(entry)) expect(props).toEqual({ landingPage: "/", startAtPayment: true, homepageDemo: false });
  else expect(props.startAtPayment).toBeUndefined();
  return props;
}
type Node = { type: any; props: any };
function nodes(tree: any): Node[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== "object" || !tree.props) return [];
  return [tree, ...nodes(tree.props.children), ...nodes(tree.props.walletChoice)];
}
function text(tree: any): string {
  if (Array.isArray(tree)) return tree.map(text).join(" ").replace(/\s+/g, " ").trim();
  if (tree == null || typeof tree === "boolean") return "";
  return typeof tree === "object" ? text(tree.props?.children) : String(tree);
}
function find(tree: any, attribute: string): Node {
  const found = nodes(tree).find(node => attribute in node.props);
  expect(found, attribute).toBeDefined();
  return found!;
}
const ticks = async () => { for (let i = 0; i < 24; i++) await Promise.resolve(); };

/** Same in-memory createElement/hook pattern as existing project component tests.
 * Only React's dispatcher and external boundaries are mocked, never payment logic. */
function harness(options: { configured?: boolean; redesign?: boolean; native?: boolean; canMakePayments?: boolean; eligible?: boolean; scriptResolved?: boolean; pending?: boolean; existingScript?: boolean } = {}) {
  const instances = new Map<any, { slots: any[]; deps: any[][]; cleanup: any[] }>();
  let current: any, index = 0;
  let effects: Array<() => void> = [];
  const timers = new Map<number, () => void>();
  let timerId = 0;
  const react: any = {
    Fragment: "Fragment",
    createElement: (type: any, props: any, ...children: any[]) => ({ type, props: { ...props, children } }),
    useState: (initial: any) => {
      const slot = index++, instance = current;
      if (!(slot in instance.slots)) instance.slots[slot] = typeof initial === "function" ? initial() : initial;
      return [instance.slots[slot], (next: any) => { instance.slots[slot] = typeof next === "function" ? next(instance.slots[slot]) : next; }];
    },
    useRef: (initial: any) => { const slot = index++; return current.slots[slot] ??= { current: initial }; },
    useEffect: (effect: () => any, deps?: any[]) => {
      const slot = index++, instance = current, previous = instance.deps[slot];
      if (!deps || !previous || deps.some((dep, i) => !Object.is(dep, previous[i]))) {
        effects.push(() => { instance.cleanup[slot]?.(); instance.cleanup[slot] = effect(); });
      }
      instance.deps[slot] = deps;
    },
    useMemo: (fn: () => any) => fn(),
    useCallback: (fn: any) => fn,
  };
  react.useLayoutEffect = react.useEffect;
  const script = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
  const document = {
    getElementById: vi.fn(() => options.existingScript ? script : null),
    createElement: vi.fn(() => script),
    head: { appendChild: vi.fn() }, body: { dataset: {} },
  };
  const sessions: any[] = [];
  class Session {
    static STATUS_SUCCESS = 1;
    static STATUS_FAILURE = 0;
    static canMakePayments = vi.fn(() => options.native !== false && options.canMakePayments !== false);
    onvalidatemerchant: any;
    onpaymentauthorized: any;
    oncancel: any;
    begin = vi.fn(); abort = vi.fn(); completeMerchantValidation = vi.fn(); completePayment = vi.fn();
    constructor(public version: number, public request: any) { sessions.push(this); }
  }
  const sdk = {
    config: vi.fn(async () => ({ isEligible: options.eligible !== false, countryCode: "US", merchantCapabilities: ["supports3DS"], supportedNetworks: ["visa"] })),
    validateMerchant: vi.fn(async () => ({ merchantSession: "FAKE-MERCHANT-SESSION" })),
    confirmOrder: vi.fn(async () => ({})),
  };
  const window = { ApplePaySession: options.native === false ? undefined : Session, paypal: { Applepay: () => sdk }, location: { assign: vi.fn() }, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  const remember = vi.fn(), arm = vi.fn();
  const cardCreate = vi.fn((_: any, callbacks: any) => callbacks.onSuccess({ orderId: "FAKE-CARD-ORDER", paymentId: 8001 }));
  const walletCreate = vi.fn(async (_: any) => ({ orderId: "FAKE-WALLET-ORDER", paymentId: 8002 }));
  const walletCapture = vi.fn(async (_: any): Promise<any> => ({ success: true, metaLeadLivePayment: true }));
  const cardCapture = { isPending: false, mutate: vi.fn() };
  const captureCard = vi.fn((_: any) => cardCapture);
  const referralMutation = { isPending: false, mutate: vi.fn() };
  const redeemReferral = vi.fn((_: any) => referralMutation);
  const getConfig = vi.fn(() => ({ data: { clientId: "FAKE-CLIENT-ID", mode: "sandbox", activeProvider: "paypal", applePayVaultWebhookConfigured: options.configured !== false }, isLoading: false }));
  const genericMutation = { useMutation: () => ({ isPending: false, mutate: vi.fn() }) };
  const paypal = {
    getPublicClientId: { useQuery: getConfig },
    createOrder: { useMutation: () => ({ isPending: false, mutate: cardCreate }) },
    captureOrder: { useMutation: captureCard },
    createApplePayOrder: { useMutation: () => ({ mutateAsync: walletCreate }) },
    captureApplePayOrder: { useMutation: () => ({ mutateAsync: walletCapture }) },
    scheduleRemainingCharge: genericMutation,
  };
  const cardFieldsForm = { isEligible: vi.fn(() => true), submit: vi.fn(async (): Promise<void> => undefined) };
  const modules: Record<string, any> = {
    react: { __esModule: true, default: react, ...react },
    "@shared/consultationApplePay": { CONSULTATION_APPLE_PAY_SOURCES, isConsultationApplePaySource },
    "@/lib/trpc": { trpc: { paypal, stripe: { scheduleRemainingCharge: genericMutation }, referralCredits: { redeem: { useMutation: redeemReferral } } } },
    "@/lib/metaLeadPaymentHooks": { rememberPaymentLeadProvenance: remember, armVerifiedPaymentLead: arm },
    "@/lib/redesignFlowTheme": { isRedesignFlowTheme: () => options.redesign === true, useRedesignFlowColors: vi.fn() },
    "@paypal/react-paypal-js": { PayPalScriptProvider: "SDK", PayPalCardFieldsProvider: "FIELDS", PayPalCardFieldsForm: "CARD", usePayPalCardFields: () => ({ cardFieldsForm }), usePayPalScriptReducer: () => [{ isPending: options.pending === true, isResolved: options.scriptResolved !== false }] },
    "lucide-react": Object.fromEntries(["CreditCard", "Lock", "X", "Check", "ChevronDown", "Phone"].map(name => [name, name])),
    "sonner": { toast: { success: vi.fn(), error: vi.fn() } },
    "wouter": { useLocation: () => ["/", vi.fn()] },
    "./StripePaymentForm": { default: "STRIPE" },
  };
  const compiled = new Map<string, any>();
  const load = (file: string): any => {
    if (compiled.has(file)) return compiled.get(file);
    const exported: any = {};
    const source = readFileSync(resolve(root, file), "utf8").replaceAll("import.meta.env.DEV", "false");
    const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
    runInNewContext(js, {
      exports: exported, React: react, window, document, console: { log: vi.fn(), error: vi.fn(), warn: vi.fn() },
      fetch: vi.fn(() => { throw Error("External writes prohibited in this test"); }),
      setTimeout: (fn: () => void) => { const id = ++timerId; timers.set(id, fn); return id; },
      clearTimeout: (id: number) => timers.delete(id), setInterval: vi.fn(() => 1), clearInterval: vi.fn(),
      require: (name: string) => {
        if (name === "./PayPalApplePayOption") return { __esModule: true, default: load(componentFiles.wallet) };
        if (name === "./PayPalPaymentForm") return { __esModule: true, default: load(componentFiles.form) };
        if (!(name in modules)) throw Error(`Unmocked module ${name}`);
        return modules[name];
      },
    });
    compiled.set(file, exported.default);
    return exported.default;
  };
  const render = (component: any, props: any): Node => {
    current = instances.get(component) ?? { slots: [], deps: [], cleanup: [] };
    instances.set(component, current); index = 0;
    return component(props);
  };
  const flush = () => { const pending = effects; effects = []; pending.forEach(effect => effect()); };
  const onComplete = vi.fn(), onError = vi.fn(), onPaymentId = vi.fn(), onUseCard = vi.fn(), onAvailableChange = vi.fn();
  const base = { patientName: "Synthetic QA", patientEmail: "fake@example.test", patientPhone: "+15555550100", landingPage: "/", enableApplePay: true, consultationTotalAmountCents: 19900, remainingAmountCents: 14900, referralCreditAmountCents: 0, onComplete, onError, onPaymentId, onUseCard, onAvailableChange };
  return { load, render, flush, base, window, document, timers, sdk, Session, sessions, cardCreate, walletCreate, walletCapture, captureCard, cardCapture, cardFieldsForm, redeemReferral, referralMutation, getConfig, remember, arm, onComplete, onError, onPaymentId, onUseCard, onAvailableChange };
}
function formReady(h: ReturnType<typeof harness>, props: any = {}) {
  const component = h.load(componentFiles.form), allProps = { ...h.base, ...props };
  h.render(component, allProps); h.flush();
  return { component, props: allProps, tree: h.render(component, allProps) };
}
function cardInner(h: ReturnType<typeof harness>, tree: Node) {
  const wrapper = nodes(tree).find(node => node.props.orderId)!;
  expect(wrapper).toBeDefined();
  const provider = h.render(wrapper.type, wrapper.props);
  const inner = nodes(provider).find(node => typeof node.type === "function")!;
  return h.render(inner.type, inner.props);
}
async function walletReady(h: ReturnType<typeof harness>, props: any = {}) {
  const component = h.load(componentFiles.wallet), allProps = { ...h.base, ...props };
  h.render(component, allProps); h.flush(); await ticks();
  return { component, props: allProps, tree: h.render(component, allProps) };
}
function consent(h: ReturnType<typeof harness>, wallet: any) {
  const input = nodes(wallet.tree).find(node => node.type === "input" && node.props.type === "checkbox")!;
  input.props.onChange({ target: { checked: true } });
  wallet.tree = h.render(wallet.component, wallet.props);
}

function modalPaymentReady(h: ReturnType<typeof harness>, overrides: any = {}) {
  const component = h.load(componentFiles.modal);
  const props = { open: true, onClose: vi.fn(), landingPage: "/", startAtPayment: true, ...overrides };
  let tree = h.render(component, props); h.flush();
  const inputs = nodes(find(tree, "data-direct-booking-contact-fields")).filter(node => node.type === "input");
  for (const [i, value] of ["Synthetic QA", "fake@example.test", "5555550100"].entries()) inputs[i].props.onChange({ target: { value } });
  tree = h.render(component, props);
  button(tree, "Continue to Secure Payment").props.onClick();
  const modal = { component, props, tree, payment: undefined as unknown as Node };
  refreshModal(h, modal); h.flush(); refreshModal(h, modal);
  expect(modal.payment.props.checkoutLock).toBeDefined();
  return modal;
}
async function fullIntakePaymentReady(h: ReturnType<typeof harness>, overrides: any = {}) {
  const component = h.load(componentFiles.modal);
  const props = { open: true, onClose: vi.fn(), ...overrides, startAtPayment: false };
  let tree = h.render(component, props);
  // Invoke the original intake's service/question/age/contact handlers, never its internals.
  nodes(tree).find(node => node.type === "button" && text(node).includes("Weight Loss"))!.props.onClick();
  tree = h.render(component, props); button(tree, "Next →").props.onClick();
  for (let step = 1; step <= 3; step++) {
    tree = h.render(component, props);
    nodes(tree).find(node => node.type === "button" && typeof node.props.onClick === "function" && !["Next →", "← Back"].includes(text(node)) && text(node).length > 15)!.props.onClick();
    tree = h.render(component, props); button(tree, "Next →").props.onClick();
  }
  tree = h.render(component, props);
  nodes(tree).filter(node => Array.isArray(node.props.items))[2].props.onSelect(40);
  tree = h.render(component, props); button(tree, "Next →").props.onClick();
  tree = h.render(component, props); button(tree, "Next →").props.onClick();
  tree = h.render(component, props); button(tree, "Skip →").props.onClick();
  tree = h.render(component, props);
  const lead = nodes(tree).find(node => node.props.data?.firstName === "" && typeof node.props.onChange === "function")!;
  lead.props.onChange({ ...lead.props.data, firstName: "Synthetic QA", email: "fake@example.test", phone: "5555550100", transactionalConsent: true });
  tree = h.render(component, props); button(tree, "Next →").props.onClick();
  // The harness rejects fetch locally; no real lead/webhook/message can be sent.
  await ticks();
  const modal = { component, props, tree, payment: undefined as unknown as Node };
  refreshModal(h, modal); h.flush(); refreshModal(h, modal);
  expect(modal.payment.props.checkoutLock).toBeDefined();
  return modal;
}
async function entryModalReady(h: ReturnType<typeof harness>, entry: DepositEntry) {
  const props = existingEntryProps(entry);
  return props.startAtPayment ? modalPaymentReady(h, props) : fullIntakePaymentReady(h, props);
}
async function selectedEntryWallet(h: ReturnType<typeof harness>, modal: ReturnType<typeof modalPaymentReady>) {
  const form = formReady(h, modal.payment.props);
  expect(nodes(form.tree).find(node => node.props.orderId)!.props.orderId).toBe("FAKE-CARD-ORDER");
  const eligible = nodes(form.tree).find(node => node.type === h.load(componentFiles.wallet))!;
  expect(eligible.props.eligibilityOnly).toBe(true);
  await walletReady(h, eligible.props); form.tree = h.render(form.component, form.props);
  const select = find(cardInner(h, form.tree), "data-homepage-select-apple-pay").props.onClick;
  select(); form.tree = h.render(form.component, form.props);
  const selected = nodes(form.tree).find(node => node.type === h.load(componentFiles.wallet))!;
  expect(selected.props.eligibilityOnly).toBe(false);
  const wallet = await walletReady(h, selected.props);
  return { form, wallet, select };
}
function refreshModal(h: ReturnType<typeof harness>, modal: ReturnType<typeof modalPaymentReady>) {
  modal.tree = h.render(modal.component, modal.props);
  modal.payment = nodes(modal.tree).find(node => node.type === h.load(componentFiles.form))!;
}
function button(tree: any, label: string) {
  const found = nodes(tree).find(node => node.type === "button" && text(node) === label);
  expect(found, label).toBeDefined();
  return found!;
}
function closeButton(tree: any) {
  const found = nodes(tree).find(node => node.type === "button" && nodes(node).some(child => child.type === "X"));
  expect(found, "actual modal close button").toBeDefined();
  return found!;
}
function referralReady(h: ReturnType<typeof harness>, modal: ReturnType<typeof modalPaymentReady>) {
  const control = modal.payment.props.referralControl;
  expect(typeof control.type).toBe("function");
  return { component: control.type, props: control.props, tree: h.render(control.type, control.props) };
}
function applyLecture50(h: ReturnType<typeof harness>, referral: ReturnType<typeof referralReady>) {
  nodes(referral.tree).find(node => node.type === "input")!.props.onChange({ target: { value: "lecture50" } });
  referral.tree = h.render(referral.component, referral.props);
  button(referral.tree, "Apply Code").props.onClick();
  referral.tree = h.render(referral.component, referral.props);
}
function cardSubmission(h: ReturnType<typeof harness>, tree: Node) {
  const wrapper = nodes(tree).find(node => node.props.orderId)!;
  expect(wrapper).toBeDefined();
  const provider = h.render(wrapper.type, wrapper.props);
  const innerNode = nodes(provider).find(node => typeof node.type === "function")!;
  const inner = h.render(innerNode.type, innerNode.props);
  const submitNode = nodes(inner).find(node => typeof node.type === "function" && typeof node.props.onSubmit === "function")!;
  expect(submitNode).toBeDefined();
  h.render(submitNode.type, submitNode.props); h.flush();
  const submit = h.render(submitNode.type, submitNode.props);
  expect(submit.props.disabled).toBe(false);
  return { provider, inner, submit };
}

describe("actual shared-deposit modal payment props", () => {
  it.each([
    ["/", true, false, false, true], ["/", true, true, false, false],
    ["/", true, false, true, true], ["/", false, false, false, false],
    ["/masterclass", false, false, false, true], ["/lp/hrt2", true, false, false, true],
    ["/unapproved", true, false, false, false], ["/redesign/weight-loss", true, false, true, false],
  ])("source=%s direct=%s demo=%s redesign=%s enables=%s", async (landingPage, startAtPayment, homepageDemo, redesign, expected) => {
    const h = harness({ redesign: redesign as boolean });
    const props = { landingPage, startAtPayment, homepageDemo };
    const modal = startAtPayment ? modalPaymentReady(h, props) : await fullIntakePaymentReady(h, props);
    expect(modal.payment.props).toMatchObject({ landingPage, enableApplePay: expected, referralCode: undefined });
    if (landingPage === "/" && !homepageDemo) {
      modal.payment.props.referralControl.props.onApplied({ consultationTotalAmount: 14900, depositAmount: 5000, remainingAmount: 9900, referralCreditAmount: 5000, referralCode: "LECTURE50" });
      refreshModal(h, modal);
      expect(modal.payment.props).toMatchObject({ referralCode: "LECTURE50", consultationTotalAmountCents: 14900, remainingAmountCents: 9900 });
    }
  });
  it.each(newDepositEntries)("$route uses its existing entry JSX and actual modal to enable source $source", async entry => {
    const h = harness({ redesign: redesignEntry(entry) }), modal = await entryModalReady(h, entry);
    expect(modal.payment.props).toMatchObject({ landingPage: entry.source, enableApplePay: true, homepageDemo: false, consultationTotalAmountCents: 19900, remainingAmountCents: 14900, referralCreditAmountCents: 0, referralCode: undefined });
    expect(nodes(modal.tree).some(node => "data-direct-booking-contact-fields" in node.props)).toBe(false);
    expect(modal.props.startAtPayment).toBe(redesignEntry(entry));
  });
});

describe("actual payment form selection, gating, and unchanged card fields", () => {
  it("homepage initializes its original card order once and only offers a checked wallet above card fields", async () => {
    const h = harness(), form = formReady(h);
    expect(h.cardCreate).toHaveBeenCalledOnce();
    expect(h.cardCreate.mock.calls[0][0]).toEqual({ patientName: "Synthetic QA", patientEmail: "fake@example.test", patientPhone: "+15555550100", landingPage: "/" });
    expect(h.remember).toHaveBeenCalledWith("paypal", "FAKE-CARD-ORDER", { excluded: true });
    expect(form.tree.props.options.components).toBe("card-fields,applepay");
    const wallet = nodes(form.tree).find(node => node.type === h.load(componentFiles.wallet))!;
    expect(wallet.props).toMatchObject({ landingPage: "/", eligibilityOnly: true });
    expect(nodes(cardInner(h, form.tree)).some(node => "data-homepage-select-apple-pay" in node.props)).toBe(false);
    await walletReady(h, wallet.props);
    form.tree = h.render(form.component, form.props);
    const card = cardInner(h, form.tree), ordered = nodes(card);
    const choice = find(card, "data-homepage-select-apple-pay");
    expect(text(choice)).toBe("Pay with Apple Pay");
    expect(ordered.indexOf(choice)).toBeLessThan(ordered.indexOf(find(card, "data-card-information")));
    choice.props.onClick(); form.tree = h.render(form.component, form.props);
    expect(nodes(form.tree).find(node => node.type === h.load(componentFiles.wallet))!.props.eligibilityOnly).toBe(false);
    expect(nodes(form.tree).some(node => node.props.orderId)).toBe(false);
    expect(h.cardCreate).toHaveBeenCalledOnce(); expect(h.walletCreate).not.toHaveBeenCalled();
    const selectedWallet = nodes(form.tree).find(node => node.type === h.load(componentFiles.wallet))!;
    const walletTree = h.render(selectedWallet.type, selectedWallet.props);
    find(walletTree, "data-masterclass-use-card").props.onClick();
    h.render(form.component, form.props); h.flush();
    const restored = h.render(form.component, form.props);
    expect(nodes(restored).find(node => node.props.orderId)!.props.orderId).toBe("FAKE-CARD-ORDER");
    expect(h.cardCreate).toHaveBeenCalledOnce();
  });
  it("masterclass remains wallet-first; unavailable device falls back to the original card flow", async () => {
    const h = harness({ eligible: false }), form = formReady(h, { landingPage: "/masterclass" });
    expect(h.cardCreate).not.toHaveBeenCalled();
    const wallet = nodes(form.tree).find(node => node.type === h.load(componentFiles.wallet))!;
    expect(wallet.props).toMatchObject({ landingPage: "/masterclass", eligibilityOnly: false });
    await walletReady(h, wallet.props); form.tree = h.render(form.component, form.props);
    find(form.tree, "data-masterclass-select-card").props.onClick(); h.render(form.component, form.props); h.flush();
    expect(h.cardCreate).toHaveBeenCalledOnce();
    expect(text(cardInner(h, h.render(form.component, form.props)))).toContain("Card information");
  });
  it.each([
    [{ configured: false }, {}], [{}, { homepageDemo: true }],
    [{}, { enableApplePay: false }], [{}, { landingPage: "/lp/WL2" }], [{}, { landingPage: "/?prefill=demo" }],
    [{ redesign: true }, { landingPage: "/redesign/weight-loss" }],
  ])("does not load the applepay PayPal SDK or render wallet outside configured allowed non-demo sources: %j %j", (options, props) => {
    const h = harness(options), form = formReady(h, props);
    expect(form.tree.props.options.components).toBe("card-fields");
    expect(nodes(form.tree).some(node => node.type === h.load(componentFiles.wallet))).toBe(false);
    expect(h.sdk.config).not.toHaveBeenCalled(); expect(h.walletCreate).not.toHaveBeenCalled();
  });
  it.each([{ eligible: false }, { native: false }, { scriptResolved: false }, { pending: true }])("never advertises a wallet on unsupported/unresolved eligibility: %j", async options => {
    const h = harness(options), form = formReady(h);
    const wallet = nodes(form.tree).find(node => node.type === h.load(componentFiles.wallet))!;
    await walletReady(h, wallet.props);
    // Simulate the existing SDK failing to load on an unsupported browser.
    for (const timer of [...h.timers.values()]) timer(); await ticks();
    expect(nodes(cardInner(h, h.render(form.component, form.props))).some(node => "data-homepage-select-apple-pay" in node.props)).toBe(false);
    expect(h.walletCreate).not.toHaveBeenCalled();
  });
  it("preserves card prices, original consent, hosted fields, referral control and card capture callbacks", () => {
    const h = harness(), referralControl = { type: "REFERRAL", props: {} };
    const form = formReady(h, { consultationTotalAmountCents: 14900, remainingAmountCents: 9900, referralCreditAmountCents: 5000, referralCode: "LECTURE50", referralControl });
    const card = cardInner(h, form.tree), content = text(card);
    expect(content).toContain("$149"); expect(content).toContain("Remaining $99 due the day of your appointment");
    expect(content).toContain("By providing your card information"); expect(content).toContain("Referral credit applied");
    expect(nodes(card).some(node => node.type === "CARD")).toBe(true); expect(nodes(card)).toContain(referralControl);
    const wrapper = nodes(form.tree).find(node => node.props.orderId)!;
    const provider = h.render(wrapper.type, wrapper.props);
    expect(provider.props.createOrder()).resolves.toBe("FAKE-CARD-ORDER");
    const captureOptions: any = h.captureCard.mock.calls.at(-1)![0];
    captureOptions.onSuccess({ success: true, metaLeadLivePayment: true }, { orderId: "FAKE-CARD-ORDER" });
    expect(h.onComplete).toHaveBeenCalledOnce(); expect(h.arm).toHaveBeenCalledOnce();
  });
});

describe("actual Apple Pay consent, source/referral contract and synchronous authorization guards", () => {
  it.each(["/", "/masterclass"])("sends actual source %s with $50 sheet and disclosed $99 referral balance", async landingPage => {
    const h = harness(), wallet = await walletReady(h, { landingPage, referralCode: "LECTURE50", remainingAmountCents: 9900 });
    expect(text(wallet.tree)).toContain("remaining $99 balance"); expect(text(wallet.tree)).toContain("LECTURE50 applied");
    find(wallet.tree, "data-masterclass-apple-pay-button").props.onClick();
    expect(h.sessions).toHaveLength(0); expect(h.walletCreate).not.toHaveBeenCalled();
    consent(h, wallet);
    const click = find(wallet.tree, "data-masterclass-apple-pay-button").props.onClick;
    click(); click(); expect(h.sessions).toHaveLength(1);
    const session = h.sessions[0];
    expect(session.request.total).toEqual({ label: "MedMethod Direct", type: "final", amount: "50.00" });
    session.onvalidatemerchant({ validationURL: "https://fake.example.test/validate" });
    session.onvalidatemerchant({ validationURL: "https://fake.example.test/validate" });
    session.onpaymentauthorized({ payment: { token: "FAKE-TOKEN" } });
    session.onpaymentauthorized({ payment: { token: "FAKE-TOKEN" } });
    await ticks();
    expect(h.sdk.validateMerchant).toHaveBeenCalledOnce(); expect(h.walletCreate).toHaveBeenCalledOnce();
    expect(h.walletCreate).toHaveBeenCalledWith({ patientName: "Synthetic QA", patientEmail: "fake@example.test", patientPhone: "+15555550100", landingPage, saveForFuture: true, referralCode: "LECTURE50", expectedRemainingAmountCents: 9900 });
    expect(h.walletCapture).toHaveBeenCalledOnce(); expect(session.completePayment).toHaveBeenCalledWith(h.Session.STATUS_SUCCESS);
    expect(h.onComplete).toHaveBeenCalledOnce(); expect(h.arm).toHaveBeenCalledOnce();
    click(); session.onpaymentauthorized({ payment: { token: "FAKE-TOKEN" } }); await ticks();
    expect(h.walletCreate).toHaveBeenCalledOnce(); expect(h.onComplete).toHaveBeenCalledOnce();
  });
  it("defaults to $149 and omits an unapplied referral code", async () => {
    const h = harness(), wallet = await walletReady(h, { remainingAmountCents: undefined });
    expect(text(wallet.tree)).toContain("remaining $149 balance"); consent(h, wallet);
    find(wallet.tree, "data-masterclass-apple-pay-button").props.onClick(); h.sessions[0].onpaymentauthorized({ payment: { token: "FAKE" } }); await ticks();
    expect(h.walletCreate.mock.calls[0][0]).toMatchObject({ expectedRemainingAmountCents: 14900 });
    expect(h.walletCreate.mock.calls[0][0]).not.toHaveProperty("referralCode");
  });
  it.each([{ remainingAmountCents: 9900 }, { referralCode: "LECTURE50" }])("invalidates consent immediately on amount/code change %j and blocks old sheet authorization", async change => {
    const h = harness(), wallet = await walletReady(h); consent(h, wallet);
    const oldClick = find(wallet.tree, "data-masterclass-apple-pay-button").props.onClick;
    oldClick(); wallet.props = { ...wallet.props, ...change }; wallet.tree = h.render(wallet.component, wallet.props);
    expect(nodes(wallet.tree).find(node => node.type === "input")!.props.checked).toBe(false);
    h.sessions[0].onpaymentauthorized({ payment: { token: "FAKE" } }); await ticks();
    expect(h.walletCreate).not.toHaveBeenCalled(); expect(h.sessions[0].completePayment).toHaveBeenCalledWith(h.Session.STATUS_FAILURE);
    h.flush(); wallet.tree = h.render(wallet.component, wallet.props);
    find(wallet.tree, "data-masterclass-apple-pay-button").props.onClick(); expect(h.sessions).toHaveLength(1);
    consent(h, wallet); find(wallet.tree, "data-masterclass-apple-pay-button").props.onClick(); expect(h.sessions).toHaveLength(2);
  });
  it.each([false, undefined, "pending"])("unconfirmed capture %s never completes/arms Meta and cannot retry automatically", async success => {
    const h = harness(); h.walletCapture.mockResolvedValue({ success });
    const wallet = await walletReady(h); consent(h, wallet);
    const click = find(wallet.tree, "data-masterclass-apple-pay-button").props.onClick; click();
    const session = h.sessions[0]; session.onpaymentauthorized({ payment: { token: "FAKE" } }); await ticks();
    expect(session.completePayment).toHaveBeenCalledWith(h.Session.STATUS_FAILURE);
    expect(session.completePayment).not.toHaveBeenCalledWith(h.Session.STATUS_SUCCESS);
    expect(h.onComplete).not.toHaveBeenCalled(); expect(h.arm).not.toHaveBeenCalled();
    expect(h.onError).toHaveBeenCalledWith(expect.stringContaining("Do not make another payment"));
    click(); session.onpaymentauthorized({ payment: { token: "FAKE" } }); await ticks(); expect(h.walletCreate).toHaveBeenCalledOnce();
    wallet.tree = h.render(wallet.component, wallet.props); expect(find(wallet.tree, "data-masterclass-use-card").props.disabled).toBe(true);
  });
  it.each(["create", "confirm", "capture"])("safe %s error does not expose provider detail or replay authorization", async boundary => {
    const h = harness();
    const failure = Error("RAW-PROVIDER-DETAIL-DO-NOT-SHOW");
    if (boundary === "create") h.walletCreate.mockRejectedValue(failure);
    if (boundary === "confirm") h.sdk.confirmOrder.mockRejectedValue(failure);
    if (boundary === "capture") h.walletCapture.mockRejectedValue(failure);
    const wallet = await walletReady(h); consent(h, wallet);
    const click = find(wallet.tree, "data-masterclass-apple-pay-button").props.onClick; click();
    h.sessions[0].onpaymentauthorized({ payment: { token: "FAKE" } }); await ticks(); click();
    expect(h.onComplete).not.toHaveBeenCalled(); expect(h.arm).not.toHaveBeenCalled(); expect(h.walletCreate).toHaveBeenCalledOnce();
    expect(h.onError.mock.calls[0][0]).not.toContain("RAW-PROVIDER");
  });
  it("cancel before authorization offers card fallback without creating an order; stale callbacks cannot charge", async () => {
    const h = harness(), wallet = await walletReady(h); consent(h, wallet);
    find(wallet.tree, "data-masterclass-apple-pay-button").props.onClick();
    h.sessions[0].oncancel(); h.sessions[0].onpaymentauthorized({ payment: { token: "FAKE" } }); await ticks();
    expect(h.onUseCard).toHaveBeenCalledOnce(); expect(h.walletCreate).not.toHaveBeenCalled(); expect(h.onComplete).not.toHaveBeenCalled();
  });
  it("failed merchant validation before authorization offers safe card fallback and rejects stale callbacks", async () => {
    const h = harness(); h.sdk.validateMerchant.mockRejectedValue(Error("RAW-MERCHANT-DETAIL"));
    const wallet = await walletReady(h); consent(h, wallet);
    find(wallet.tree, "data-masterclass-apple-pay-button").props.onClick();
    const session = h.sessions[0];
    session.onvalidatemerchant({ validationURL: "https://fake.example.test/validate" }); await ticks();
    session.onpaymentauthorized({ payment: { token: "FAKE" } }); await ticks();
    expect(session.abort).toHaveBeenCalledOnce(); expect(h.onUseCard).toHaveBeenCalledOnce();
    expect(h.onError.mock.calls[0][0]).not.toContain("RAW-MERCHANT");
    expect(h.walletCreate).not.toHaveBeenCalled(); expect(h.onComplete).not.toHaveBeenCalled();
  });
  it("cancel during uncertain authorization cannot open card fallback or a second session", async () => {
    const h = harness(); let finish!: (value: any) => void;
    h.walletCapture.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const wallet = await walletReady(h); consent(h, wallet);
    const click = find(wallet.tree, "data-masterclass-apple-pay-button").props.onClick; click();
    h.sessions[0].onpaymentauthorized({ payment: { token: "FAKE" } }); await ticks(); h.sessions[0].oncancel(); click();
    expect(h.onUseCard).not.toHaveBeenCalled(); expect(h.sessions).toHaveLength(1);
    finish({ success: false }); await ticks(); expect(h.onComplete).not.toHaveBeenCalled();
  });
  it("an already loaded SDK missing ApplePaySession times out instead of hanging or claiming availability", async () => {
    const h = harness({ native: false, existingScript: true }); await walletReady(h);
    expect(h.document.head.appendChild).not.toHaveBeenCalled();
    expect(h.timers.size).toBe(1); [...h.timers.values()][0](); await ticks();
    expect(h.onAvailableChange).toHaveBeenCalledWith(false);
    expect(h.sdk.config).not.toHaveBeenCalled(); expect(h.walletCreate).not.toHaveBeenCalled();
  });
});

describe("actual combined checkout race boundaries", () => {
  it("same-tick card double tap calls the SDK once and blocks a stale wallet selector throughout deferred capture", async () => {
    const h = harness(), modal = modalPaymentReady(h);
    const form = formReady(h, modal.payment.props);
    const walletNode = nodes(form.tree).find(node => node.type === h.load(componentFiles.wallet))!;
    await walletReady(h, walletNode.props);
    form.tree = h.render(form.component, form.props);
    const card = cardSubmission(h, form.tree);
    const selectWallet = find(card.inner, "data-homepage-select-apple-pay").props.onClick;
    let finishSubmit!: () => void;
    h.cardFieldsForm.submit.mockImplementation(() => new Promise<void>(resolve => { finishSubmit = resolve; }));
    const first = card.submit.props.onClick(), second = card.submit.props.onClick();
    expect(h.cardFieldsForm.submit).toHaveBeenCalledOnce();
    expect(h.cardFieldsForm.submit).toHaveBeenCalledWith({ billingAddress: { countryCode: "US" } });
    expect(modal.payment.props.checkoutLock.isLocked()).toBe(true);
    card.provider.props.onApprove({ orderID: "FAKE-CARD-ORDER" });
    expect(h.cardCapture.mutate).toHaveBeenCalledOnce();
    expect(h.cardCapture.mutate).toHaveBeenCalledWith({ orderId: "FAKE-CARD-ORDER", paymentId: 8001 });
    selectWallet();
    const pending = h.render(form.component, form.props);
    expect(nodes(pending).find(node => node.type === h.load(componentFiles.wallet))!.props.eligibilityOnly).toBe(true);
    expect(nodes(pending).find(node => node.props.orderId)!.props.orderId).toBe("FAKE-CARD-ORDER");
    expect(h.walletCreate).not.toHaveBeenCalled(); expect(h.sessions).toHaveLength(0);
    finishSubmit(); await Promise.all([first, second]);
    selectWallet();
    expect(nodes(h.render(form.component, form.props)).find(node => node.type === h.load(componentFiles.wallet))!.props.eligibilityOnly).toBe(true);
    expect(modal.payment.props.checkoutLock.isLocked()).toBe(true);
  });

  it("a card SDK rejection before approval releases the owned lock and makes Back safe again", async () => {
    const h = harness(), modal = modalPaymentReady(h);
    const form = formReady(h, modal.payment.props), card = cardSubmission(h, form.tree);
    const back = button(modal.tree, "← Back").props.onClick;
    h.cardFieldsForm.submit.mockRejectedValue(Error("synthetic pre-approval SDK rejection"));
    const submit = card.submit.props.onClick();
    expect(modal.payment.props.checkoutLock.isLocked()).toBe(true);
    back(); refreshModal(h, modal); expect(modal.payment).toBeDefined();
    await submit; await ticks();
    expect(modal.payment.props.checkoutLock.isLocked()).toBe(false);
    expect(h.cardCapture.mutate).not.toHaveBeenCalled();
    back(); refreshModal(h, modal);
    expect(nodes(modal.tree).some(node => "data-direct-booking-contact-fields" in node.props)).toBe(true);
    expect(modal.payment).toBeUndefined();
  });

  it.each(["error", "false-result"])("a card SDK rejection after approval and %s capture cannot unlock an uncertain payment", async boundary => {
    const h = harness(), modal = modalPaymentReady(h);
    const form = formReady(h, modal.payment.props), card = cardSubmission(h, form.tree);
    let rejectSubmit!: (error: Error) => void;
    h.cardFieldsForm.submit.mockImplementation(() => new Promise<void>((_, reject) => { rejectSubmit = reject; }));
    const submit = card.submit.props.onClick();
    card.provider.props.onApprove({ orderID: "FAKE-CARD-ORDER" });
    const callbacks = h.captureCard.mock.calls.at(-1)![0];
    if (boundary === "error") callbacks.onError(Error("synthetic capture failure"));
    else callbacks.onSuccess({ success: false }, { orderId: "FAKE-CARD-ORDER" });
    rejectSubmit(Error("synthetic SDK rejection after approval")); await submit; await ticks();
    card.provider.props.onError(Error("synthetic late provider error"));
    expect(modal.payment.props.checkoutLock.isLocked()).toBe(true);
    expect(h.cardCapture.mutate).toHaveBeenCalledOnce();
    expect(h.arm).not.toHaveBeenCalled(); expect(h.window.location.assign).not.toHaveBeenCalled();
    button(modal.tree, "← Back").props.onClick(); refreshModal(h, modal);
    expect(modal.payment).toBeDefined();
    await card.submit.props.onClick(); expect(h.cardFieldsForm.submit).toHaveBeenCalledOnce();
  });

  it("modal Back, close, backdrop and Not Today stale handlers stay blocked while checkout is unresolved; release restores Back", () => {
    const h = harness(), modal = modalPaymentReady(h);
    const back = button(modal.tree, "← Back").props.onClick;
    const close = closeButton(modal.tree).props.onClick;
    const backdrop = modal.tree.props.onClick;
    close(); refreshModal(h, modal);
    const notToday = button(modal.tree, "Not Today").props.onClick;
    button(modal.tree, "Continue Where I Left Off").props.onClick(); refreshModal(h, modal);
    const lock = modal.payment.props.checkoutLock;
    expect(lock.acquire()).toBe(true);
    back(); close(); notToday(); const target = {}; backdrop({ target, currentTarget: target });
    refreshModal(h, modal);
    expect(modal.payment).toBeDefined(); expect(modal.props.onClose).not.toHaveBeenCalled();
    expect(text(modal.tree)).not.toContain("Are you sure you want to leave?");
    expect(button(modal.tree, "← Back").props.disabled).toBe(true);
    expect(closeButton(modal.tree).props.disabled).toBe(true);
    lock.release(); refreshModal(h, modal);
    expect(button(modal.tree, "← Back").props.disabled).toBe(false);
    expect(closeButton(modal.tree).props.disabled).toBe(false);
    back(); refreshModal(h, modal);
    expect(nodes(modal.tree).some(node => "data-direct-booking-contact-fields" in node.props)).toBe(true);
  });

  it("Apple Pay retains the modal-owned lock through deferred authorization, cancel and an unconfirmed capture", async () => {
    const h = harness(), modal = modalPaymentReady(h), lock = modal.payment.props.checkoutLock;
    let finishCapture!: (value: any) => void;
    h.walletCapture.mockImplementation(() => new Promise(resolve => { finishCapture = resolve; }));
    const wallet = await walletReady(h, { checkoutLock: lock }); consent(h, wallet);
    const click = find(wallet.tree, "data-masterclass-apple-pay-button").props.onClick;
    click(); expect(lock.isLocked()).toBe(true);
    const session = h.sessions[0]; session.onpaymentauthorized({ payment: { token: "FAKE-TOKEN" } }); await ticks();
    session.oncancel(); click();
    expect(lock.isLocked()).toBe(true); expect(h.sessions).toHaveLength(1);
    expect(h.onUseCard).not.toHaveBeenCalled(); expect(h.walletCapture).toHaveBeenCalledOnce();
    finishCapture({ success: false }); await ticks();
    expect(lock.isLocked()).toBe(true); expect(h.onComplete).not.toHaveBeenCalled();
    button(modal.tree, "← Back").props.onClick(); refreshModal(h, modal); expect(modal.payment).toBeDefined();
    click(); expect(h.sessions).toHaveLength(1);
  });

  it("Apple Pay preauthorization cancel releases the modal-owned lock and stale authorization cannot create an order", async () => {
    const h = harness(), modal = modalPaymentReady(h), lock = modal.payment.props.checkoutLock;
    const wallet = await walletReady(h, { checkoutLock: lock }); consent(h, wallet);
    find(wallet.tree, "data-masterclass-apple-pay-button").props.onClick(); expect(lock.isLocked()).toBe(true);
    const session = h.sessions[0]; session.oncancel();
    expect(lock.isLocked()).toBe(false); expect(h.onUseCard).toHaveBeenCalledOnce();
    session.onpaymentauthorized({ payment: { token: "STALE-TOKEN" } }); await ticks();
    expect(h.walletCreate).not.toHaveBeenCalled(); expect(h.walletCapture).not.toHaveBeenCalled();
    button(modal.tree, "← Back").props.onClick(); refreshModal(h, modal);
    expect(nodes(modal.tree).some(node => "data-direct-booking-contact-fields" in node.props)).toBe(true);
  });

  it("referral input, Apply and Enter handlers captured before checkout cannot change pricing after the owned lock starts", () => {
    const h = harness(), modal = modalPaymentReady(h), referral = referralReady(h, modal);
    const oldChange = nodes(referral.tree).find(node => node.type === "input")!.props.onChange;
    oldChange({ target: { value: "lecture50" } }); referral.tree = h.render(referral.component, referral.props);
    const input = nodes(referral.tree).find(node => node.type === "input")!;
    const apply = button(referral.tree, "Apply Code").props.onClick;
    expect(modal.payment.props.checkoutLock.acquire()).toBe(true);
    oldChange({ target: { value: "different" } }); apply();
    const preventDefault = vi.fn(); input.props.onKeyDown({ key: "Enter", preventDefault });
    referral.tree = h.render(referral.component, referral.props); refreshModal(h, modal);
    expect(nodes(referral.tree).find(node => node.type === "input")!.props.value).toBe("LECTURE50");
    expect(nodes(referral.tree).find(node => node.type === "input")!.props.disabled).toBe(true);
    expect(button(referral.tree, "Apply Code").props.disabled).toBe(true);
    expect(modal.payment.props).toMatchObject({ consultationTotalAmountCents: 19900, remainingAmountCents: 14900, referralCreditAmountCents: 0, referralCode: undefined });
    expect(h.referralMutation.mutate).not.toHaveBeenCalled();
  });

  it("late referral success, error and onApplied callbacks cannot overwrite settled pricing or referral state after checkout locks", () => {
    const h = harness(), modal = modalPaymentReady(h);
    formReady(h, modal.payment.props); refreshModal(h, modal);
    const referral = referralReady(h, modal); applyLecture50(h, referral);
    expect(h.referralMutation.mutate).toHaveBeenCalledWith({ paymentId: 8001, code: "LECTURE50" });
    const callbacks = h.redeemReferral.mock.calls.at(-1)![0];
    const confirmed = { applied: true, message: "confirmed referral", consultationTotalAmount: 14900, depositAmount: 5000, remainingAmount: 9900, referralCreditAmount: 5000, referralCode: "LECTURE50" };
    callbacks.onSuccess(confirmed); referral.tree = h.render(referral.component, referral.props); h.flush(); refreshModal(h, modal);
    expect(modal.payment.props.checkoutLock.acquire()).toBe(true);
    callbacks.onSuccess({ applied: false, message: "late revoked referral", consultationTotalAmount: 19900, depositAmount: 5000, remainingAmount: 14900, referralCreditAmount: 0, referralCode: null });
    callbacks.onError(Error("late referral error"));
    referral.props.onApplied({ consultationTotalAmount: 19900, depositAmount: 5000, remainingAmount: 14900, referralCreditAmount: 0, referralCode: null });
    referral.tree = h.render(referral.component, referral.props); refreshModal(h, modal);
    expect(modal.payment.props).toMatchObject({ consultationTotalAmountCents: 14900, remainingAmountCents: 9900, referralCreditAmountCents: 5000, referralCode: "LECTURE50" });
    expect(text(referral.tree)).toContain("confirmed referral"); expect(text(referral.tree)).not.toContain("late");
    expect(text(referral.tree)).toContain("Applied"); expect(h.referralMutation.mutate).toHaveBeenCalledOnce();
  });

  it("actual wallet payment ID 8002 never redeems referral credit or replaces the preserved card referral ID 8001", async () => {
    const h = harness(), modal = modalPaymentReady(h);
    let form = formReady(h, modal.payment.props); refreshModal(h, modal);
    const referral = referralReady(h, modal); applyLecture50(h, referral);
    const callbacks = h.redeemReferral.mock.calls.at(-1)![0];
    callbacks.onSuccess({ applied: true, message: "confirmed", consultationTotalAmount: 14900, depositAmount: 5000, remainingAmount: 9900, referralCreditAmount: 5000, referralCode: "LECTURE50" });
    h.flush(); refreshModal(h, modal); form = formReady(h, modal.payment.props);
    const eligible = nodes(form.tree).find(node => node.type === h.load(componentFiles.wallet))!;
    await walletReady(h, eligible.props); form.tree = h.render(form.component, form.props);
    find(cardInner(h, form.tree), "data-homepage-select-apple-pay").props.onClick(); form.tree = h.render(form.component, form.props);
    const selected = nodes(form.tree).find(node => node.type === h.load(componentFiles.wallet))!;
    h.walletCapture.mockResolvedValue({ success: false });
    const wallet = await walletReady(h, selected.props); consent(h, wallet);
    find(wallet.tree, "data-masterclass-apple-pay-button").props.onClick();
    h.sessions[0].onpaymentauthorized({ payment: { token: "FAKE-TOKEN" } }); await ticks(); refreshModal(h, modal);
    expect(h.walletCreate).toHaveBeenCalledOnce();
    expect(h.walletCapture).toHaveBeenCalledWith({ orderId: "FAKE-WALLET-ORDER", paymentId: 8002 });
    expect(modal.payment.props.referralControl.props.paymentId).toBe(8001);
    const updated = referralReady(h, modal); h.flush(); h.render(updated.component, updated.props);
    expect(h.referralMutation.mutate).toHaveBeenCalledOnce();
    expect(h.referralMutation.mutate.mock.calls.every(([variables]) => variables.paymentId === 8001)).toBe(true);
    expect(h.referralMutation.mutate.mock.calls.some(([variables]) => variables.paymentId === 8002)).toBe(false);
    expect(modal.payment.props.referralCode).toBe("LECTURE50");
  });

  it("actual combined form propagates LECTURE50's $99 wallet balance and completes its verified wallet result once", async () => {
    const h = harness(), modal = modalPaymentReady(h), referral = referralReady(h, modal);
    applyLecture50(h, referral); refreshModal(h, modal);
    const complete = vi.fn(), paymentId = vi.fn();
    const form = formReady(h, { ...modal.payment.props, onComplete: complete, onPaymentId: paymentId });
    const eligible = nodes(form.tree).find(node => node.type === h.load(componentFiles.wallet))!;
    expect(eligible.props).toMatchObject({ remainingAmountCents: 9900, referralCode: "LECTURE50" });
    await walletReady(h, eligible.props); form.tree = h.render(form.component, form.props);
    find(cardInner(h, form.tree), "data-homepage-select-apple-pay").props.onClick(); form.tree = h.render(form.component, form.props);
    const selected = nodes(form.tree).find(node => node.type === h.load(componentFiles.wallet))!;
    expect(selected.props).toMatchObject({ remainingAmountCents: 9900, referralCode: "LECTURE50", eligibilityOnly: false });
    const wallet = await walletReady(h, selected.props);
    expect(text(wallet.tree)).toContain("remaining $99 balance"); expect(text(wallet.tree)).toContain("LECTURE50 applied");
    consent(h, wallet); find(wallet.tree, "data-masterclass-apple-pay-button").props.onClick();
    const session = h.sessions[0]; session.onpaymentauthorized({ payment: { token: "FAKE-TOKEN" } }); await ticks();
    expect(h.walletCreate).toHaveBeenCalledWith(expect.objectContaining({ referralCode: "LECTURE50", expectedRemainingAmountCents: 9900 }));
    expect(paymentId).toHaveBeenCalledWith(8002); expect(complete).toHaveBeenCalledOnce();
    expect(session.completePayment).toHaveBeenCalledWith(h.Session.STATUS_SUCCESS); expect(h.arm).toHaveBeenCalledOnce();
    session.onpaymentauthorized({ payment: { token: "STALE-TOKEN" } }); await ticks();
    expect(h.walletCreate).toHaveBeenCalledOnce(); expect(complete).toHaveBeenCalledOnce();
  });

  it("a pending actual referral redemption blocks wallet start until its pricing result is settled", async () => {
    const h = harness(), modal = modalPaymentReady(h);
    let form = formReady(h, modal.payment.props); refreshModal(h, modal);
    const referral = referralReady(h, modal);
    h.referralMutation.mutate.mockImplementation(() => { h.referralMutation.isPending = true; });
    applyLecture50(h, referral); h.flush(); refreshModal(h, modal);
    expect(h.referralMutation.mutate).toHaveBeenCalledOnce();
    const lock = modal.payment.props.checkoutLock;
    expect(lock.acquire()).toBe(false); expect(lock.isLocked()).toBe(false);
    form = formReady(h, modal.payment.props);
    const eligible = nodes(form.tree).find(node => node.type === h.load(componentFiles.wallet))!;
    await walletReady(h, eligible.props); form.tree = h.render(form.component, form.props);
    find(cardInner(h, form.tree), "data-homepage-select-apple-pay").props.onClick(); form.tree = h.render(form.component, form.props);
    const selected = nodes(form.tree).find(node => node.type === h.load(componentFiles.wallet))!;
    expect(selected.props.eligibilityOnly).toBe(false);
    const wallet = await walletReady(h, selected.props); consent(h, wallet);
    const click = find(wallet.tree, "data-masterclass-apple-pay-button").props.onClick;
    click(); expect(h.sessions).toHaveLength(0); expect(h.walletCreate).not.toHaveBeenCalled();
    h.referralMutation.isPending = false;
    h.redeemReferral.mock.calls.at(-1)![0].onSuccess({ applied: true, message: "confirmed", consultationTotalAmount: 14900, depositAmount: 5000, remainingAmount: 9900, referralCreditAmount: 5000, referralCode: "LECTURE50" });
    referral.tree = h.render(referral.component, referral.props); h.flush(); refreshModal(h, modal);
    click(); expect(h.sessions).toHaveLength(1); expect(lock.isLocked()).toBe(true);
    h.sessions[0].oncancel(); expect(lock.isLocked()).toBe(false);
    expect(h.walletCreate).not.toHaveBeenCalled();
  });
});

describe("new approved shared-form entries: actual wallet and card fallback", () => {
  it("loads the real shared helper with exactly the approved source identifiers", () => {
    expect(CONSULTATION_APPLE_PAY_SOURCES).toEqual(["/", "/masterclass", "/free-masterclass", "/lp/hrt2", "/lp/hrt3", "/lp/WL"]);
    for (const source of CONSULTATION_APPLE_PAY_SOURCES) expect(isConsultationApplePaySource(source)).toBe(true);
    for (const source of [undefined, null, "/lp/WL2", "/LP/WL", "/lp/wl", "/lp/hrt2/", "/redesign/hormone-therapy", "/redesign/menopause", "/redesign/weight-loss", "/?prefill=demo", "/other"]) expect(isConsultationApplePaySource(source)).toBe(false);
  });

  it.each(newDepositEntries)("$route remains card-first, selects only an eligible wallet, saves explicit 149-dollar consent and completes once with source $source", async entry => {
    const h = harness({ redesign: redesignEntry(entry) }), modal = await entryModalReady(h, entry);
    const originalComplete = modal.payment.props.onComplete, complete = vi.fn(originalComplete);
    modal.payment.props.onComplete = complete;
    const { form, wallet } = await selectedEntryWallet(h, modal);
    expect(h.cardCreate).toHaveBeenCalledOnce();
    expect(h.cardCreate).toHaveBeenCalledWith(expect.objectContaining({ landingPage: entry.source }), expect.any(Object));
    expect(form.tree.props.options.components).toBe("card-fields,applepay");
    expect(wallet.props).toMatchObject({ landingPage: entry.source, remainingAmountCents: 14900, referralCode: undefined });
    expect(nodes(form.tree).some(node => node.props.orderId)).toBe(false);
    expect(text(wallet.tree)).toContain("securely save this Apple Pay payment method through PayPal");
    expect(text(wallet.tree)).toContain("automatically charge the remaining $149 balance on the day of my appointment");
    const checkbox = nodes(wallet.tree).find(node => node.type === "input" && node.props.type === "checkbox")!;
    expect(checkbox.props.checked).toBe(false);
    find(wallet.tree, "data-masterclass-apple-pay-button").props.onClick();
    expect(h.sessions).toHaveLength(0); expect(h.walletCreate).not.toHaveBeenCalled();
    consent(h, wallet);
    const click = find(wallet.tree, "data-masterclass-apple-pay-button").props.onClick;
    click(); click(); expect(h.sessions).toHaveLength(1);
    expect(modal.payment.props.checkoutLock.isLocked()).toBe(true);
    const session = h.sessions[0];
    expect(session.request.total).toEqual({ label: "MedMethod Direct", type: "final", amount: "50.00" });
    expect(session.request.currencyCode).toBe("USD");
    session.onvalidatemerchant({ validationURL: "https://fake.example.test/validate" });
    session.onvalidatemerchant({ validationURL: "https://fake.example.test/validate" });
    session.onpaymentauthorized({ payment: { token: "FAKE-TOKEN" } });
    session.onpaymentauthorized({ payment: { token: "FAKE-TOKEN" } });
    await ticks();
    expect(h.sdk.validateMerchant).toHaveBeenCalledOnce(); expect(h.sdk.confirmOrder).toHaveBeenCalledOnce();
    expect(h.walletCreate).toHaveBeenCalledOnce();
    expect(h.walletCreate).toHaveBeenCalledWith({ patientName: "Synthetic QA", patientEmail: "fake@example.test", patientPhone: redesignEntry(entry) ? "(555) 555-0100" : "5555550100", landingPage: entry.source, saveForFuture: true, expectedRemainingAmountCents: 14900 });
    expect(h.walletCreate.mock.calls[0][0]).not.toHaveProperty("referralCode");
    expect(h.walletCapture).toHaveBeenCalledOnce();
    expect(h.walletCapture).toHaveBeenCalledWith({ orderId: "FAKE-WALLET-ORDER", paymentId: 8002 });
    expect(session.completePayment).toHaveBeenCalledWith(h.Session.STATUS_SUCCESS);
    expect(complete).toHaveBeenCalledOnce(); expect(h.arm).toHaveBeenCalledOnce();
    expect(h.referralMutation.mutate).not.toHaveBeenCalled();
    click(); session.onpaymentauthorized({ payment: { token: "STALE-TOKEN" } }); await ticks();
    expect(h.walletCreate).toHaveBeenCalledOnce(); expect(h.walletCapture).toHaveBeenCalledOnce(); expect(complete).toHaveBeenCalledOnce();
  });

  const unconfirmedCases = newDepositEntries.flatMap(entry => ["false", "missing", "pending", "error"].map(outcome => ({ ...entry, outcome })));
  it.each(unconfirmedCases)("$route $outcome capture keeps the shared lock against card switching, close/reopen and duplicate callbacks", async entry => {
    const h = harness({ redesign: redesignEntry(entry) }), modal = await entryModalReady(h, entry);
    const complete = vi.fn(modal.payment.props.onComplete); modal.payment.props.onComplete = complete;
    const lock = modal.payment.props.checkoutLock;
    const back = button(modal.tree, "← Back").props.onClick, close = closeButton(modal.tree).props.onClick, backdrop = modal.tree.props.onClick;
    const { form, wallet, select } = await selectedEntryWallet(h, modal);
    const useCard = find(wallet.tree, "data-masterclass-use-card").props.onClick;
    let finish!: (value: any) => void, reject!: (error: Error) => void;
    h.walletCapture.mockImplementation(() => new Promise((resolve, fail) => { finish = resolve; reject = fail; }));
    consent(h, wallet);
    const click = find(wallet.tree, "data-masterclass-apple-pay-button").props.onClick;
    click(); click();
    const session = h.sessions[0];
    session.onpaymentauthorized({ payment: { token: "FAKE-TOKEN" } });
    session.onpaymentauthorized({ payment: { token: "FAKE-TOKEN" } }); await ticks();
    expect(h.walletCreate).toHaveBeenCalledOnce(); expect(h.walletCapture).toHaveBeenCalledOnce();
    expect(lock.isLocked()).toBe(true); expect(complete).not.toHaveBeenCalled();
    useCard(); select(); back(); close();
    const target = {}; backdrop({ target, currentTarget: target });
    modal.props = { ...modal.props, open: false }; h.render(modal.component, modal.props); h.flush();
    modal.props = { ...modal.props, open: true }; refreshModal(h, modal); h.flush(); refreshModal(h, modal);
    expect(modal.payment).toBeDefined(); expect(modal.props.onClose).not.toHaveBeenCalled();
    expect(text(modal.tree)).not.toContain("Are you sure you want to leave?");
    expect(button(modal.tree, "← Back").props.disabled).toBe(true); expect(closeButton(modal.tree).props.disabled).toBe(true);
    expect(nodes(h.render(form.component, form.props)).some(node => node.props.orderId)).toBe(false);
    session.oncancel(); click(); expect(h.sessions).toHaveLength(1);
    if (entry.outcome === "error") reject(Error("RAW-CAPTURE-DETAIL-DO-NOT-SHOW"));
    else finish({ success: entry.outcome === "false" ? false : entry.outcome === "pending" ? "pending" : undefined });
    await ticks();
    expect(session.completePayment).toHaveBeenCalledWith(h.Session.STATUS_FAILURE);
    expect(session.completePayment).not.toHaveBeenCalledWith(h.Session.STATUS_SUCCESS);
    expect(lock.isLocked()).toBe(true); expect(complete).not.toHaveBeenCalled(); expect(h.arm).not.toHaveBeenCalled();
    expect(h.window.location.assign).not.toHaveBeenCalled();
    wallet.tree = h.render(wallet.component, wallet.props);
    expect(text(wallet.tree)).toContain("Do not make another payment"); expect(text(wallet.tree)).not.toContain("RAW-CAPTURE");
    expect(find(wallet.tree, "data-masterclass-use-card").props.disabled).toBe(true);
    useCard(); click(); session.onpaymentauthorized({ payment: { token: "STALE-TOKEN" } }); await ticks();
    expect(h.sessions).toHaveLength(1); expect(h.walletCreate).toHaveBeenCalledOnce(); expect(h.walletCapture).toHaveBeenCalledOnce();
    expect(h.cardCreate).toHaveBeenCalledOnce(); expect(h.cardCapture.mutate).not.toHaveBeenCalled();
    expect(nodes(h.render(form.component, form.props)).some(node => node.props.orderId)).toBe(false);
    back(); close(); refreshModal(h, modal); expect(modal.payment).toBeDefined();
  });

  const fallbackCases = newDepositEntries.flatMap(entry => [
    { label: "missing matching vault webhook", options: { configured: false } },
    { label: "unsupported merchant", options: { eligible: false } },
    { label: "missing native device SDK", options: { native: false } },
    { label: "device cannot make payments", options: { canMakePayments: false } },
    { label: "unresolved PayPal SDK", options: { scriptResolved: false } },
  ].map(fallback => ({ ...entry, ...fallback })));
  it.each(fallbackCases)("$route preserves original card checkout with $label", async entry => {
    const h = harness({ redesign: redesignEntry(entry), ...entry.options }), modal = await entryModalReady(h, entry);
    const form = formReady(h, modal.payment.props);
    const candidate = nodes(form.tree).find(node => node.type === h.load(componentFiles.wallet));
    if (candidate) { await walletReady(h, candidate.props); for (const timer of [...h.timers.values()]) timer(); await ticks(); }
    form.tree = h.render(form.component, form.props);
    const card = cardInner(h, form.tree);
    expect(h.cardCreate).toHaveBeenCalledOnce();
    expect(nodes(card).some(node => node.type === "CARD")).toBe(true);
    expect(text(card)).toContain("Remaining $149 due the day of your appointment");
    expect(text(card)).toContain("By providing your card information");
    expect(nodes(card).some(node => "data-homepage-select-apple-pay" in node.props)).toBe(false);
    expect(h.walletCreate).not.toHaveBeenCalled(); expect(h.sessions).toHaveLength(0);
    const wrapper = nodes(form.tree).find(node => node.props.orderId)!;
    const provider = h.render(wrapper.type, wrapper.props);
    expect(provider.props.style).toEqual(redesignEntry(entry) ? { input: { color: "#06263B" }, ".invalid": { color: "#00756B" }, ".valid": { color: "#003B3E" } } : undefined);
    if ("configured" in entry.options) {
      expect(form.tree.props.options.components).toBe("card-fields"); expect(candidate).toBeUndefined(); expect(h.sdk.config).not.toHaveBeenCalled();
    }
  });

  it.each(newDepositEntries)("$route demo payment form never loads or creates an Apple Pay wallet", entry => {
    const h = harness({ redesign: redesignEntry(entry) });
    const form = formReady(h, { landingPage: entry.source, homepageDemo: true });
    expect(nodes(form.tree).some(node => node.type === h.load(componentFiles.wallet))).toBe(false);
    if (entry.source === "/") expect(form.tree.props.options.components).toBe("card-fields");
    else expect(text(form.tree)).toContain("Live payment is disabled for this test");
    expect(h.sdk.config).not.toHaveBeenCalled(); expect(h.walletCreate).not.toHaveBeenCalled(); expect(h.sessions).toHaveLength(0);
  });

  it.each(newDepositEntries)("$route shared modal lock rejects same-tick double card submit and stale wallet selection", async entry => {
    const h = harness({ redesign: redesignEntry(entry) }), modal = await entryModalReady(h, entry);
    const form = formReady(h, modal.payment.props), candidate = nodes(form.tree).find(node => node.type === h.load(componentFiles.wallet))!;
    await walletReady(h, candidate.props); form.tree = h.render(form.component, form.props);
    const card = cardSubmission(h, form.tree), select = find(card.inner, "data-homepage-select-apple-pay").props.onClick;
    let finish!: () => void;
    h.cardFieldsForm.submit.mockImplementation(() => new Promise<void>(resolve => { finish = resolve; }));
    const first = card.submit.props.onClick(), second = card.submit.props.onClick();
    expect(h.cardFieldsForm.submit).toHaveBeenCalledOnce(); expect(modal.payment.props.checkoutLock.isLocked()).toBe(true);
    card.provider.props.onApprove({ orderID: "FAKE-CARD-ORDER" }); card.provider.props.onApprove({ orderID: "FAKE-CARD-ORDER" });
    expect(h.cardCapture.mutate).toHaveBeenCalledOnce();
    select(); button(modal.tree, "← Back").props.onClick(); closeButton(modal.tree).props.onClick(); refreshModal(h, modal);
    expect(modal.payment).toBeDefined(); expect(modal.props.onClose).not.toHaveBeenCalled();
    let pending = h.render(form.component, form.props);
    expect(nodes(pending).find(node => node.type === h.load(componentFiles.wallet))!.props.eligibilityOnly).toBe(true);
    expect(nodes(pending).find(node => node.props.orderId)!.props.orderId).toBe("FAKE-CARD-ORDER");
    finish(); await Promise.all([first, second]); select();
    pending = h.render(form.component, form.props);
    expect(nodes(pending).find(node => node.type === h.load(componentFiles.wallet))!.props.eligibilityOnly).toBe(true);
    expect(modal.payment.props.checkoutLock.isLocked()).toBe(true);
    expect(h.walletCreate).not.toHaveBeenCalled(); expect(h.sessions).toHaveLength(0);
  });

  it.each(newDepositEntries)("$route preauthorization cancel releases only its owned lock, restores the same card order and rejects stale authorization", async entry => {
    const h = harness({ redesign: redesignEntry(entry) }), modal = await entryModalReady(h, entry);
    const { form, wallet } = await selectedEntryWallet(h, modal), lock = modal.payment.props.checkoutLock;
    consent(h, wallet); find(wallet.tree, "data-masterclass-apple-pay-button").props.onClick(); expect(lock.isLocked()).toBe(true);
    const session = h.sessions[0]; session.oncancel(); expect(lock.isLocked()).toBe(false);
    session.onpaymentauthorized({ payment: { token: "STALE-TOKEN" } }); await ticks();
    form.tree = h.render(form.component, form.props); h.flush(); form.tree = h.render(form.component, form.props);
    expect(nodes(form.tree).find(node => node.props.orderId)!.props.orderId).toBe("FAKE-CARD-ORDER");
    expect(h.cardCreate).toHaveBeenCalledOnce(); expect(h.walletCreate).not.toHaveBeenCalled(); expect(h.walletCapture).not.toHaveBeenCalled();
    button(modal.tree, "← Back").props.onClick(); refreshModal(h, modal); expect(modal.payment).toBeUndefined();
  });
});
