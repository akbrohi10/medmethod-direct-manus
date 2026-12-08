/* Landing-page reviews only. Empty until the owner supplies at least three real, approved reviews.
 * Each entry: { firstName, lastInitial, text, date: 'YYYY-MM-DD', source,
 *               sourceUrl: 'https://...', verified: true, approved: true }.
 * Owner must verify authenticity and permission before setting the approval flags.
 * No stars, weight-loss figures, or before/after claims. This file contains no patient intake data.
 * googleReviewsUrl stays null until the owner provides the real Google review URL.
 */
window.MmdTirzepatideLpReviewsConfig = Object.freeze({
  reviews: Object.freeze([]),
  googleReviewsUrl: null
});
