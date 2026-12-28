/**
 * TidyData configuration.
 *
 * To enable live Pro checkout later:
 * 1. Create a one-time product ($15-$19) in Polar.sh.
 * 2. Paste your Polar checkout URL into POLAR_CHECKOUT_URL below.
 * 3. No build step is required — push to GitHub Pages and the checkout CTA updates automatically.
 */
export const CONFIG = Object.freeze({
  APP_NAME: 'TidyData',
  TAGLINE: 'Privacy-First CSV & JSON Cleaner & Formatter',
  VERSION: '1.0.0',
  PRO_PRICE_LABEL: '$19',
  PRO_PRICE_TERM: 'one-time',
  // Placeholder — replace with your approved Polar.sh checkout link, e.g. 'https://buy.polar.sh/polar_cl_...'
  POLAR_CHECKOUT_URL: '#buy-pro',
  // Optional Polar.sh license validation endpoint (configure only after setting up Polar)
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
