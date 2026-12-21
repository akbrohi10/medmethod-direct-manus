import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createRedesignGlp1Api, redesignGlp1Phase1Schema, redesignGlp1SafeFieldErrors } from "./redesignGlp1Payment";
import { createRedesignGlp1NetvalvePaymentService } from "./redesignGlp1Netvalve";
import type { TirzepatideLpLockedRecord, TirzepatideLpPaymentStore } from "./tirzepatideLpPayment";

const config = {mode:"sandbox" as const, apiKey:"SYNTHETIC KEY ONLY", clientId:"SYNTHETIC CLIENT ONLY", siteId:"synthetic-recovery-site"};
const phase1 = {
  first_name:"Synthetic", last_name:"Patient", email:"synthetic.patient@example.invalid", phone:"+14045550123", date_of_birth:"1985-01-15",
  state:"Georgia", biological_sex:"Female", primary_goal:"Improve Metabolic Health", pregnancy_breastfeeding:"No",
  height_feet:5, height_inches:6, weight_lbs:220, goal_weight_lbs:170,
  medical_conditions:["Any known liver disease"], recent_upcoming_surgery:"Yes", surgery_details:"Synthetic historical procedure answer",
  prior_glp1_use:"Taken in the past", medication_choice:"semaglutide", drug:"semaglutide", plan:"monthly", size:"", source:"redesign",
  shipping_address_line1:"123 Synthetic St", shipping_address_line2:"Synthetic Unit", shipping_city:"Atlanta", shipping_state:"Georgia", shipping_zip:"30301",
  care_selection:"weight-only",
};
const medical = {
  current_medications:[], medications_none:true, allergies_text:"", allergies_none:true, gastroparesis:"No", kidney_disease:"No",
  diabetic_retinopathy:"No", prior_weight_loss_surgery:"No", weight_loss_surgery_type:"", weight_loss_surgery_when:"", pregnancy_plans:"No",
  contraception:"", flagged_details:{conditions:"Synthetic history detail", surgery:"Synthetic surgery detail", glp1:"Synthetic prior treatment detail"}, optional_notes:"Synthetic optional note",
  consent_telehealth:true, consent_compounded:true, consent_terms_privacy:true, signature_typed_name:"Synthetic Patient",
  consent_documents:["glp1","general","telehealth","privacy","medication"], electronic_signature_agreement:true,
  ackGeneral:true, wConsent:true, generalConsentSigned:true, telehealthConsentSigned:true, privacyPracticesAcknowledged:true, medicationPolicyAcknowledged:true,
  contact_information_agreement:true, sms_opt_in:false, care_selection:"weight-only", hormone_conditions:[], hrt_acknowledged:false,
};
const hash = (token:string) => createHash("sha256").update(token).digest("hex");

/** Entirely detached in-memory fixture, never SQL, filesystem storage, or real records.
 * Reads/saves are clones; per-key queues simulate cross-process serialization. A save is
 * durable independently of callback success, matching the production storage contract. */
class DetachedStore implements TirzepatideLpPaymentStore<any> {
  records = new Map<string,any>();
  saves:any[] = [];
  private tails = new Map<string,Promise<void>>();
  reads = 0;
  readError = false;
  failSave?: (record:any) => boolean;
  async withRecord<U>(key:string, work:(locked:TirzepatideLpLockedRecord<any>)=>Promise<U>):Promise<U> {
    const previous = this.tails.get(key) ?? Promise.resolve();
    let release!:()=>void;
    const tail = new Promise<void>(resolve=>{release=resolve;});
    this.tails.set(key, tail);
    await previous;
    try {
      return await work({
        read:async()=>{
          this.reads++;
          if(this.readError) throw new Error("SYNTHETIC STORAGE FAILURE");
          return this.records.has(key) ? structuredClone(this.records.get(key)) : null;
        },
        save:async record=>{
          if(this.failSave?.(record)) throw new Error("SYNTHETIC COMMIT FAILURE");
          this.saves.push(structuredClone(record));
          this.records.set(key,structuredClone(record));
        },
      });
    } finally {
      release();
      if(this.tails.get(key)===tail) this.tails.delete(key);
    }
  }
  get(key:string) { return structuredClone(this.records.get(key.toLowerCase())); }
}
type Behavior = "approved"|"declined"|"lost"|"pending"|"mismatch";
type Lookup = "missing"|"unique"|"duplicate"|"mismatch"|"truncated"|"badID"|"unavailable";
function fixture(initial:Behavior="approved") {
  const store=new DetachedStore(), calls:{method:string;url:string;body?:any}[]=[];
  let behavior=initial;
  let lookup:Lookup="missing";
  const cfg=vi.fn(()=>config);
  const http=vi.fn(async (url:any, init:RequestInit={})=>{
    const path=new URL(String(url)).pathname, method=init.method ?? "GET";
    const body=init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({method,url:String(url),body});
    if(path==="/sale") {
      // This assertion runs for EVERY mocked Sale, including declined retry child orders.
      const r=[...store.records.values()].find(r=>r.paypalOrderId===body.clientOrderId);
      expect(r).toBeDefined();
      expect(r.snapshot).toEqual(redesignGlp1Phase1Schema.parse(phase1));
      expect(r.state).toBe("capture_uncertain"); expect(r.captureAttempts).toBe(1);
      expect(r.firstCaptureAttemptAt).toBeTypeOf("number");
      expect(body.clientOrderId).toBe(`NV${r.internalOrderUUID.replace(/-/g,"").toUpperCase()}`);
      expect(body).not.toHaveProperty("snapshot"); expect(body).not.toHaveProperty("medical_conditions");
      expect(body).not.toHaveProperty("shipping_address_line1"); expect(body).not.toHaveProperty("recovery_token");
      if(behavior==="lost") throw new Error("SYNTHETIC LOST ACKNOWLEDGEMENT");
      const transactionID=100000+calls.filter(c=>c.method==="POST").length;
      return Response.json(behavior==="declined" ? {transactionID,responseCode:"GTW_2001",responseCodeType:"DECLINED"} :
        {transactionID,responseCode:"GTW_1000",responseCodeType:"APPROVED"});
    }
    if(path==="/orders") {
      expect(method).toBe("GET");
      const query=new URL(String(url)).searchParams;
      expect([...query.keys()].sort()).toEqual(["clientOrderId","includeAllStatuses","page","pageSize"]);
      expect(query.get("page")).toBe("0");expect(query.get("pageSize")).toBe("2");expect(query.get("includeAllStatuses")).toBe("true");
      const r=[...store.records.values()].find(r=>r.paypalOrderId===query.get("clientOrderId"));expect(r).toBeDefined();
      if(lookup==="unavailable") throw Error("SYNTHETIC SEARCH UNAVAILABLE");
      const candidate={clientOrderId:lookup==="mismatch" ? "WRONG-ORDER" : r.paypalOrderId,amount:String(r.totalCents/100),currency:"USD",
        transactionId:lookup==="badID" ? 9007199254740992 : 100001};
      const content=lookup==="missing" ? [] : lookup==="duplicate" ? [candidate,candidate] : [candidate];
      return Response.json({content,totalElements:lookup==="truncated" ? 3 : content.length,totalPages:lookup==="truncated" ? 2 : content.length ? 1 : 0,
        number:0,last:lookup!=="truncated"});
    }
    const r=[...store.records.values()].find(r=>r.netvalveTransactionId===new URL(String(url)).searchParams.get("transactionId"));
    expect(method).toBe("GET"); expect(r).toBeDefined();
    if(path==="/inquiry") return Response.json({transactionID:r.netvalveTransactionId,responseCode:behavior==="pending" ? "GTW_1001" : "GTW_1000",
      responseCodeType:behavior==="pending" ? "PENDING" : "APPROVED", transactionType:"SALE", amount:r.totalCents/100+(behavior==="mismatch" ? 1 : 0), currency:"USD", siteId:config.siteId});
    if(path==="/order") return Response.json({clientOrderId:r.paypalOrderId,currency:"USD",orderAmount:r.totalCents/100,
      transactions:[{transactionId:r.netvalveTransactionId,transactionType:"SALE",status:behavior==="pending" ? "PENDING" : "APPROVED",amount:r.totalCents/100,currency:"USD"}]});
    throw new Error("Unexpected mocked endpoint");
  });
  const api=()=>createRedesignGlp1Api({store,fetch:http as any,config:cfg,allowMockRuntime:true});
  const checkout_uuid=randomUUID(), recovery_token=randomBytes(32).toString("base64url");
  const body={checkout_uuid,phase1:structuredClone(phase1),demo_mode:false,recovery_token};
  const recovery={checkout_uuid,recovery_token};
  const auth=(created:any,uuid=checkout_uuid)=>({clientCheckoutUUID:uuid,paymentToken:created.paymentToken,paypalOrderId:created.paypalOrderId});
  const capture=(created:any,uuid=checkout_uuid)=>({...auth(created,uuid),netvalvePaymentToken:randomUUID()});
  return {store,http,cfg,calls,api,body,recovery,auth,capture,checkout_uuid,recovery_token,setBehavior:(b:Behavior)=>{behavior=b;},setLookup:(l:Lookup)=>{lookup=l;},sales:()=>calls.filter(c=>c.method==="POST")};
}
beforeEach(()=>{
  // Any accidental use of ambient fetch is an immediate failure, never a network call.
  vi.stubGlobal("fetch",vi.fn(()=>{throw new Error("LIVE NETWORK FORBIDDEN IN DETACHED TESTS");}));
});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});

describe("Scoped exact-calendar adult and matching-state checks",()=>{
  it("accepts the exact eighteenth birthday but rejects tomorrow's eighteenth birthday",()=>{
    vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-22T23:59:59Z"));
    expect(redesignGlp1Phase1Schema.safeParse({...phase1,date_of_birth:"2008-12-22"}).success).toBe(true);
    const result=redesignGlp1Phase1Schema.safeParse({...phase1,date_of_birth:"2008-12-23"});
    expect(result.success).toBe(false);
    if(!result.success) expect(result.error.issues).toContainEqual(expect.objectContaining({path:["date_of_birth"],message:"You must be 18 or older to use MedMethod Direct."}));
  });
  it("handles leap-day birthdays without date rollover or approximate-year arithmetic",()=>{
    vi.useFakeTimers();vi.setSystemTime(new Date("2026-02-28T12:00:00Z"));
    expect(redesignGlp1Phase1Schema.safeParse({...phase1,date_of_birth:"2008-02-29"}).success).toBe(false);
    vi.setSystemTime(new Date("2026-03-01T00:00:00Z"));
    expect(redesignGlp1Phase1Schema.safeParse({...phase1,date_of_birth:"2008-02-29"}).success).toBe(true);
  });
  it("normalizes shipping and treatment state before matching",()=>{
    const parsed=redesignGlp1Phase1Schema.parse({...phase1,state:" ga ",shipping_state:" GEORGIA "});
    expect(parsed.state).toBe("Georgia"); expect(parsed.shipping_state).toBe("Georgia");
    const result=redesignGlp1Phase1Schema.safeParse({...phase1,shipping_state:"FL"});
    expect(result.success).toBe(false);
    if(!result.success) expect(result.error.issues).toContainEqual(expect.objectContaining({path:["shipping_state"],message:"Shipping state must match your treatment state."}));
  });
  it.each([{date_of_birth:"2012-01-15"},{date_of_birth:"2001-02-29"},{date_of_birth:"2099-01-01"},{shipping_state:"Florida"},{state:"not-a-state"},{raw_card:"SYNTHETIC FORBIDDEN VALUE"}])("rejects invalid intake before records/config/provider",async patch=>{
    const f=fixture(),api=f.api();
    await expect(api("create",{...f.body,phase1:{...phase1,...patch}})).rejects.toMatchObject({name:"ZodError"});
    expect(f.store.reads).toBe(0);expect(f.store.saves).toHaveLength(0);expect(f.http).not.toHaveBeenCalled();expect(f.cfg).not.toHaveBeenCalled();
  });
  it("exposes allowlisted field errors with constant text, never dynamic PHI/property values",()=>{
    const result=redesignGlp1Phase1Schema.safeParse({...phase1,date_of_birth:"2012-01-15",shipping_state:"Florida"});
    expect(result.success).toBe(false);
    if(!result.success) {
      expect(redesignGlp1SafeFieldErrors(result.error)).toEqual(expect.arrayContaining([
        {field:"date_of_birth",message:"You must be 18 or older to use MedMethod Direct."},
        {field:"shipping_state",message:"Shipping state must match your treatment state."},
      ]));
      expect(JSON.stringify(redesignGlp1SafeFieldErrors(result.error))).not.toContain("SYNTHETIC PRIVATE INPUT");
    }
    const invalidEmail=redesignGlp1Phase1Schema.safeParse({...phase1,email:"SYNTHETIC PRIVATE INPUT"});
    if(!invalidEmail.success) expect(redesignGlp1SafeFieldErrors(invalidEmail.error)).toEqual([{field:"email",message:"Check this answer before continuing."}]);
    const unknown=redesignGlp1Phase1Schema.safeParse({...phase1,"SYNTHETIC PRIVATE PROPERTY":"hidden"});
    if(!unknown.success) expect(redesignGlp1SafeFieldErrors(unknown.error)).toEqual([]);
    expect(redesignGlp1SafeFieldErrors(new Error("SYNTHETIC ERROR"))).toEqual([]);
  });
});

describe("Immutable durable answers, capability binding, and one Sale per order",()=>{
  it("saves ALL collected answers and hash before card capture; duplicate create returns original order",async()=>{
    const f=fixture(),api=f.api(),created:any=await api("create",f.body);
    expect(f.http).not.toHaveBeenCalled();
    const r=f.store.get(f.checkout_uuid);
    expect(r.snapshot).toEqual(redesignGlp1Phase1Schema.parse(phase1));expect(r.recoveryTokenHash).toBe(hash(f.recovery_token));
    expect(r).not.toHaveProperty("recovery_token");expect(r.snapshot).not.toHaveProperty("recoveryTokenHash");
    expect(JSON.stringify(f.store.saves)).not.toContain(f.recovery_token);
    f.body.phase1.surgery_details="Changed browser memory after save";
    expect(f.store.get(f.checkout_uuid).snapshot.surgery_details).toBe(phase1.surgery_details);
    const duplicate:any=await f.api()("create",{...f.body,phase1});expect(duplicate).toEqual(created);
    await api("capture",f.capture(created));await f.api()("capture",f.capture(created));
    expect(f.sales()).toHaveLength(1);expect(f.store.get(f.checkout_uuid).verifiedPayment).toBeDefined();
    expect(f.store.get(f.checkout_uuid).outbox).toBeUndefined();
  });
  it("fingerprint rejects changed clinical answers and changed recovery capability",async()=>{
    const f=fixture();await f.api()("create",f.body);
    for(const body of [{...f.body,recovery_token:randomBytes(32).toString("base64url")},{...f.body,phase1:{...phase1,surgery_details:"Changed"}}])
      await expect(f.api()("create",body)).rejects.toMatchObject({code:"changed_input"});
    expect(f.sales()).toHaveLength(0);
  });
  it("simultaneous detached service instances serialize duplicate create and capture",async()=>{
    const f=fixture(),a=f.api(),b=f.api();
    const [one,two]:any[]=await Promise.all([a("create",f.body),b("create",f.body)]);expect(one).toEqual(two);
    const results:any[]=await Promise.all([a("capture",f.capture(one)),b("capture",f.capture(two)),f.api()("capture",f.capture(one))]);
    expect(results.map(r=>r.status)).toEqual(["COMPLETED","COMPLETED","COMPLETED"]);expect(f.sales()).toHaveLength(1);
  });
  it("failed initial durable answer save prevents Sale",async()=>{
    const f=fixture();f.store.failSave=()=>true;
    await expect(f.api()("create",f.body)).rejects.toMatchObject({code:"storage_unavailable"});
    expect(f.store.records.size).toBe(0);expect(f.sales()).toHaveLength(0);
  });
  it("failed durable attempt claim prevents Sale",async()=>{
    const f=fixture(),created:any=await f.api()("create",f.body);f.store.failSave=r=>r.captureAttempts===1;
    await expect(f.api()("capture",f.capture(created))).rejects.toMatchObject({code:"storage_unavailable"});
    expect(f.store.get(f.checkout_uuid).captureAttempts).toBe(0);expect(f.sales()).toHaveLength(0);
  });
  it("verified payment is only exposed after atomic commit; restart recovery uses GETs, never another Sale",async()=>{
    const f=fixture(),created:any=await f.api()("create",f.body);f.store.failSave=r=>!!r.verifiedPayment;
    await expect(f.api()("capture",f.capture(created))).rejects.toMatchObject({code:"storage_unavailable"});
    expect(f.store.get(f.checkout_uuid).verifiedPayment).toBeUndefined();expect(f.store.get(f.checkout_uuid).captureAttempts).toBe(1);
    f.store.failSave=undefined;
    const recovered:any=await f.api()("recover",f.recovery);expect(recovered.status).toBe("paid");expect(recovered.receipt.status).toBe("COMPLETED");
    expect(f.sales()).toHaveLength(1);
  });
  it("rejects recovery metadata inside the clinical snapshot",async()=>{
    const f=fixture();await expect(f.api()("create",{...f.body,phase1:{...phase1,recovery_token:f.recovery_token}})).rejects.toMatchObject({name:"ZodError"});
    expect(f.store.records.size).toBe(0);expect(f.http).not.toHaveBeenCalled();
  });
});

describe("Authorized recovery lifecycle without charge",()=>{
  it("reload recovers ready saved answers and original order/auth with no provider request",async()=>{
    const f=fixture(),created:any=await f.api()("create",f.body),r:any=await f.api()("recover",f.recovery);
    expect(r.status).toBe("ready");expect(r.phase1).toEqual(redesignGlp1Phase1Schema.parse(phase1));expect(r.auth).toEqual(f.auth(created));expect(r.order).toEqual(created);
    expect(r.receipt.status).toBe("PENDING");expect(f.http).not.toHaveBeenCalled();
  });
  it("returns paid for verified payment and completed only after durable medical completion",async()=>{
    const f=fixture(),created:any=await f.api()("create",f.body);await f.api()("capture",f.capture(created));
    expect((await f.api()("status",f.auth(created)) as any).status).toBe("COMPLETED");
    const paid:any=await f.api()("recover",f.recovery);expect(paid.status).toBe("paid");expect(paid.medical).toBeUndefined();
    await f.api()("complete",{auth:f.auth(created),medical});
    const completed:any=await f.api()("recover",f.recovery);expect(completed.status).toBe("completed");expect(completed.medical).toEqual(medical);
    expect(completed.phase1).toEqual(redesignGlp1Phase1Schema.parse(phase1));expect(completed.auth).toEqual(f.auth(created));
    expect((await f.api()("status",f.auth(created)) as any).status).toBe("COMPLETED");expect(f.sales()).toHaveLength(1);
  });
  it("read-only recovery reconciles a known native ID, never replaying Sale",async()=>{
    const f=fixture("pending"),created:any=await f.api()("create",f.body);expect((await f.api()("capture",f.capture(created)) as any).status).toBe("PENDING");
    f.setBehavior("approved");const before=f.calls.length,r:any=await f.api()("recover",f.recovery);
    expect(r.status).toBe("paid");expect(f.calls.slice(before).map(c=>c.method)).toEqual(["GET","GET"]);expect(f.sales()).toHaveLength(1);
  });
  it("missing native ID after lost response stays pending forever across restart/recover/capture",async()=>{
    const f=fixture("lost"),created:any=await f.api()("create",f.body);await f.api()("capture",f.capture(created));
    f.setBehavior("approved");
    for(let i=0;i<3;i++) {
      expect((await f.api()("recover",f.recovery) as any).status).toBe("pending");
      expect((await f.api()("status",f.auth(created)) as any).status).toBe("PENDING");
      expect((await f.api()("capture",f.capture(created)) as any).status).toBe("PENDING");
    }
    await expect(f.api()("retryDeclined",f.auth(created))).rejects.toThrow("not confirmed declined");
    expect(f.sales()).toHaveLength(1);expect(f.calls.filter(c=>c.method==="GET").length).toBeGreaterThan(0);expect(f.store.get(f.checkout_uuid).verifiedPayment).toBeUndefined();
  });
  it("lost acknowledgment recovers unique native ID by documented exact-order GET then independent inquiry/order",async()=>{
    const f=fixture("lost"),created:any=await f.api()("create",f.body);await f.api()("capture",f.capture(created));
    f.setLookup("unique");f.setBehavior("approved");const before=f.calls.length;
    const recovered:any=await f.api()("recover",f.recovery);
    expect(recovered.status).toBe("paid");expect(recovered.order).toEqual(created);expect(recovered.receipt.captureId).toBe("100001");
    expect(f.calls.slice(before).map(c=>[c.method,new URL(c.url).pathname])).toEqual([["GET","/orders"],["GET","/inquiry"],["GET","/order"]]);
    expect(f.sales()).toHaveLength(1);expect(f.store.get(f.checkout_uuid).verifiedPayment).toBeDefined();
  });
  it.each(["missing","duplicate","truncated","badID","unavailable"] as const)("%s native-ID lookup never establishes unpaid/paid or permits replay",async lookup=>{
    const f=fixture("lost"),created:any=await f.api()("create",f.body);await f.api()("capture",f.capture(created));f.setLookup(lookup);f.setBehavior("approved");
    expect((await f.api()("recover",f.recovery) as any).status).toBe("pending");
    expect((await f.api()("capture",f.capture(created)) as any).status).toBe("PENDING");
    await expect(f.api()("retryDeclined",f.auth(created))).rejects.toThrow("not confirmed declined");
    expect(f.sales()).toHaveLength(1);expect(f.store.get(f.checkout_uuid).netvalveTransactionId).toBeUndefined();expect(f.store.get(f.checkout_uuid).verifiedPayment).toBeUndefined();
  });
  it("wrong exact-order lookup result blocks recovery without guessing confirmation",async()=>{
    const f=fixture("lost"),created:any=await f.api()("create",f.body);await f.api()("capture",f.capture(created));f.setLookup("mismatch");
    expect(await f.api()("recover",f.recovery)).toEqual({status:"unavailable"});expect(f.store.get(f.checkout_uuid).state).toBe("blocked");expect(f.sales()).toHaveLength(1);
  });
  it("lookup alone never confirms payment when independent inquiry remains pending",async()=>{
    const f=fixture("lost"),created:any=await f.api()("create",f.body);await f.api()("capture",f.capture(created));f.setLookup("unique");f.setBehavior("pending");
    expect((await f.api()("recover",f.recovery) as any).status).toBe("pending");expect(f.store.get(f.checkout_uuid).netvalveTransactionId).toBe("100001");
    expect(f.store.get(f.checkout_uuid).verifiedPayment).toBeUndefined();expect(f.sales()).toHaveLength(1);
  });
  it("definitive decline is recovered as declined; authorized child retry keeps one attempt per order",async()=>{
    const f=fixture("declined"),created:any=await f.api()("create",f.body);await expect(f.api()("capture",f.capture(created))).rejects.toMatchObject({code:"declined"});
    const recovered:any=await f.api()("recover",f.recovery);expect(recovered.status).toBe("declined");expect(recovered.order).toEqual(created);expect(recovered.receipt.status).toBe("PENDING");
    await expect(f.api()("status",f.auth(created))).rejects.toMatchObject({code:"declined"});
    const child:any=await f.api()("retryDeclined",f.auth(created));expect(child.checkout_uuid).not.toBe(f.checkout_uuid);
    expect(await f.api()("retryDeclined",f.auth(created))).toEqual(child);
    await expect(f.api()("capture",f.capture(created))).rejects.toMatchObject({code:"declined"});
    f.setBehavior("approved");const childToken=randomBytes(32).toString("base64url");
    const childCreated:any=await f.api()("create",{...f.body,checkout_uuid:child.checkout_uuid,recovery_token:childToken});
    await f.api()("capture",f.capture(childCreated,child.checkout_uuid));await f.api()("capture",f.capture(childCreated,child.checkout_uuid));
    expect((await f.api()("recover",{checkout_uuid:child.checkout_uuid,recovery_token:childToken}) as any).status).toBe("paid");
    expect(f.sales()).toHaveLength(2);expect([...f.store.records.values()].map(r=>r.captureAttempts)).toEqual([1,1]);
  });
  it("none is only a genuinely missing successful storage read",async()=>{
    const f=fixture();expect(await f.api()("recover",f.recovery)).toEqual({status:"none"});expect(f.http).not.toHaveBeenCalled();
    f.store.readError=true;expect(await f.api()("recover",f.recovery)).toEqual({status:"unavailable"});
  });
  it("wrong capability cannot expose another record or trigger provider reads",async()=>{
    const f=fixture(),created:any=await f.api()("create",f.body);await f.api()("capture",f.capture(created));const count=f.calls.length;
    expect(await f.api()("recover",{...f.recovery,recovery_token:randomBytes(32).toString("base64url")})).toEqual({status:"unavailable"});
    expect(f.calls).toHaveLength(count);
  });
  it.each([undefined,"bad-hash","0".repeat(64),42])("malformed/missing/mismatched saved recovery hash fails closed",async savedHash=>{
    const f=fixture();await f.api()("create",f.body);f.store.records.get(f.checkout_uuid).recoveryTokenHash=savedHash;
    expect(await f.api()("recover",f.recovery)).toEqual({status:"unavailable"});expect(f.http).not.toHaveBeenCalled();
  });
  it("historical no-capability orders still support old payment auth but not recovery-token bypass",async()=>{
    const f=fixture(),{recovery_token,...oldBody}=f.body,created:any=await f.api()("create",oldBody);
    expect(await f.api()("recover",f.recovery)).toEqual({status:"unavailable"});
    expect((await f.api()("status",f.auth(created)) as any).status).toBe("PENDING");await f.api()("capture",f.capture(created));
    expect((await f.api()("status",f.auth(created)) as any).status).toBe("COMPLETED");
    await expect(f.api()("create",f.body)).rejects.toMatchObject({code:"changed_input"});
  });
  it.each(["paymentToken","paypalOrderId","clientCheckoutUUID","snapshot","completedAt"])('corrupt authorization/completion %s is unavailable, never none',async key=>{
    const f=fixture();await f.api()("create",f.body);const r=f.store.records.get(f.checkout_uuid);
    r[key]=key==="snapshot" ? {source:"other"} : key==="completedAt" ? 1 : "corrupted";
    expect(await f.api()("recover",f.recovery)).toEqual({status:"unavailable"});expect(f.sales()).toHaveLength(0);
  });
  it("provider binding mismatch during recovery is unavailable, not false payment or replay",async()=>{
    const f=fixture("pending"),created:any=await f.api()("create",f.body);await f.api()("capture",f.capture(created));f.setBehavior("mismatch");
    expect(await f.api()("recover",f.recovery)).toEqual({status:"unavailable"});expect(f.store.get(f.checkout_uuid).state).toBe("blocked");expect(f.sales()).toHaveLength(1);
  });
  it("rejects malformed request capability rather than echoing input",async()=>{
    const f=fixture();await expect(f.api()("recover",{...f.recovery,recovery_token:"short"})).rejects.toMatchObject({name:"ZodError"});
    expect(f.store.reads).toBe(0);expect(f.http).not.toHaveBeenCalled();
  });
});

describe("Bounded provider timeout with detached store only",()=>{
  it("a timed-out Sale stays permanently no-replay after service restart",async()=>{
    const store=new DetachedStore(),http=vi.fn((_url:any,init:RequestInit={})=>{
      if(init.method!=="POST") return Promise.resolve(Response.json({content:[],totalElements:0,totalPages:0,number:0,last:true}));
      const body=JSON.parse(String(init.body)),r=[...store.records.values()].find(r=>r.paypalOrderId===body.clientOrderId);
      expect(r.snapshot).toEqual(redesignGlp1Phase1Schema.parse(phase1));expect(r.captureAttempts).toBe(1);expect(r.state).toBe("capture_uncertain");
      return new Promise<Response>(()=>{});
    });
    const deps={store,validate:async(raw:any)=>raw,quoteShipping:async()=>({shippingCents:2500}),config:()=>config,fetch:http as any,providerTimeoutMs:10};
    const service=createRedesignGlp1NetvalvePaymentService(deps),uuid=randomUUID();
    const c=await service.create({clientCheckoutUUID:uuid,plan:"monthly",is_test:true,demo_mode:false,snapshot:redesignGlp1Phase1Schema.parse(phase1),recoveryTokenHash:hash(randomBytes(32).toString("base64url"))});
    const input={clientCheckoutUUID:uuid,paymentToken:c.paymentToken,paypalOrderId:c.paypalOrderId,netvalvePaymentToken:randomUUID()};
    expect((await service.capture(input)).status).toBe("PENDING");
    const restarted=createRedesignGlp1NetvalvePaymentService(deps);
    expect((await restarted.status(input)).status).toBe("PENDING");expect((await restarted.capture(input)).status).toBe("PENDING");
    expect(http.mock.calls.filter(([,init])=>init?.method==="POST")).toHaveLength(1);expect(store.get(uuid).captureAttempts).toBe(1);expect(store.get(uuid).snapshot).toEqual(redesignGlp1Phase1Schema.parse(phase1));
  });
});
