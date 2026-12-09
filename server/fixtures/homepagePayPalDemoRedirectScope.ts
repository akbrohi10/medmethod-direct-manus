/** Test-only exact inverse of the approved Sandbox-to-calendar redirect follow-up. */
import { createHash } from "node:crypto";
const entries = {
  "client/src/components/home1/LpConsultationModal2.tsx": {
    "beforeSHA": "4d99e5651c988e0b413cd3c6ee1061aba7c39d035a952cfad7c798b432cdf5df",
    "afterSHA": "9ecb9cfd9e65afb42bec0b2e94fde3bcbee4cd568bb85c4b509f549f86818e97",
    "fragments": [
      {
        "start": 33236,
        "end": 33466,
        "after": "      // The owner accepts the existing Live calendar; retain demo tracking exclusions.\n      window.location.assign(\"/thank-you?prefill=demo\");\n      return; // No payment webhook, patient email or scheduled balance for Sandbox.\n",
        "before": "      return; // No real booking calendar, GHL message or scheduled balance.\n"
      }
    ]
  },
  "client/src/pages/ThankYou.tsx": {
    "beforeSHA": "9b4fa926f27281fc86834b35c8761853b4736b86e3e0829a86d362662c9bd2c0",
    "afterSHA": "0da36004422f5db93963d661c51f1505c98f62f0849ea32d7fb8777fef2b6ff9",
    "fragments": [
      {
        "start": 351,
        "end": 396,
        "after": "import { useEffect, useState } from \"react\";\n",
        "before": "import { useEffect } from \"react\";\n"
      },
      {
        "start": 519,
        "end": 605,
        "after": "import { homepagePayPalDemoConfirmationRequested } from \"@shared/homepagePayPalDemo\";\n",
        "before": ""
      },
      {
        "start": 2050,
        "end": 2292,
        "after": "  const [homepageDemo] = useState(() => typeof window !== \"undefined\" && homepagePayPalDemoConfirmationRequested(window));\n  useEffect(() => {\n    if (homepageDemo) return;\n    return installPhysicianScheduleListener();\n  }, [homepageDemo]);\n",
        "before": "  useEffect(() => installPhysicianScheduleListener(), []);\n"
      },
      {
        "start": 2469,
        "end": 2528,
        "after": "    if (homepageDemo || thankYouConversionTracked) return;\n",
        "before": "    if (thankYouConversionTracked) return;\n"
      },
      {
        "start": 3080,
        "end": 3102,
        "after": "  }, [homepageDemo]);\n",
        "before": "  }, []);\n"
      }
    ]
  },
  "shared/homepagePayPalDemo.ts": {
    "beforeSHA": "972331b1c34e61b65d30afd1bd2c66a18701194cda3ef9352fdbd9e22d4ee46f",
    "afterSHA": "e07b3b35e74cb5df634fca0db3f12f141672c0dffb89bd1eb6edad952410d4ad",
    "fragments": [
      {
        "start": 759,
        "end": 1113,
        "after": "\n/** Confirmation-only tracking exclusion; never selects payment credentials. */\nexport function homepagePayPalDemoConfirmationRequested(browser: {\n  location: { pathname: string; search: string };\n}): boolean {\n  return browser.location.pathname === \"/thank-you\" &&\n    new URLSearchParams(browser.location.search).getAll(\"prefill\").includes(\"demo\");\n}\n",
        "before": ""
      }
    ]
  }
};
export const HOMEPAGE_PAYPAL_DEMO_REDIRECT_SOURCE_PATHS = Object.keys(entries);
export function beforeHomepagePayPalDemoRedirect(file: string, source: string): string {
  const entry = entries[file as keyof typeof entries];
  if (!entry) return source;
  const sha = (value: string) => createHash("sha256").update(value).digest("hex");
  if (sha(source) === entry.beforeSHA) return source;
  if (sha(source) !== entry.afterSHA) throw Error("Homepage PayPal demo redirect source scope mismatch");
  for (const fragment of [...entry.fragments].reverse()) {
    if (source.slice(fragment.start, fragment.end) !== fragment.after) throw Error("Homepage PayPal demo redirect fragment mismatch");
    source = source.slice(0, fragment.start) + fragment.before + source.slice(fragment.end);
  }
  if (sha(source) !== entry.beforeSHA) throw Error("Homepage PayPal demo redirect inverse mismatch");
  return source;
}
