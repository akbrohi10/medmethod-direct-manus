import { describe, expect, it } from "vitest";
import vm from "node:vm";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import catalog from "../client/src/redesign/components/glp1-catalog.json";
import pink from "./fixtures/redesign-glp1-pink-consents.json";
import { beforeTirzepatideLpLiveMode } from "./fixtures/tirzepatideLpLiveModeDelta";

const root = path.resolve(import.meta.dirname, "../client/src/redesign");
const html = readFileSync(path.join(root,"standalone/glp1-intake.html"),"utf8");
const code = readFileSync(path.join(root,"components/glp1-intake-context.js"),"utf8");
function context(query:string, supplied:unknown=catalog, throws=false) {
  const paths:string[]=[];
  const window:any={location:{search:query,hash:"#PRIVATE"},history:{replaceState(_a:unknown,_b:unknown,url:string){if(throws)throw Error("blocked"); paths.push(url);}},MmdRedesignGlp1Catalog:supplied};
  vm.runInNewContext(code,{window,document:{},URLSearchParams,JSON,Number,Object,Error});
  return {ctx:window.MmdRedesignGlp1Context,paths};
}
const variants=Object.values(catalog).flatMap(product=>product.variants.map(variant=>({drug:product.id,...variant})));
describe("Actual shared intake context URL/catalog boundary",()=>{
  it.each(variants)("preselects exact $drug / $queryPlan / $size then scrubs URL",v=>{
    const {ctx,paths}=context(`?drug=${v.drug}&plan=${v.queryPlan}${v.size?`&size=${v.size}`:""}&prefill=demo`);
    expect(ctx.valid).toBe(true);expect(ctx.demoRequested).toBe(true);
    expect(ctx.getSelection()).toEqual({drug:v.drug,plan:v.plan,size:v.size});
    expect(ctx.getVariant().priceCents).toBe(v.priceCents); expect(paths).toEqual(["/redesign/intake"]);
    expect(ctx.describe()).toContain(ctx.getProduct().name); expect(ctx.describe()).toContain(ctx.getProduct().schedule);
  });
  it("defaults only omitted supported context",()=>{
    expect(context("").ctx.getSelection()).toEqual({drug:"tirzepatide",plan:"monthly",size:""});
    expect(context("?drug=semaglutide-drops").ctx.getSelection()).toEqual({drug:"semaglutide-drops",plan:"monthly",size:"15ml"});
  });
  it.each(["?drug=ozempic","?drug=semaglutide&drug=tirzepatide","?plan=quarter&plan=monthly","?drug=semaglutide-drops&plan=quarter","?drug=tirzepatide-drops&size=30ml","?drug=liraglutide&size=15ml","?prefill=live","?prefill=demo&prefill=demo","?name=Private","?drug=","?size=15ml","?plan=weekly"])("fails closed and scrubs invalid metadata %s",query=>{
    const {ctx,paths}=context(query);expect(ctx.valid).toBe(false);expect(ctx.getSelection()).toBeNull();expect(paths).toEqual(["/redesign/intake"]);
  });
  it("fails closed if URL cannot be scrubbed",()=>{expect(context("?prefill=demo",catalog,true).ctx.valid).toBe(false);});
  it.each([undefined,null,{}, {...catalog,ozempic:catalog.semaglutide}, {...catalog,semaglutide:{...catalog.semaglutide,variants:[{...catalog.semaglutide.variants[0],priceCents:1}]}}])("rejects missing/tampered catalog %j",value=>{
    expect(context("?prefill=demo",value===undefined?null:value).ctx.valid).toBe(false);
  });
  it.each(Object.keys(catalog))("switches to %s with its default valid size and monthly price",drug=>{
    const {ctx}=context("?drug=tirzepatide&plan=quarter");ctx.setSelection({drug});
    expect(ctx.getSelection()).toEqual({drug,plan:drug==="tirzepatide"?"quarter":"monthly",size:catalog[drug as keyof typeof catalog].defaultSize});
    expect(ctx.getProduct().id).toBe(drug);
  });
  it.each(variants)("accepts only exact catalog-matching quote $drug / $plan / $size",v=>{
    const {ctx}=context(`?drug=${v.drug}&plan=${v.plan}&size=${v.size}`);
    const q={served:true,state:"Georgia",drug:v.drug,plan:v.plan,size:v.size,medication_cents:v.priceCents,shipping_fee:"25.00",total:((v.priceCents+2500)/100).toFixed(2)};
    expect(ctx.validateQuote(q,v.plan,"Georgia")).toEqual(q);
    expect(()=>ctx.validateQuote({...q,total:"1.00"},v.plan,"Georgia")).toThrow();
    expect(()=>ctx.validateQuote({...q,drug:"ozempic"},v.plan,"Georgia")).toThrow();
    expect(()=>ctx.validateQuote({...q,medication_cents:1},v.plan,"Georgia")).toThrow();
  });
});

describe("Copied clinical forms and isolated frontend contracts",()=>{
  it.each(pink.documents)("copies exact actual pink $title body bytes",doc=>{
    const expression=new RegExp('<details class="draft-consent-document" data-consent-document="'+doc.id+'"[^>]*><summary>'+doc.title.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'</summary><div class="draft-consent-body"[^>]*>([\\s\\S]*?)</div></details>');
    const body=html.match(expression)?.[1];expect(body).toBeDefined();
    expect(Buffer.byteLength(body!)).toBe(doc.bodyHtmlBytes);expect(createHash("sha256").update(body!).digest("hex")).toBe(doc.bodyHtmlSha256);
  });
  it("preserves the exact first gastroparesis sentence and removes the entire second sentence",()=>{
    const screen=html.match(/data-screen="p2-gastro"[\s\S]*?<\/section>/)?.[0];
    expect(screen).toContain("Gastroparesis means your stomach empties too slowly.");
    expect(screen).not.toMatch(/tirzepatide|slows digestion/i);
  });
  it("keeps Q9 as the existing state question and exposes drug-specific helper rather than renumbering",()=>{
    expect(html).toContain('step===9 || step==="Q9"');expect(html).toContain('step="q-state"');
    expect(html).toContain('What state do you live in?');expect(html).toContain('item.schedule + ") in your state');
  });
  it("offers only the five compounded drugs and removes brand selectors",()=>{
    const screen=html.match(/data-screen="q-medchoice"[\s\S]*?<\/section>/)?.[0]??"";
    for(const id of Object.keys(catalog))expect(screen).toContain('data-value="'+id+'"');
    expect(screen).not.toMatch(/Ozempic|Wegovy|Zepbound|Saxenda|Mounjaro/);
  });
  it("uses actual redesign policies in a new tab and never links patient metadata",()=>{
    for(const url of ["/redesign/terms","/redesign/privacy-policy","/redesign/shipping-policy"]){
      expect(html).toMatch(new RegExp('href="'+url+'" target="_blank" rel="noopener noreferrer"'));
    }
  });
  it("adds exact contact agreement and optional unencrypted SMS disclosure, initially unchecked",()=>{
    expect(html).toContain('id="pinkContactAgreement"');expect(html).toContain('id="pinkSmsOptIn"');
    expect(html).toContain("Yes, text me about my care, including reminders and health information.");
    expect(html).toContain("Texts aren't encrypted.");
    for(const id of ["pinkSigningAgreement","pinkContactAgreement","pinkSmsOptIn","draftHormoneAcknowledgment"]){
      expect(html.match(new RegExp('<input[^>]*id="'+id+'"[^>]*>'))?.[0]).not.toMatch(/\schecked(?:\s|=|>)/);
    }
  });
  it("gates the exact hormone acknowledgement to explicit hormone care plus personal breast cancer",()=>{
    expect(html).toContain('S.care==="weight-hormone"');expect(html).toContain('el.value==="breast"');
    expect(html).toContain("A history of breast cancer does not mean you cannot receive care.");
    expect(html).toContain('if(!breast)$("draftHormoneAcknowledgment").checked=false;');
  });
  it("uses only isolated local loaders, no live transport, recorder, analytics or external scripts",()=>{
    const scripts=[...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map(m=>m[1]);
    expect(scripts).toEqual(["/redesign/_intake-assets/glp1-intake-context.js","/redesign/_intake-assets/glp1-intake-netvalve.js","/redesign/_intake-assets/glp1-intake-api.js","/redesign/_intake-assets/glp1-intake-session.js"]);
    expect(html).not.toContain('src="/assets/tirzepatide-lp-transport.js');
    expect(html).not.toContain('src="https://');
  });
  it("keeps the current live green LP byte-identical",()=>{
    const live=beforeTirzepatideLpLiveMode("client/public/tirzepatide-lp.html",readFileSync(path.resolve(root,"../../public/tirzepatide-lp.html"),"utf8"));
    expect(createHash("sha256").update(live).digest("hex")).toBe("27560d1e86429afc537e8649e8a615cba9a78d32091f84a3e4160ae88c44d661");
  });
});

describe("Selected-drug history must be re-answered after a medication switch",()=>{
  const switchCode=html.slice(html.indexOf("function switchProduct(next){"),html.indexOf('$("draftDrug").addEventListener("change"'));
  const flow=["q-goal","q-glp1","q-state","q-medchoice","q-name","q-email","q-phone","q-dob","v-plan","v-checkout"];
  function run(step:string,next:Record<string,string>,blocked=false){
    let selected={drug:"tirzepatide",plan:"monthly",size:""};
    const priorHistory={value:"Previous drug history"};
    const scope:any={flow:[...flow],idx:flow.indexOf(step),S:{drug:"tirzepatide",glp1:"Currently taking"},demoDetailValues:{glp1:"Old details"},quoteSequence:0,quotes:{},quote:null,phase2Added:false,paymentBusy:blocked,orderVerified:false,
      context:{setSelection(value:typeof next){selected={...selected,...value};},getSelection(){return selected;}},
      demoAccessAllowed:()=>true,cancelPhase1Transition(){},$:()=>({querySelector:()=>priorHistory}),buildDetails(){},
      syncProductCopy(){scope.S.drug=selected.drug;},writeSession(){},renderQuote(){},refreshQuote(){},renderPlan(){},renderSummary(){},showError(message:string){throw Error(message);},goTo(index:number){scope.idx=index;}};
    vm.runInNewContext(switchCode+";result=switchProduct(next)",Object.assign(scope,{next}));
    return {scope,priorHistory,step:flow[scope.idx]};
  }
  it.each(["q-state","q-medchoice","q-name","q-email","q-phone","q-dob","v-plan","v-checkout"])("returns a switch on %s to the new drug's unanswered history",step=>{
    const result=run(step,{drug:"semaglutide"});
    expect(result.scope.result).toBe(true);expect(result.step).toBe("q-glp1");
    expect(result.scope.S).toEqual({drug:"semaglutide",glp1:""});
    expect(result.scope.demoDetailValues.glp1).toBeUndefined();expect(result.priorHistory.value).toBe("");
  });
  it.each(["q-goal","q-glp1"])("does not jump forward when changing drug on %s",step=>{
    const result=run(step,{drug:"liraglutide"});expect(result.step).toBe(step);expect(result.scope.S.glp1).toBe("");
  });
  it("keeps a same-drug plan change and history on the current screen",()=>{
    const result=run("v-plan",{plan:"quarter"});expect(result.step).toBe("v-plan");expect(result.scope.S.glp1).toBe("Currently taking");
  });
  it("does not change medication or history during payment",()=>{
    const result=run("v-checkout",{drug:"semaglutide"},true);expect(result.scope.result).toBe(false);expect(result.step).toBe("v-checkout");expect(result.scope.S.glp1).toBe("Currently taking");
  });
});
