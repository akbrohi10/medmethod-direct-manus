import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
const page = readFileSync(resolve(import.meta.dirname, "../client/public/tirzepatide-lp.html"), "utf8");
describe("tirzepatide LP transport integration", () => {
  it("uses secure PayPal containers and never reads raw card values", () => {
    expect(page).toContain('id="cardNum"'); expect(page).toContain('id="cardExp"'); expect(page).toContain('id="cardCvc"');
    expect(page).not.toMatch(/<input[^>]+id="card(?:Num|Exp|Cvc)"/i);
    expect(page).not.toMatch(/(?:cardNum|cardExp|cardCvc)[^\n]{0,180}\.value/);
    expect(page).not.toMatch(/setTimeout\([^\n]*900/);
  });
  it("bridges API callbacks, quote totals, resume stripping, and phase 2 keys", () => {
    expect(page).toContain('window.MmdTirzepatideLpApi'); expect(page).toContain('api.submit(phase1())'); expect(page).toContain('api.complete(medical())');
    expect(page).toContain('history.replaceState(null,"","/resume")'); expect(page).toContain('data-detail="conditions"'); expect(page).toContain('data-detail="surgery"'); expect(page).toContain('data-detail="glp1"');
    expect(page).toContain('id="sumShipping"'); expect(page).toContain('id="confShipping"'); expect(page).toContain('Overnight shipping');
  });
  it("preserves the original clinical questions and consent copy", () => {
    for (const text of ["What medications do you currently take?", "Do you have any allergies?", "Do you have kidney disease?", "Telehealth consent.", "Compounded medication acknowledgment.", "Terms &amp; Privacy."]) expect(page).toContain(text);
    expect(page).toContain('data-hj-suppress'); expect(page).toContain('name="referrer" content="no-referrer"');
  });
  it("masks the entire funnel in its initial markup without loading a new tracker", () => {
    expect(page).toMatch(/id="funnel"[^>]*data-hj-suppress/);
    expect(page).not.toMatch(/static\.hotjar|connect\.facebook|fbq\(|hj\(["']identify/);
  });
  it("strips the resume fragment before checking API availability", () => {
    const resume = page.slice(page.indexOf('var token=window.MmdTirzepatideLpTakeResumeEntry'));
    expect(page.indexOf('var resumeToken = window.location.pathname')).toBeLessThan(page.indexOf('window.history.replaceState'));
    expect(page.indexOf('window.history.replaceState')).toBeLessThan(page.indexOf('/assets/tirzepatide-lp-transport.js'));
    expect(resume).toContain('window.MmdTirzepatideLpTakeResumeEntry()');
    expect(resume.indexOf('history.replaceState(null,"","/resume")')).toBeLessThan(resume.indexOf('if(token&&api)'));
    expect(resume).toContain('goTo(flow.indexOf("p2-intro"))');
    expect(resume).not.toContain('goTo(flow.length-1)');
  });
  it("hydrates the original measurements, shipping and surgery inputs on resume", () => {
    for (const entry of ['fFt:p.height_feet','fIn:p.height_inches','fWt:p.weight_lbs','fGoalWt:p.goal_weight_lbs','fSurgDetails:p.surgery_details','shipStreet:p.shipping_address_line1','shipState:p.shipping_state','shipZip:p.shipping_zip']) expect(page).toContain(entry);
    expect(page).toContain('shippingChosen=true;savedCardResult=r.deferred||null;resumeRestored=true');
    expect(page).toContain('normalDeferred=!!r.deferred;orderVerified=!r.deferred');
  });
  it("fetches both plan quotes and ignores stale state responses", () => {
    expect(page).toContain('Promise.all([api.quote({state:state,plan:"monthly"}),api.quote({state:state,plan:"quarter"})])');
    expect(page).toContain('if(seq!==quoteSequence) return');
    expect(page).toContain('quote=quotes[S.plan] || null');
    expect(page).toContain('$("residenceQuoteMessage").hidden=shippingChosen');
  });
  it("gates only checkout for a missing quote, not the whole questionnaire", () => {
    expect(page).toContain('(flow[idx]==="v-checkout" && (!quote || !quote.served || !paymentReady || orderVerified || cardSaved');
    expect(page).toContain('if(paymentBusy || deferredStatusOnly || ((orderVerified || cardSaved) && idx<=flow.indexOf("p2-intro"))) return');
  });
  it("shows medication, state shipping and the exact fee-plus-total formula", () => {
    expect(page).toContain('"Medication · " + p.name');
    expect(page).toContain('id="sumShippingLabel"'); expect(page).toContain('id="sumFormula"');
    expect(page).toContain('"Overnight shipping to " + quote.state');
    expect(page).toContain('" shipping = " + shortMoney(quote.total) + (normalDeferred ? " only after medical approval. No payment collected at checkout." : " today")');
    expect(page).toContain('.plan:has(.shipping-per) .per{grid-column:2 / -1');
  });
  it("uses the frozen verified receipt on confirmation and appends Phase 2 before navigation", () => {
    expect(page).toContain('receipt && receipt.status==="COMPLETED"');
    expect(page).toContain('money(receipt.amount)');
    const paid = page.slice(page.indexOf('function paidScreen()'),page.indexOf('function initializePayment()'));
    expect(paid.indexOf('flow=flow.concat(P2,["v-confirm"])')).toBeLessThan(paid.indexOf('goTo(flow.indexOf("p2-intro"))'));
  });
  it("does not send stale medication/allergy answers selected as none", () => {
    expect(page).toContain('if(!$("medNone").checked) document.querySelectorAll');
    expect(page).toContain('allergies_text:$("allergyNone").checked?"":val("allergyText")');
    expect(page).toContain('directions:""');
  });
  it("escapes free-text identity and surgical details before inserting HTML", () => {
    expect(page).toContain('escapeText(S.firstName)'); expect(page).toContain('escapeText(S.surgeryDetails)');
  });
});
