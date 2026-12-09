/** Dedicated test source; ordinary homepage and every other checkout keep their settings. */
export const HOMEPAGE_PAYPAL_DEMO_SOURCE = "/?prefill=demo";

export function isHomepagePayPalDemoPayment(payment: { landingPage?: string | null }): boolean {
  return payment.landingPage === HOMEPAGE_PAYPAL_DEMO_SOURCE;
}

/** Read only a boolean captured in the head, or the current homepage URL. No storage/cookies. */
export function homepagePayPalDemoRequested(browser: {
  location: { pathname: string; search: string };
  __mmdHomepagePayPalDemo?: boolean;
}): boolean {
  return browser.location.pathname === "/" && (
    browser.__mmdHomepagePayPalDemo === true ||
    new URLSearchParams(browser.location.search).getAll("prefill").includes("demo")
  );
}

/** Confirmation-only tracking exclusion; never selects payment credentials. */
export function homepagePayPalDemoConfirmationRequested(browser: {
  location: { pathname: string; search: string };
}): boolean {
  return browser.location.pathname === "/thank-you" &&
    new URLSearchParams(browser.location.search).getAll("prefill").includes("demo");
}
