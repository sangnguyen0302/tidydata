/**
 * TidyData configuration.
 *
 * Update POLAR_CHECKOUT_URL or PRO_PRICE_LABEL below whenever your Polar.sh
 * product settings change. No build step is required — push to GitHub Pages
 * and the checkout CTAs update automatically.
 */
export const CONFIG = Object.freeze({
  APP_NAME: 'TidyData',
  TAGLINE: 'Privacy-First CSV & JSON Cleaner & Formatter',
  VERSION: '1.0.0',
  PRO_PRICE_LABEL: '$15',
  PRO_PRICE_TERM: 'one-time',
  PRO_PRICE_NOTE: '$15 USD / ₫375,000 VND one-time',
  POLAR_CHECKOUT_URL: 'https://buy.polar.sh/polar_cl_tbIF8KKZIw86kM14m7xs5BdcsrppeLPKhoEfm3AB0Nr',
  // Optional Polar.sh license validation endpoint (not yet connected in this static MVP)
  POLAR_LICENSE_KEY_HELP_URL: 'https://docs.polar.sh/',
  PREVIEW_ROW_LIMIT: 50,
  MAX_RECOMMENDED_FILE_MB: 25,
});

/**
 * Returns true once a real external https:// checkout URL has been configured.
 */
export function isCheckoutConfigured(url = CONFIG.POLAR_CHECKOUT_URL) {
  return typeof url === 'string' && /^https:\/\/\S+$/i.test(url.trim());
}
