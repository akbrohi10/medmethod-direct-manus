import { armVerifiedPaymentLead, rememberPaymentLeadProvenance } from "@/lib/metaLeadPaymentHooks";
import { trpc } from "@/lib/trpc";
import { isConsultationApplePaySource, type ConsultationApplePaySource } from "@shared/consultationApplePay";
import { usePayPalScriptReducer } from "@paypal/react-paypal-js";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { CheckoutAttemptLock } from "./PayPalPaymentForm";

type ApplePayConfig = {
  isEligible: boolean;
  countryCode: string;
  merchantCapabilities: string[];
  supportedNetworks: string[];
};

type ApplePaySdk = {
  config: () => Promise<ApplePayConfig>;
  validateMerchant: (input: { validationUrl: string; displayName: string }) => Promise<{ merchantSession: unknown }>;
  confirmOrder: (input: { orderId: string; token: unknown; billingContact?: unknown }) => Promise<unknown>;
};

type NativeApplePaySession = {
  onvalidatemerchant: ((event: { validationURL: string }) => void) | null;
  onpaymentauthorized: ((event: { payment: { token: unknown; billingContact?: unknown } }) => void) | null;
  oncancel: (() => void) | null;
  begin: () => void;
  abort: () => void;
  completeMerchantValidation: (merchantSession: unknown) => void;
  completePayment: (status: number) => void;
};

type NativeApplePaySessionConstructor = {
  new (version: number, paymentRequest: Record<string, unknown>): NativeApplePaySession;
  canMakePayments: () => boolean;
  STATUS_SUCCESS: number;
  STATUS_FAILURE: number;
};

type ApplePayWindow = Window & {
  ApplePaySession?: NativeApplePaySessionConstructor;
  paypal?: { Applepay?: () => ApplePaySdk };
};

const APPLE_PAY_SDK_ID = "masterclass-apple-pay-sdk";
const APPLE_PAY_SDK_SRC = "https://applepay.cdn-apple.com/jsapi/1.latest/apple-pay-sdk.js";

/** Reuse the existing SDK only, with a deadline even if its load event already fired. */
function loadApplePaySdk(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("Apple Pay is available only in a browser."));
  if ((window as ApplePayWindow).ApplePaySession) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const existing = document.getElementById(APPLE_PAY_SDK_ID) as HTMLScriptElement | null;
    const script = existing ?? document.createElement("script");
    const finish = () => {
      cleanup();
      if ((window as ApplePayWindow).ApplePaySession) resolve();
      else reject(new Error("Apple Pay is unavailable."));
    };
    const fail = () => { cleanup(); reject(new Error("Apple Pay could not load.")); };
    const timer = setTimeout(fail, 5000);
    const cleanup = () => {
      clearTimeout(timer);
      script.removeEventListener("load", finish);
      script.removeEventListener("error", fail);
    };
    script.addEventListener("load", finish, { once: true });
    script.addEventListener("error", fail, { once: true });
    if (!existing) {
      script.id = APPLE_PAY_SDK_ID;
      script.src = APPLE_PAY_SDK_SRC;
      script.async = true;
      document.head.appendChild(script);
    }
  });
}

const UNCONFIRMED_MESSAGE = "Your Apple Pay deposit has not been confirmed. Do not make another payment. Please contact the clinic to check its status.";
const FALLBACK_MESSAGE = "Apple Pay could not complete the deposit. Please use your card instead.";

interface PayPalApplePayOptionProps {
  patientName: string;
  patientEmail: string;
  patientPhone: string;
  landingPage: ConsultationApplePaySource;
  remainingAmountCents?: number;
  referralCode?: string;
  referralControl?: ReactNode;
  /** Check eligibility while the homepage keeps its existing card selection. */
  eligibilityOnly?: boolean;
  metaLeadExcluded?: boolean;
  onUseCard: () => void;
  onAvailableChange: (available: boolean) => void;
  onPaymentId: (paymentId: number) => void;
  onComplete: () => void;
  onError: (message: string) => void;
  checkoutLock?: CheckoutAttemptLock;
}

/** Saved Apple Pay uses apple_pay.vault_id, separate from the existing card vault. */
export default function PayPalApplePayOption({
  patientName,
  patientEmail,
  patientPhone,
  landingPage,
  remainingAmountCents = 14900,
  referralCode,
  referralControl,
  eligibilityOnly = false,
  metaLeadExcluded = true,
  onUseCard,
  onAvailableChange,
  onPaymentId,
  onComplete,
  onError,
  checkoutLock,
}: PayPalApplePayOptionProps) {
  const [{ isPending, isResolved }] = usePayPalScriptReducer();
  const [applePay, setApplePay] = useState<ApplePaySdk | null>(null);
  const [config, setConfig] = useState<ApplePayConfig | null>(null);
  const [consentKey, setConsentKey] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const reportedAvailability = useRef<boolean | null>(null);
  const busyRef = useRef(false);
  // Never replay an authorization, including after an uncertain provider response.
  const authorizationStartedRef = useRef(false);
  const currentConsentKey = `${remainingAmountCents}:${referralCode ?? ""}`;
  const consented = consentKey === currentConsentKey;
  const consentRef = useRef<string | null>(null);
  const pricingRef = useRef(currentConsentKey);
  pricingRef.current = currentConsentKey;
  const remainingLabel = `$${(remainingAmountCents / 100).toFixed(remainingAmountCents % 100 === 0 ? 0 : 2)}`;

  const createOrder = trpc.paypal.createApplePayOrder.useMutation();
  const captureOrder = trpc.paypal.captureApplePayOrder.useMutation();

  const reportAvailability = (available: boolean) => {
    if (reportedAvailability.current === available) return;
    reportedAvailability.current = available;
    onAvailableChange(available);
  };

  useEffect(() => {
    setConsentKey(null);
    consentRef.current = null;
    setMessage(null);
  }, [remainingAmountCents, referralCode]);

  useEffect(() => {
    let mounted = true;
    if (isPending) return;
    if (!isResolved || !isConsultationApplePaySource(landingPage)) {
      setChecking(false);
      reportAvailability(false);
      return;
    }

    const checkEligibility = async () => {
      try {
        await loadApplePaySdk();
        const appleWindow = window as ApplePayWindow;
        const Session = appleWindow.ApplePaySession;
        const paypalApplePay = appleWindow.paypal?.Applepay?.();
        if (!Session || !Session.canMakePayments() || !paypalApplePay) {
          if (mounted) { setChecking(false); reportAvailability(false); }
          return;
        }
        const nextConfig = await paypalApplePay.config();
        if (!mounted) return;
        const available = nextConfig.isEligible === true;
        setApplePay(available ? paypalApplePay : null);
        setConfig(available ? nextConfig : null);
        setChecking(false);
        reportAvailability(available);
      } catch {
        if (mounted) { setChecking(false); reportAvailability(false); }
      }
    };

    void checkEligibility();
    return () => { mounted = false; };
  }, [isPending, isResolved, landingPage]);

  const startApplePay = () => {
    if (busyRef.current || authorizationStartedRef.current) return;
    if (!consented || consentRef.current !== currentConsentKey) {
      setMessage("Please agree to save Apple Pay for the disclosed remaining balance before continuing.");
      return;
    }
    const appleWindow = window as ApplePayWindow;
    const Session = appleWindow.ApplePaySession;
    if (!Session || !applePay || !config || !Session.canMakePayments()) {
      onError("Apple Pay is not available on this device. Please use your card instead.");
      onUseCard();
      return;
    }

    if (checkoutLock && !checkoutLock.acquire()) return;
    busyRef.current = true;
    setMessage(null);
    setProcessing(true);
    let sessionActive = true;
    let merchantValidationStarted = false;

    try {
      const session = new Session(4, {
        countryCode: config.countryCode,
        merchantCapabilities: config.merchantCapabilities,
        supportedNetworks: config.supportedNetworks,
        currencyCode: "USD",
        requiredBillingContactFields: ["postalAddress"],
        total: { label: "MedMethod Direct", type: "final", amount: "50.00" },
      });

      session.onvalidatemerchant = (event) => {
        if (!sessionActive || merchantValidationStarted) return;
        merchantValidationStarted = true;
        void applePay.validateMerchant({ validationUrl: event.validationURL, displayName: "MedMethod Direct" })
          .then((result) => { if (sessionActive) session.completeMerchantValidation(result.merchantSession); })
          .catch(() => {
            sessionActive = false;
            session.abort();
            setProcessing(false);
            if (authorizationStartedRef.current) { setMessage(UNCONFIRMED_MESSAGE); onError(UNCONFIRMED_MESSAGE); }
            else { busyRef.current = false; checkoutLock?.release(); onError(FALLBACK_MESSAGE); onUseCard(); }
          });
      };

      session.onpaymentauthorized = (event) => {
        if (!sessionActive || authorizationStartedRef.current) return;
        if (pricingRef.current !== currentConsentKey || consentRef.current !== currentConsentKey) {
          sessionActive = false;
          session.completePayment(Session.STATUS_FAILURE);
          busyRef.current = false;
          checkoutLock?.release();
          setProcessing(false);
          setMessage("Your remaining balance changed. Please review and agree again before continuing.");
          return;
        }
        authorizationStartedRef.current = true;
        void (async () => {
          let created;
          let result;
          try {
            created = await createOrder.mutateAsync({
              patientName, patientEmail, patientPhone, landingPage,
              saveForFuture: true,
              ...(referralCode ? { referralCode } : {}),
              expectedRemainingAmountCents: remainingAmountCents,
            });
            rememberPaymentLeadProvenance("paypal", created.orderId, { excluded: metaLeadExcluded });
            onPaymentId(created.paymentId);
            await applePay.confirmOrder({ orderId: created.orderId, token: event.payment.token, billingContact: event.payment.billingContact });
            result = await captureOrder.mutateAsync({ orderId: created.orderId, paymentId: created.paymentId });
            if (result.success !== true) throw new Error("Unconfirmed payment");
          } catch {
            sessionActive = false;
            session.completePayment(Session.STATUS_FAILURE);
            setProcessing(false);
            setMessage(UNCONFIRMED_MESSAGE);
            onError(UNCONFIRMED_MESSAGE);
            return;
          }
          sessionActive = false;
          session.completePayment(Session.STATUS_SUCCESS);
          armVerifiedPaymentLead("/thank-you", "paypal", created.orderId, result.metaLeadLivePayment === true);
          onComplete();
        })();
      };

      session.oncancel = () => {
        if (!sessionActive) return;
        sessionActive = false;
        setProcessing(false);
        if (authorizationStartedRef.current) { setMessage(UNCONFIRMED_MESSAGE); onError(UNCONFIRMED_MESSAGE); }
        else { busyRef.current = false; checkoutLock?.release(); onUseCard(); }
      };
      session.begin();
    } catch {
      sessionActive = false;
      setProcessing(false);
      if (authorizationStartedRef.current) { setMessage(UNCONFIRMED_MESSAGE); onError(UNCONFIRMED_MESSAGE); }
      else { busyRef.current = false; checkoutLock?.release(); onError(FALLBACK_MESSAGE); onUseCard(); }
    }
  };

  if (eligibilityOnly) return null;
  if (checking || isPending) {
    return <div data-masterclass-apple-pay-loading className="py-4 text-center text-sm text-gray-400">Checking Apple Pay availability…</div>;
  }
  if (!applePay || !config) return null;

  return (
    <section data-masterclass-apple-pay-option className="rounded-xl border border-gray-200 bg-white p-4">
      <p className="mb-3 text-sm font-semibold text-gray-800">Pay securely with Apple Pay</p>
      {referralControl && <fieldset disabled={processing || authorizationStartedRef.current || checkoutLock?.isLocked()} className="m-0 min-w-0 border-0 p-0">{referralControl}</fieldset>}
      {referralCode === "LECTURE50" && remainingAmountCents === 9900 && <p className="mb-3 text-xs font-semibold text-green-700">LECTURE50 applied — $50 consultation credit. $50 deposit today and $99 remaining at your appointment.</p>}
      <label data-masterclass-apple-pay-consent className="mb-3 flex cursor-pointer items-start gap-2 text-xs leading-relaxed text-gray-600">
        <input
          type="checkbox"
          checked={consented}
          disabled={processing || authorizationStartedRef.current}
          onChange={(event) => {
            if (busyRef.current || authorizationStartedRef.current) return;
            const key = event.target.checked ? currentConsentKey : null;
            consentRef.current = key;
            setConsentKey(key);
            setMessage(null);
          }}
          className="mt-0.5 h-4 w-4 shrink-0 accent-black"
        />
        <span>I authorize MedMethod Direct to securely save this Apple Pay payment method through PayPal and automatically charge the remaining {remainingLabel} balance on the day of my appointment. The $50 deposit is charged today.</span>
      </label>
      <button
        data-masterclass-apple-pay-button
        type="button"
        onClick={startApplePay}
        disabled={processing || authorizationStartedRef.current}
        className="flex h-[52px] w-full items-center justify-center rounded-xl bg-black text-base font-semibold text-white transition-opacity disabled:cursor-wait disabled:opacity-60"
        style={{ WebkitAppearance: "-apple-pay-button", background: "#000", color: "#fff" }}
      >
        {processing ? "Processing Apple Pay…" : "Buy with Apple Pay"}
      </button>
      {message && <p role="alert" className="mt-2 text-xs font-medium text-red-600">{message}</p>}
      <div className="my-4 flex items-center gap-3 text-xs text-gray-400" aria-hidden="true"><span className="h-px flex-1 bg-gray-200" /><span>OR</span><span className="h-px flex-1 bg-gray-200" /></div>
      <button
        data-masterclass-use-card
        type="button"
        onClick={() => { if (!busyRef.current && !authorizationStartedRef.current && !checkoutLock?.isLocked()) onUseCard(); }}
        disabled={processing || authorizationStartedRef.current}
        className="w-full rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm font-semibold text-gray-700 transition hover:border-gray-400 hover:bg-gray-50"
      >Pay with card instead</button>
    </section>
  );
}
