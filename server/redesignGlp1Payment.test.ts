import { describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { createRedesignGlp1Api, redesignGlp1MedicalSchema, redesignGlp1Phase1Schema } from "./redesignGlp1Payment";
import { createRedesignGlp1NetvalvePaymentService } from "./redesignGlp1Netvalve";
import type { TirzepatideLpLockedRecord, TirzepatideLpPaymentRecord, TirzepatideLpPaymentStore } from "./tirzepatideLpPayment";

const phase1 = {
  first_name:"Demo",last_name:"Patient",email:"demo.patient@example.com",phone:"+14045550123",date_of_birth:"1985-01-15",
  state:"Georgia",biological_sex:"Female",primary_goal:"Sustainable Weight Loss",pregnancy_breastfeeding:"No",
  height_feet:5,height_inches:6,weight_lbs:220,goal_weight_lbs:170,medical_conditions:[],recent_upcoming_surgery:"No",surgery_details:"",
  prior_glp1_use:"Never Taken",medication_choice:"semaglutide",drug:"semaglutide",plan:"monthly",size:"",source:"redesign",
  shipping_address_line1:"123 Demo St",shipping_address_line2:"",shipping_city:"Atlanta",shipping_state:"Georgia",shipping_zip:"30301"
};
const medical = {current_medications:[],medications_none:true,allergies_text:"",allergies_none:true,gastroparesis:"No",kidney_disease:"No",
  diabetic_retinopathy:"No",prior_weight_loss_surgery:"No",weight_loss_surgery_type:"",weight_loss_surgery_when:"",pregnancy_plans:"No",
  contraception:"",flagged_details:{},optional_notes:"",consent_telehealth:true,consent_compounded:true,consent_terms_privacy:true,
  signature_typed_name:"Demo Patient",consent_documents:["glp1","general","telehealth","privacy","medication"],electronic_signature_agreement:true,
  ackGeneral:true,wConsent:true,generalConsentSigned:true,telehealthConsentSigned:true,privacyPracticesAcknowledged:true,medicationPolicyAcknowledged:true,
  contact_information_agreement:true,sms_opt_in:false,care_selection:"weight-only",hormone_conditions:[],hrt_acknowledged:false};
const config={mode:"sandbox" as const,apiKey:"SYNTHETIC API KEY",clientId:"SYNTHETIC CLIENT",siteId:"synthetic-site-001"};
class FakeStore implements TirzepatideLpPaymentStore<any>{
  records=new Map<string,any>(); saves:any[]=[];
  async withRecord<U>(key:string,work:(locked:TirzepatideLpLockedRecord<any>)=>Promise<U>):Promise<U>{
    return work({read:async()=>this.records.has(key)?structuredClone(this.records.get(key)):null,
      save:async record=>{this.saves.push(structuredClone(record));this.records.set(key,structuredClone(record));}});
  }
  get record(){return [...this.records.values()][0];}
}
function mockService(options:{lost?:boolean;mismatch?:boolean;declined?:boolean}={}){
  const store=new FakeStore(),calls:{method:string;url:string}[]=[];
  const http=vi.fn(async(url:any,init:any={})=>{
    calls.push({url:String(url),method:init.method??"GET"});
    if(String(url).endsWith('/sale')){
      expect(store.record.state).toBe("capture_uncertain");expect(store.record.captureAttempts).toBe(1);
      if(options.lost)throw Error("MOCK LOST ACK");
      return new Response(JSON.stringify(options.declined?{transactionID:100001,responseCode:"GTW_2001",responseCodeType:"DECLINED"}:{transactionID:100001,responseCode:"GTW_1000",responseCodeType:"APPROVED"}));
    }
    const r=store.record;
    if(String(url).includes('/inquiry?'))return new Response(JSON.stringify({transactionID:r.netvalveTransactionId,responseCodeType:"APPROVED",responseCode:"GTW_1000",transactionType:"SALE",amount:r.totalCents/100+(options.mismatch?1:0),currency:"USD",siteId:config.siteId}));
    return new Response(JSON.stringify({clientOrderId:r.paypalOrderId,currency:"USD",orderAmount:r.totalCents/100,transactions:[{transactionId:r.netvalveTransactionId,transactionType:"SALE",status:"APPROVED",amount:r.totalCents/100,currency:"USD"}]}));
  });
  const service=createRedesignGlp1NetvalvePaymentService({store,validate:async(raw:any)=>raw,quoteShipping:async()=>({shippingCents:2500}),config:()=>config,fetch:http as any});
  const input={clientCheckoutUUID:randomUUID(),plan:"monthly" as const,is_test:true,demo_mode:false,snapshot:phase1};
  return {store,calls,service,input,http};
}
describe("Draft-only clinical schemas preserve original validation",()=>{
  it("accepts the selected drug slug while preserving original fields",()=>{expect(redesignGlp1Phase1Schema.parse(phase1).medication_choice).toBe("semaglutide");});
  it.each([{...phase1,medication_choice:"tirzepatide"},{...phase1,drug:"ozempic",medication_choice:"ozempic"},{...phase1,source:"live"},{...phase1,raw_card:"1234"},{...phase1,pregnancy_breastfeeding:""}])("rejects inconsistent or unsafe phase1 %j",p=>{expect(redesignGlp1Phase1Schema.safeParse(p).success).toBe(false);});
  it("accepts all five actual pink docs and explicit contact/SMS consent",()=>{expect(redesignGlp1MedicalSchema.safeParse(medical).success).toBe(true);});
  it.each(["consent_telehealth","consent_compounded","consent_terms_privacy","electronic_signature_agreement","ackGeneral","wConsent","generalConsentSigned","telehealthConsentSigned","privacyPracticesAcknowledged","medicationPolicyAcknowledged","contact_information_agreement"])("rejects unchecked required %s",key=>{expect(redesignGlp1MedicalSchema.safeParse({...medical,[key]:false}).success).toBe(false);});
  it.each([["glp1","general","telehealth","privacy"],["glp1","general","telehealth","privacy","privacy"],["glp1","general","telehealth","privacy","unknown"]].map(ids=>({ids})))("rejects missing/duplicate/unrecognized document IDs $ids",({ids})=>{expect(redesignGlp1MedicalSchema.safeParse({...medical,consent_documents:ids}).success).toBe(false);});
  it("requires the exact pink acknowledgement only for explicit hormone care and breast history",()=>{
    expect(redesignGlp1MedicalSchema.safeParse({...medical,care_selection:"weight-hormone",hormone_conditions:["breast"]}).success).toBe(false);
    expect(redesignGlp1MedicalSchema.safeParse({...medical,care_selection:"weight-hormone",hormone_conditions:["breast"],hrt_acknowledged:true}).success).toBe(true);
    expect(redesignGlp1MedicalSchema.safeParse({...medical,hrt_acknowledged:true}).success).toBe(false);
    expect(redesignGlp1MedicalSchema.safeParse({...medical,care_selection:"weight-hormone",hormone_conditions:["none"]}).success).toBe(true);
  });
  it("keeps original medication/allergy/surgery/signature validation",()=>{
    for(const bad of [{medications_none:false},{allergies_none:false},{prior_weight_loss_surgery:"Yes"},{signature_typed_name:"Demo"},{sms_opt_in:"yes"}])expect(redesignGlp1MedicalSchema.safeParse({...medical,...bad}).success).toBe(false);
  });
});
describe("Same Corepay secure verification using injected mocks only",()=>{
  it("creates no provider order before capture and verifies exactly $154 with one Sale",async()=>{
    const s=mockService();const c=await s.service.create(s.input);expect(s.calls).toHaveLength(0);expect(c.amount).toBe("154.00");
    const auth={clientCheckoutUUID:s.input.clientCheckoutUUID,paymentToken:c.paymentToken,paypalOrderId:c.paypalOrderId,netvalvePaymentToken:randomUUID()};
    const receipt=await s.service.capture(auth);expect(receipt.status).toBe("COMPLETED");expect(receipt.amount).toBe("154.00");
    await s.service.capture(auth);expect(s.calls.filter(c=>c.method==="POST")).toHaveLength(1);expect(s.store.record.outbox).toBeUndefined();
  });
  it("never re-Sales after a lost provider acknowledgement",async()=>{
    const s=mockService({lost:true});const c=await s.service.create(s.input);const auth={clientCheckoutUUID:s.input.clientCheckoutUUID,paymentToken:c.paymentToken,paypalOrderId:c.paypalOrderId,netvalvePaymentToken:randomUUID()};
    expect((await s.service.capture(auth)).status).toBe("PENDING");expect((await s.service.capture(auth)).status).toBe("PENDING");
    expect(s.calls.filter(c=>c.method==="POST")).toHaveLength(1);expect(s.store.record.verifiedPayment).toBeUndefined();
  });
  it("rejects a different inquiry amount without declaring verified payment",async()=>{
    const s=mockService({mismatch:true});const c=await s.service.create(s.input);await expect(s.service.capture({clientCheckoutUUID:s.input.clientCheckoutUUID,paymentToken:c.paymentToken,paypalOrderId:c.paypalOrderId,netvalvePaymentToken:randomUUID()})).rejects.toThrow();expect(s.store.record.verifiedPayment).toBeUndefined();
  });
  it.each(["config","fields","create","capture","status","complete"])("denies normal %s in development before provider/storage access",async action=>{
    const store=new FakeStore(),http=vi.fn(),cfg=vi.fn(()=>config);const api=createRedesignGlp1Api({store,fetch:http as any,config:cfg});
    await expect(api(action,{})).rejects.toThrow("disabled in development");expect(http).not.toHaveBeenCalled();expect(cfg).not.toHaveBeenCalled();expect(store.saves).toHaveLength(0);
  });
});
