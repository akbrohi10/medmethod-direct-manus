/** Test-only exact inverse of the homepage demo change; unknown mutations fail closed. */
import { createHash } from "node:crypto";
import { beforeHomepagePayPalDemoRedirect } from "./homepagePayPalDemoRedirectScope";
const entries = {
  "client/index.html": {
    "beforeSHA": "552916020af9626a0a6cf433b111f479fffb74ea340353b7589dbbc446df3bb3",
    "afterSHA": "8b2b2f68a5dd5ed7addb3351a37f61ad95c49f4d095f05df96a63402ed9be8a9",
    "fragments": [
      {
        "start": 1225,
        "end": 1539,
        "after": ">\n    <script id=\"mmd-homepage-paypal-demo\">\n      Object.defineProperty(window, \"__mmdHomepagePayPalDemo\", {\n        value: window.location.pathname === \"/\" && new URLSearchParams(window.location.search).getAll(\"prefill\").indexOf(\"demo\") !== -1,\n        writable: false, configurable: false\n      });\n    </script",
        "before": ""
      }
    ]
  },
  "client/src/pages/HomeHrt3.tsx": {
    "beforeSHA": "e52ba745f63b0091755182404061776a1251accadc2a0defc28bbb2450ef88d8",
    "afterSHA": "a2fc801c025ff24b8e780c3e9f13eada66c50e6279bc2112d6d5df9dd98ceaf8",
    "fragments": [
      {
        "start": 892,
        "end": 966,
        "after": "\";\nimport { homepagePayPalDemoRequested } from \"@shared/homepagePayPalDemo",
        "before": ""
      },
      {
        "start": 9500,
        "end": 9611,
        "after": ");\n  const [homepageDemo] = useState(() => typeof window !== \"undefined\" && homepagePayPalDemoRequested(window)",
        "before": ""
      },
      {
        "start": 39263,
        "end": 39299,
        "after": "  homepageDemo={homepageDemo}\n      ",
        "before": ""
      }
    ]
  },
  "client/src/components/home1/LpConsultationModal2.tsx": {
    "beforeSHA": "d8d117ce7f0fcfd2132e37307db04046c4347137efffbaec60046a0849a4249a",
    "afterSHA": "4d99e5651c988e0b413cd3c6ee1061aba7c39d035a952cfad7c798b432cdf5df",
    "fragments": [
      {
        "start": 1630,
        "end": 1731,
        "after": "?: boolean;\n  /** Only the homepage can request the dedicated Sandbox payment test. */\n  homepageDemo",
        "before": ""
      },
      {
        "start": 18882,
        "end": 18906,
        "after": "  homepageDemo = false,\n",
        "before": ""
      },
      {
        "start": 18917,
        "end": 19048,
        "after": "\n  const isHomepageDemo = homepageDemo && landingPage === \"/\" && startAtPayment;\n  const [demoPaid, setDemoPaid] = useState(false);",
        "before": ""
      },
      {
        "start": 20648,
        "end": 20690,
        "after": "isHomepageDemo ? { homepageDemo: true } : ",
        "before": ""
      },
      {
        "start": 20752,
        "end": 20780,
        "after": " isHomepageDemo ? \"paypal\" :",
        "before": ""
      },
      {
        "start": 20976,
        "end": 20995,
        "after": " && !isHomepageDemo",
        "before": ""
      },
      {
        "start": 26576,
        "end": 26608,
        "after": "if (isHomepageDemo) return;\n    ",
        "before": ""
      },
      {
        "start": 26832,
        "end": 26848,
        "after": ", isHomepageDemo",
        "before": ""
      },
      {
        "start": 33189,
        "end": 33323,
        "after": "if (isHomepageDemo) {\n      setDemoPaid(true);\n      return; // No real booking calendar, GHL message or scheduled balance.\n    }\n    ",
        "before": ""
      },
      {
        "start": 33780,
        "end": 33812,
        "after": "\n    if (isHomepageDemo) return;",
        "before": ""
      },
      {
        "start": 35451,
        "end": 35483,
        "after": "\n    if (isHomepageDemo) return;",
        "before": ""
      },
      {
        "start": 37772,
        "end": 37796,
        "after": "DemoPaid(false);\n    set",
        "before": ""
      },
      {
        "start": 38469,
        "end": 38481,
        "after": " || demoPaid",
        "before": ""
      },
      {
        "start": 58097,
        "end": 58757,
        "after": "isHomepageDemo && demoPaid && (\n            <div data-homepage-sandbox-confirmed data-hj-suppress data-cs-mask className=\"px-6 py-10 text-center\" role=\"status\">\n              <h2 className=\"mb-3 text-2xl font-bold text-gray-900\">Sandbox payment confirmed</h2>\n              <p className=\"mb-6 text-sm text-gray-600\">Your PayPal Sandbox test payment succeeded. No real charge, appointment, patient message or future charge was created.</p>\n              <button type=\"button\" onClick={handleClose} className=\"w-full rounded-xl py-3 font-semibold text-white\" style={{ background: BRAND_GRADIENT }}>Close test</button>\n            </div>\n          )}\n\n          {",
        "before": ""
      },
      {
        "start": 58820,
        "end": 58833,
        "after": " && !demoPaid",
        "before": ""
      },
      {
        "start": 60435,
        "end": 60705,
        "after": "isHomepageDemo && (\n                <p data-homepage-sandbox-notice className=\"mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800\" role=\"status\">PayPal Sandbox — test cards only. No real charge or booking.</p>\n              )}\n              {",
        "before": ""
      },
      {
        "start": 61135,
        "end": 61183,
        "after": "homepageDemo={isHomepageDemo}\n                  ",
        "before": ""
      },
      {
        "start": 61201,
        "end": 61219,
        "after": "isHomepageDemo || ",
        "before": ""
      },
      {
        "start": 66386,
        "end": 66399,
        "after": "!demoPaid && ",
        "before": ""
      },
      {
        "start": 66804,
        "end": 66823,
        "after": " && !isHomepageDemo",
        "before": ""
      }
    ]
  },
  "client/src/components/home1/PayPalPaymentForm.tsx": {
    "beforeSHA": "3a07aa5c06ce4546ab8a5a65070fe7eb42bebc7ded4293d826bcd4a7126566cf",
    "afterSHA": "9aa55fe3631b6349086d7e25ade0d4389a077772b6987d27c11be08e5e8220d1",
    "fragments": [
      {
        "start": 1471,
        "end": 1581,
        "after": "?: boolean;\n  /** Dedicated homepage test: never select Live or save a future-charge method. */\n  homepageDemo",
        "before": ""
      },
      {
        "start": 9076,
        "end": 9092,
        "after": "homepageDemo,\n  ",
        "before": ""
      },
      {
        "start": 9262,
        "end": 9287,
        "after": ";\n  homepageDemo: boolean",
        "before": ""
      },
      {
        "start": 9662,
        "end": 9908,
        "after": "homepageDemo && (result.success !== true || result.homepageDemo !== true)) {\n        onError(\"Sandbox payment could not be verified. Do not make another payment.\");\n        setSubmitting(false);\n        return;\n      }\n      if (!homepageDemo && ",
        "before": ""
      },
      {
        "start": 9998,
        "end": 10033,
        "after": " \"metaLeadLivePayment\" in result &&",
        "before": ""
      },
      {
        "start": 10472,
        "end": 10530,
        "after": ", ...(homepageDemo ? { homepageDemo: true as const } : {})",
        "before": ""
      },
      {
        "start": 11281,
        "end": 11305,
        "after": "homepageDemo = false,\n  ",
        "before": ""
      },
      {
        "start": 11565,
        "end": 11614,
        "after": "homepageDemo ? { homepageDemo: true } : undefined",
        "before": ""
      },
      {
        "start": 12105,
        "end": 12122,
        "after": "!homepageDemo && ",
        "before": ""
      },
      {
        "start": 12473,
        "end": 12679,
        "after": "if (homepageDemo && (landingPage !== \"/\" || clientIdQuery.data.mode !== \"sandbox\")) {\n      setInitError(\"Sandbox checkout is unavailable. Live payment is disabled for this test.\");\n      return;\n    }\n    ",
        "before": ""
      },
      {
        "start": 12799,
        "end": 12857,
        "after": ", ...(homepageDemo ? { homepageDemo: true as const } : {})",
        "before": ""
      },
      {
        "start": 12975,
        "end": 12991,
        "after": " homepageDemo ||",
        "before": ""
      },
      {
        "start": 14610,
        "end": 14711,
        "after": "{homepageDemo ? \"PayPal Sandbox credentials are missing. Live payment is disabled for this test.\" : \"",
        "before": ""
      },
      {
        "start": 14794,
        "end": 14796,
        "after": "\"}",
        "before": ""
      },
      {
        "start": 15560,
        "end": 15564,
        "after": "!hom",
        "before": "tru"
      },
      {
        "start": 15565,
        "end": 15573,
        "after": "pageDemo",
        "before": ""
      },
      {
        "start": 16353,
        "end": 16391,
        "after": "}\n          homepageDemo={homepageDemo",
        "before": ""
      }
    ]
  },
  "server/routers/paypal.ts": {
    "beforeSHA": "77a6335c07ea74735001584ff0453e156b6847fd1348bbeac809c5f66adcfd6a",
    "afterSHA": "495a597b8f2b7799924132dddd1145682b9771cc1a9704a20a17215e74fc2a87",
    "fragments": [
      {
        "start": 1333,
        "end": 1441,
        "after": "\";\nimport { HOMEPAGE_PAYPAL_DEMO_SOURCE, isHomepagePayPalDemoPayment } from \"../../shared/homepagePayPalDemo",
        "before": ""
      },
      {
        "start": 3517,
        "end": 3781,
        "after": "payment = await getPaymentById(paymentId);\n  if (!payment) return { success: false, error: \"Payment record not found\" };\n  if (isHomepagePayPalDemoPayment(payment)) return { success: false, error: \"Homepage Sandbox tests cannot charge a future balance\" };\n  const ",
        "before": ""
      },
      {
        "start": 3909,
        "end": 3909,
        "after": "",
        "before": " };\n\n  const payment = await getPaymentById(paymentId);\n  if (!payment) return { success: false, error: \"Payment record not found\""
      },
      {
        "start": 9665,
        "end": 9757,
        "after": "\n    .input(z.object({ homepageDemo: z.literal(true).optional() }).strict().optional())\n    ",
        "before": ""
      },
      {
        "start": 9771,
        "end": 9780,
        "after": "{ input }",
        "before": ""
      },
      {
        "start": 9786,
        "end": 9841,
        "after": "\n    const homepageDemo = input?.homepageDemo === true;",
        "before": ""
      },
      {
        "start": 9981,
        "end": 10007,
        "after": "homepageDemo ? \"paypal\" : ",
        "before": ""
      },
      {
        "start": 10035,
        "end": 10062,
        "after": " homepageDemo ? \"sandbox\" :",
        "before": ""
      },
      {
        "start": 10111,
        "end": 10166,
        "after": " homepageDemo && !settings.sandboxClientSecret ? null :",
        "before": ""
      },
      {
        "start": 10320,
        "end": 10346,
        "after": ": homepageDemo ? \"paypal\" ",
        "before": ""
      },
      {
        "start": 10893,
        "end": 10943,
        "after": "  homepageDemo: z.literal(true).optional(),\n      ",
        "before": ""
      },
      {
        "start": 10988,
        "end": 11411,
        "after": "\n      const homepageDemo = input.homepageDemo === true;\n      if (homepageDemo && input.landingPage !== \"/\") {\n        throw new TRPCError({ code: \"BAD_REQUEST\", message: \"Sandbox override is only available for the homepage\" });\n      }\n      if (!homepageDemo && input.landingPage === HOMEPAGE_PAYPAL_DEMO_SOURCE) {\n        throw new TRPCError({ code: \"BAD_REQUEST\", message: \"Invalid homepage payment source\" });\n      }",
        "before": ""
      },
      {
        "start": 11590,
        "end": 11617,
        "after": " homepageDemo ? \"sandbox\" :",
        "before": ""
      },
      {
        "start": 12091,
        "end": 12136,
        "after": ": homepageDemo ? HOMEPAGE_PAYPAL_DEMO_SOURCE ",
        "before": ""
      },
      {
        "start": 13623,
        "end": 13645,
        "after": "...(!homepageDemo ? { ",
        "before": ""
      },
      {
        "start": 13653,
        "end": 13653,
        "after": "",
        "before": "\n                 "
      },
      {
        "start": 13682,
        "end": 13682,
        "after": "",
        "before": ",\n               "
      },
      {
        "start": 13684,
        "end": 13692,
        "after": " } : {})",
        "before": ""
      },
      {
        "start": 13873,
        "end": 13934,
        "after": "homepageDemo ? \"https://medmethoddirect.com/?prefill=demo\" : ",
        "before": ""
      },
      {
        "start": 14001,
        "end": 14062,
        "after": ": homepageDemo ? \"https://medmethoddirect.com/?prefill=demo\" ",
        "before": ""
      },
      {
        "start": 14754,
        "end": 14804,
        "after": "  homepageDemo: z.literal(true).optional(),\n      ",
        "before": ""
      },
      {
        "start": 14849,
        "end": 15584,
        "after": "\n      const payment = await getPaymentById(input.paymentId);\n      if (!payment || payment.paymentProvider !== \"paypal\" || payment.paypalOrderId !== input.orderId) {\n        throw new TRPCError({ code: \"BAD_REQUEST\", message: \"Payment order does not match the checkout record\" });\n      }\n      const homepageDemo = isHomepagePayPalDemoPayment(payment);\n      if ((input.homepageDemo && !homepageDemo) || (homepageDemo && payment.paypalMode !== \"sandbox\")) {\n        throw new TRPCError({ code: \"BAD_REQUEST\", message: \"Sandbox payment mode does not match the checkout record\" });\n      }\n      if (homepageDemo && payment.status === \"deposit_paid\") return { success: true, captureId: null, hasVaultToken: false, homepageDemo: true };",
        "before": ""
      },
      {
        "start": 15764,
        "end": 15787,
        "after": "(payment.paypalMode ?? ",
        "before": ""
      },
      {
        "start": 15813,
        "end": 15828,
        "after": ") as PayPalMode",
        "before": ""
      },
      {
        "start": 16260,
        "end": 16402,
        "after": ",\n            ...(homepageDemo ? { \"PayPal-Request-Id\": `homepage-sandbox-capture-${input.paymentId}`, Prefer: \"return=representation\" } : {})",
        "before": ""
      },
      {
        "start": 17242,
        "end": 17272,
        "after": "custom_id?: string;\n          ",
        "before": ""
      },
      {
        "start": 17330,
        "end": 17381,
        "after": "; amount?: { currency_code: string; value: string }",
        "before": ""
      },
      {
        "start": 17569,
        "end": 18419,
        "after": ";\n      }\n\n      if (homepageDemo) {\n        const units = capture.purchase_units;\n        const captures = units?.[0]?.payments?.captures;\n        const nativeCapture = captures?.[0];\n        if (capture.id !== input.orderId || units?.length !== 1 || units[0].custom_id !== String(payment.id) || captures?.length !== 1 || !nativeCapture?.id || nativeCapture.status !== \"COMPLETED\" || nativeCapture.amount?.currency_code !== \"USD\" || nativeCapture.amount.value !== formatUsdFromCents(payment.depositAmount)) {\n          throw new TRPCError({ code: \"BAD_REQUEST\", message: \"Sandbox capture could not be verified for this deposit. Do not make another payment.\" });\n        }\n        await updatePayment(input.paymentId, { status: \"deposit_paid\" });\n        return { success: true, captureId: nativeCapture.id, hasVaultToken: false, homepageDemo: true }",
        "before": ""
      },
      {
        "start": 30667,
        "end": 30843,
        "after": "isHomepagePayPalDemoPayment(payment)) throw new TRPCError({ code: \"BAD_REQUEST\", message: \"Homepage Sandbox tests cannot schedule appointments or future charges\" });\n      if (",
        "before": ""
      }
    ]
  }
} as const;
export function beforeHomepagePayPalDemo(file: string, source: string): string {
  const entry = entries[file as keyof typeof entries];
  if (!entry) return source;
  const sha = (value: string) => createHash("sha256").update(value).digest("hex");
  if (sha(source) === entry.beforeSHA) return source;
  source = beforeHomepagePayPalDemoRedirect(file, source);
  if (sha(source) !== entry.afterSHA) throw Error("Homepage PayPal demo source scope mismatch");
  for (const fragment of [...entry.fragments].reverse()) {
    if (source.slice(fragment.start, fragment.end) !== fragment.after) throw Error("Homepage PayPal demo fragment mismatch");
    source = source.slice(0, fragment.start) + fragment.before + source.slice(fragment.end);
  }
  if (sha(source) !== entry.beforeSHA) throw Error("Homepage PayPal demo inverse mismatch");
  return source;
}
