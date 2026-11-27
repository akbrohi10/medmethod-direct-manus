import { describe, expect, it } from "vitest";
import { validateTirzepatidePhase1, phase1Measurements, tirzepatidePaidPayload, tirzepatidePhase1Summary } from "./tirzepatideLpModel";

export const tirzepatideDummyPhase1 = {
  first_name:"Test", last_name:"Tirzepatide", email:"test+tirz@medmethoddirect.com", phone:"(555) 555-0100",
  date_of_birth:"1985-01-15", state:"Georgia", biological_sex:"Female", primary_goal:"Sustainable Weight Loss",
  pregnancy_breastfeeding:"No", height_feet:5, height_inches:6, weight_lbs:200, goal_weight_lbs:160,
  medical_conditions:[], recent_upcoming_surgery:"No", surgery_details:"", prior_glp1_use:"Never Taken",
  medication_choice:"Tirzepatide", plan:"monthly", shipping_address_line1:"123 Test Street",
  shipping_address_line2:"", shipping_city:"Atlanta", shipping_state:"Georgia", shipping_zip:"30301",
};

describe("Tirzepatide strict checkout contract", () => {
  it("keeps exact answers and normalizes the existing US phone format", () => {
    const p=validateTirzepatidePhase1(tirzepatideDummyPhase1);
    expect(p.phone).toBe("+15555550100");
    expect(p.primary_goal).toBe(tirzepatideDummyPhase1.primary_goal);
    expect(phase1Measurements(p)).toEqual({height_inches:66,bmi:32.3});
  });
  it.each(["cardNum","cardExp","cardCvc","card_number","payment_source","amount","shipping_fee","currency","payment_transaction_id"])("rejects client-owned payment field %s", key => {
    expect(()=>validateTirzepatidePhase1({...tirzepatideDummyPhase1,[key]:"untrusted"})).toThrow("incomplete or invalid");
  });
  it.each(["1985-02-30","not-a-date","2999-01-15"])("rejects invalid or future DOB %s", date_of_birth=>{
    expect(()=>validateTirzepatidePhase1({...tirzepatideDummyPhase1,date_of_birth})).toThrow();
  });
  it("requires applicable follow-ups and does not require the male-skipped pregnancy question",()=>{
    expect(()=>validateTirzepatidePhase1({...tirzepatideDummyPhase1,pregnancy_breastfeeding:""})).toThrow();
    expect(()=>validateTirzepatidePhase1({...tirzepatideDummyPhase1,biological_sex:"Male",pregnancy_breastfeeding:""})).not.toThrow();
    expect(()=>validateTirzepatidePhase1({...tirzepatideDummyPhase1,recent_upcoming_surgery:"Yes"})).toThrow();
  });
  it("preserves all Phase 1 questions in a readable summary",()=>{
    const p=validateTirzepatidePhase1(tirzepatideDummyPhase1);
    const summary=tirzepatidePhase1Summary(p);
    expect(summary.split("\n")).toHaveLength(14);
    expect(summary).toContain("What’s your mobile number?: +15555550100");
    expect(summary).toContain("Have you ever been diagnosed with any of the following?: None of these");
  });
  it("maps server-verified amount and shipping as separate fields, never card fields",()=>{
    const p=validateTirzepatidePhase1(tirzepatideDummyPhase1);
    // A unit-test fixture fee only; this is NOT a configured business shipping charge.
    const result=tirzepatidePaidPayload(p,"00000000-0000-4000-8000-000000000001",{
      order_id:"PAYPALORDER",capture_id:"PAYPALCAPTURE",amount_cents:16134,shipping_fee_cents:1234,
      currency:"USD",environment:"live",paid_at:"2026-11-27T17:00:00Z",
      capture_status:"COMPLETED",is_test:false,
    },"2026-11-27T17:00:00Z");
    expect(result).toMatchObject({event:"mmd_lp.order_paid",plan:"Monthly",amount_paid:"161.34",shipping_fee:"12.34",payment_processor:"paypal",payment_transaction_id:"PAYPALCAPTURE",status:"paid_medical_file_pending"});
    expect(Object.keys(result).filter(k=>/card|cvv|cvc|expiry/i.test(k))).toEqual([]);
  });
  it.each([
    {environment:"sandbox"}, {is_test:true}, {capture_status:"DECLINED"},
    {amount_cents:14900}, {shipping_fee_cents:-1}, {shipping_fee_cents:12.5},
    {currency:"EUR"}, {capture_id:""}, {paid_at:"invalid"},
  ])("rejects an ineligible paid reference %j", change=>{
    const p=validateTirzepatidePhase1(tirzepatideDummyPhase1);
    const reference={order_id:"PAYPALORDER",capture_id:"PAYPALCAPTURE",amount_cents:16134,shipping_fee_cents:1234,
      currency:"USD" as const,environment:"live" as const,paid_at:"2026-11-27T17:00:00Z",capture_status:"COMPLETED" as const,is_test:false};
    expect(()=>tirzepatidePaidPayload(p,"00000000-0000-4000-8000-000000000001",
      {...reference,...change} as unknown as Parameters<typeof tirzepatidePaidPayload>[2],"2026-11-27T17:00:00Z")).toThrow("verified live payment");
  });
});
