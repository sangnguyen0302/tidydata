import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import {
  LICENSE_STORAGE_KEY,
  clearStoredLicense,
  loadStoredLicense,
  maskLicenseKey,
  saveStoredLicense,
  validateLicenseKey,
} from '../src/license.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('validateLicenseKey rejects empty/whitespace keys without calling fetch', async () => {
  let called = false;
  const res = await validateLicenseKey('   ', {
    fetchImpl: async () => {
      called = true;
      throw new Error('Should not be called');
    },
  });

  assert.equal(called, false);
  assert.equal(res.valid, false);
  assert.equal(res.status, 'empty');
  assert.equal(res.key, '');
  assert.match(res.message, /TIDY-/);
});

test('validateLicenseKey returns valid: true on 200 granted and sends exact Polar payload', async () => {
  let capturedUrl = null;
  let capturedInit = null;

  const res = await validateLicenseKey('  TIDY-1234-ABCD-5678  ', {
    fetchImpl: async (url, init) => {
      capturedUrl = url;
      capturedInit = init;
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: 'granted', expires_at: null }),
      };
    },
  });

  assert.equal(capturedUrl, 'https://api.polar.sh/v1/customer-portal/license-keys/validate');
  assert.equal(capturedInit.method, 'POST');
  assert.equal(capturedInit.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(capturedInit.body), {
    key: 'TIDY-1234-ABCD-5678',
    organization_id: 'ea0efa81-11ce-41f2-92cf-911035e11a73',
  });

  assert.equal(res.valid, true);
  assert.equal(res.status, 'granted');
  assert.equal(res.key, 'TIDY-1234-ABCD-5678');
  assert.equal(res.expiresAt, null);
  assert.match(res.message, /verified/i);
});

test('validateLicenseKey rejects revoked status and expired expires_at', async () => {
  const revoked = await validateLicenseKey('TIDY-REV-0001', {
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ status: 'revoked', expires_at: null }),
    }),
  });
  assert.equal(revoked.valid, false);
  assert.equal(revoked.status, 'revoked');
  assert.match(revoked.message, /revoked/i);

  const nowMs = Date.parse('2026-12-28T00:00:00Z');
  const expired = await validateLicenseKey('TIDY-EXP-0002', {
    now: () => nowMs,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ status: 'granted', expires_at: '2026-12-01T00:00:00Z' }),
    }),
  });
  assert.equal(expired.valid, false);
  assert.equal(expired.status, 'expired');
  assert.match(expired.message, /expired/i);

  const future = await validateLicenseKey('TIDY-FUT-0003', {
    now: () => nowMs,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ status: 'granted', expires_at: '2027-12-01T00:00:00Z' }),
    }),
  });
  assert.equal(future.valid, true);
  assert.equal(future.status, 'granted');
});

test('validateLicenseKey handles 404, 429, and network errors cleanly', async () => {
  const notFound = await validateLicenseKey('TIDY-NOPE-0000', {
    fetchImpl: async () => ({
      ok: false,
      status: 404,
      json: async () => ({ detail: 'Not found' }),
    }),
  });
  assert.equal(notFound.valid, false);
  assert.equal(notFound.status, 'not_found');
  assert.match(notFound.message, /not found/i);
  assert.match(notFound.message, /support@sangne\.com/);

  const limited = await validateLicenseKey('TIDY-RATE-0000', {
    fetchImpl: async () => ({
      ok: false,
      status: 429,
      json: async () => ({ detail: 'Rate limit exceeded' }),
    }),
  });
  assert.equal(limited.valid, false);
  assert.equal(limited.status, 'rate_limited');
  assert.match(limited.message, /wait a moment/i);

  const offline = await validateLicenseKey('TIDY-OFFLINE-0000', {
    fetchImpl: async () => {
      throw new TypeError('Failed to fetch');
    },
  });
  assert.equal(offline.valid, false);
  assert.equal(offline.status, 'network_error');
  assert.match(offline.message, /internet connection/i);
});

test('maskLicenseKey and safe localStorage helpers work cleanly', () => {
  assert.equal(maskLicenseKey('TIDY-ABCD-EFGH-1234'), 'TIDY-...1234');
  assert.equal(maskLicenseKey(''), '');
  assert.equal(maskLicenseKey('SHORTKEY'), 'SH...EY');

  const storage = createMemoryStorage();
  assert.equal(loadStoredLicense(storage), null);

  assert.equal(
    saveStoredLicense({ key: 'TIDY-1111-2222-3333', status: 'granted', expiresAt: null }, storage),
    true
  );
  const loaded = loadStoredLicense(storage);
  assert.equal(loaded.key, 'TIDY-1111-2222-3333');
  assert.equal(loaded.status, 'granted');

  // Expired stored key should not unlock
  storage.setItem(
    LICENSE_STORAGE_KEY,
    JSON.stringify({
      key: 'TIDY-OLD-0000',
      status: 'granted',
      expiresAt: '2020-01-01T00:00:00Z',
    })
  );
  assert.equal(loadStoredLicense(storage, () => Date.parse('2026-12-28T00:00:00Z')), null);

  assert.equal(clearStoredLicense(storage), true);
  assert.equal(loadStoredLicense(storage), null);

  // Blocked storage never throws
  const brokenStorage = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
    removeItem() {
      throw new Error('SecurityError');
    },
  };
  assert.equal(loadStoredLicense(brokenStorage), null);
  assert.equal(saveStoredLicense({ key: 'TIDY-X', status: 'granted' }, brokenStorage), false);
  assert.equal(clearStoredLicense(brokenStorage), false);

  assert.equal(CONFIG.SUPPORT_EMAIL, 'support@sangne.com');
  assert.equal(CONFIG.POLAR_ORG_ID, 'ea0efa81-11ce-41f2-92cf-911035e11a73');
});
