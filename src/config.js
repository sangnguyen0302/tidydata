/**
 * TidyData configuration.
 *
 * Update POLAR_CHECKOUT_URL, POLAR_ORG_ID, or PRO_PRICE_LABEL below whenever
 * your Polar.sh product settings change. No build step is required — push to
 * GitHub Pages and the app updates automatically.
 *
 * Note: POLAR_ORG_ID and POLAR_VALIDATE_URL are public, unauthenticated
 * Customer Portal values. Never put private API tokens in client-side code.
 */
export const CONFIG = Object.freeze({
  APP_NAME: 'TidyData',
  TAGLINE: 'Privacy-First CSV & JSON Cleaner & Formatter',
  VERSION: '2.1.0',
  SITE_URL: 'https://tidydata.sangne.com/',
  SUPPORT_EMAIL: 'support@sangne.com',
  PRO_REGULAR_PRICE_LABEL: '$15',
  PRO_PRICE_LABEL: '$8.99',
  PRO_PRICE_TERM: 'one-time',
  PRO_PRICE_NOTE: '$8.99 USD / ₫225,000 VND one-time (Launch price, reg. $15)',
  PRO_DISCOUNT_BADGE: 'Launch Offer · 40% Off',
  POLAR_CHECKOUT_URL: 'https://buy.polar.sh/polar_cl_tbIF8KKZIw86kM14m7xs5BdcsrppeLPKhoEfm3AB0Nr',
  POLAR_ORG_ID: 'ea0efa81-11ce-41f2-92cf-911035e11a73',
  POLAR_VALIDATE_URL: 'https://api.polar.sh/v1/customer-portal/license-keys/validate',
  POLAR_LICENSE_PREFIX: 'TIDY',
  PREVIEW_ROW_LIMIT: 50,
  MAX_RECOMMENDED_FILE_MB: 25,
});

/**
 * Returns true once a real external https:// checkout URL has been configured.
 */
export function isCheckoutConfigured(url = CONFIG.POLAR_CHECKOUT_URL) {
  return typeof url === 'string' && /^https:\/\/\S+$/i.test(url.trim());
}
