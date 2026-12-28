/**
 * TidyData Polar.sh Customer Portal license validation & local storage helpers.
 * Pure ES module — compatible with browsers and Node 18+ unit tests.
 *
 * Uses Polar's public, unauthenticated Customer Portal endpoint (no secret keys).
 * Client-side storage gating is a convenience for a static zero-backend app.
 */
import { CONFIG } from './config.js';

export const LICENSE_STORAGE_KEY = 'tidydata_pro_license';

/**
 * Masks a license key for display (e.g. "TIDY-ABCD-EFGH-1234" -> "TIDY-...1234").
 */
export function maskLicenseKey(rawKey) {
  const key = typeof rawKey === 'string' ? rawKey.trim() : '';
  if (!key) return '';
  if (key.length <= 8) return `${key.slice(0, 2)}...${key.slice(-2)}`;

  const dashIdx = key.indexOf('-');
  const prefix = dashIdx > 0 && dashIdx <= 6 ? key.slice(0, dashIdx + 1) : `${key.slice(0, 4)}`;
  const suffix = key.slice(-4);
  return `${prefix}...${suffix}`;
}

function isExpired(expiresAt, nowMs) {
  if (!expiresAt) return false;
  const parsed = Date.parse(expiresAt);
  if (!Number.isFinite(parsed)) return false;
  return parsed <= nowMs;
}

/**
 * Validates a Polar.sh license key via the public Customer Portal API.
 * Never uses fake bypasses or hardcoded valid keys.
 *
 * @returns {Promise<{ valid: boolean, status: string, message: string, key: string, expiresAt: string | null }>}
 */
export async function validateLicenseKey(
  rawKey,
  {
    fetchImpl = globalThis.fetch,
    orgId = CONFIG.POLAR_ORG_ID,
    endpoint = CONFIG.POLAR_VALIDATE_URL,
    now = Date.now,
  } = {}
) {
  const key = typeof rawKey === 'string' ? rawKey.trim() : '';
  if (!key) {
    return {
      valid: false,
      status: 'empty',
      message: `Please enter your license key (for example, ${CONFIG.POLAR_LICENSE_PREFIX}-...).`,
      key: '',
      expiresAt: null,
    };
  }

  if (typeof fetchImpl !== 'function') {
    return {
      valid: false,
      status: 'network_error',
      message: 'License validation is unavailable in this environment (no fetch support).',
      key,
      expiresAt: null,
    };
  }

  let response;
  try {
    response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        key,
        organization_id: orgId,
      }),
    });
  } catch {
    return {
      valid: false,
      status: 'network_error',
      message:
        'Could not reach Polar.sh to verify this key. Please check your internet connection and try again.',
      key,
      expiresAt: null,
    };
  }

  if (response.status === 429) {
    return {
      valid: false,
      status: 'rate_limited',
      message: 'Too many validation requests. Please wait a moment and try again.',
      key,
      expiresAt: null,
    };
  }

  if (response.status === 404) {
    return {
      valid: false,
      status: 'not_found',
      message: `License key not found. Double-check your key or email ${CONFIG.SUPPORT_EMAIL}.`,
      key,
      expiresAt: null,
    };
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const apiDetail =
      typeof data?.detail === 'string'
        ? data.detail
        : typeof data?.message === 'string'
          ? data.message
          : '';
    return {
      valid: false,
      status: 'error',
      message:
        apiDetail ||
        `Validation failed (HTTP ${response.status}). Please try again or email ${CONFIG.SUPPORT_EMAIL}.`,
      key,
      expiresAt: null,
    };
  }

  const status = typeof data?.status === 'string' ? data.status.toLowerCase() : 'invalid';
  const expiresAt = typeof data?.expires_at === 'string' ? data.expires_at : null;

  if (status !== 'granted') {
    const detail =
      status === 'revoked'
        ? 'This license key has been revoked.'
        : status === 'disabled'
          ? 'This license key is currently disabled.'
          : 'This license key is not active.';
    return {
      valid: false,
      status,
      message: `${detail} Email ${CONFIG.SUPPORT_EMAIL} if you believe this is a mistake.`,
      key,
      expiresAt,
    };
  }

  if (isExpired(expiresAt, now())) {
    return {
      valid: false,
      status: 'expired',
      message: `This license key expired on ${expiresAt.slice(0, 10)}. Email ${CONFIG.SUPPORT_EMAIL} for help.`,
      key,
      expiresAt,
    };
  }

  return {
    valid: true,
    status: 'granted',
    message: 'License verified — TidyData Pro features are active on this device.',
    key,
    expiresAt,
  };
}

/**
 * Loads a previously activated Pro license from localStorage safely.
 * Returns null if missing, malformed, non-granted, expired, or storage is blocked.
 */
export function loadStoredLicense(storage = globalThis.localStorage, now = Date.now) {
  try {
    if (!storage || typeof storage.getItem !== 'function') return null;
    const raw = storage.getItem(LICENSE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed.key !== 'string' ||
      !parsed.key.trim() ||
      parsed.status !== 'granted'
    ) {
      return null;
    }
    const expiresAt = typeof parsed.expiresAt === 'string' ? parsed.expiresAt : null;
    if (isExpired(expiresAt, now())) {
      return null;
    }
    return {
      key: parsed.key.trim(),
      status: 'granted',
      expiresAt,
      validatedAt: typeof parsed.validatedAt === 'string' ? parsed.validatedAt : null,
    };
  } catch {
    return null;
  }
}

/**
 * Saves an activated Pro license to localStorage safely.
 */
export function saveStoredLicense(license, storage = globalThis.localStorage) {
  try {
    if (!storage || typeof storage.setItem !== 'function') return false;
    if (!license || !license.key || license.status !== 'granted') return false;
    const payload = {
      key: String(license.key).trim(),
      status: 'granted',
      expiresAt: typeof license.expiresAt === 'string' ? license.expiresAt : null,
      validatedAt: new Date().toISOString(),
    };
    storage.setItem(LICENSE_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/**
 * Removes any stored Pro license from localStorage safely.
 */
export function clearStoredLicense(storage = globalThis.localStorage) {
  try {
    if (!storage || typeof storage.removeItem !== 'function') return false;
    storage.removeItem(LICENSE_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
