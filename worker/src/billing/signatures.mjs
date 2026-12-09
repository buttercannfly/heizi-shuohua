/**
 * Pure Web Crypto helpers for Creem webhook/redirect signatures,
 * signed heizi_pass cookies, and cross-device recovery pass codes.
 * Zero Node-only dependencies so both Cloudflare Workers and `node --test` share one source of truth.
 */

const ENCODER = new TextEncoder();
const RECOVERY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * @param {ArrayBuffer | Uint8Array} buf
 * @returns {string}
 */
function bytesToHex(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

/**
 * @param {string} input
 * @returns {Promise<string>}
 */
export async function sha256Hex(input) {
  const digest = await crypto.subtle.digest('SHA-256', ENCODER.encode(String(input)));
  return bytesToHex(digest);
}

/**
 * @param {string} secret
 * @param {string} payload
 * @returns {Promise<string>}
 */
export async function hmacSha256Hex(secret, payload) {
  const key = await crypto.subtle.importKey(
    'raw',
    ENCODER.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, ENCODER.encode(payload));
  return bytesToHex(sig);
}

/**
 * Constant-time comparison via fixed-size SHA-256 digests so timingSafeEqual never leaks length.
 * @param {string} a
 * @param {string} b
 * @returns {Promise<boolean>}
 */
export async function timingSafeHexEqual(a, b) {
  if (!a || !b) return false;
  const na = a.trim().toLowerCase();
  const nb = b.trim().toLowerCase();
  if (!/^[0-9a-f]+$/.test(na) || !/^[0-9a-f]+$/.test(nb)) {
    return false;
  }
  const [daBuf, dbBuf] = await Promise.all([
    crypto.subtle.digest('SHA-256', ENCODER.encode(na)),
    crypto.subtle.digest('SHA-256', ENCODER.encode(nb)),
  ]);
  const da = new Uint8Array(daBuf);
  const db = new Uint8Array(dbBuf);
  const subtleWithTiming = /** @type {SubtleCrypto & { timingSafeEqual?: (a: BufferSource, b: BufferSource) => boolean }} */ (
    crypto.subtle
  );
  if (typeof subtleWithTiming.timingSafeEqual === 'function') {
    return subtleWithTiming.timingSafeEqual(da, db) && na.length === nb.length;
  }
  let diff = 0;
  for (let i = 0; i < da.length; i += 1) {
    diff |= da[i] ^ db[i];
  }
  return diff === 0 && na.length === nb.length;
}

/**
 * Verify Creem `creem-signature` header: bare hex HMAC-SHA256 of raw request body.
 * @param {string} rawBody
 * @param {string} headerSignature
 * @param {string} webhookSecret
 * @returns {Promise<boolean>}
 */
export async function verifyCreemWebhookSignature(rawBody, headerSignature, webhookSecret) {
  if (!rawBody || !headerSignature || !webhookSecret) return false;
  const expected = await hmacSha256Hex(webhookSecret, rawBody);
  return timingSafeHexEqual(headerSignature, expected);
}

/**
 * Verify Creem success_url redirect `signature` query parameter:
 * SHA-256 hex of non-empty params (excluding `signature`) in arrival order joined by `|` + `|salt=${apiKey}`.
 * @param {URLSearchParams} searchParams
 * @param {string} apiKey
 * @returns {Promise<boolean>}
 */
export async function verifyCreemRedirectSignature(searchParams, apiKey) {
  if (!searchParams || !apiKey) return false;
  const received = (searchParams.get('signature') || '').trim();
  if (!received) return false;

  /** @type {string[]} */
  const parts = [];
  for (const [k, v] of searchParams.entries()) {
    if (k === 'signature') continue;
    if (v === null || v === undefined || v === '') continue;
    parts.push(`${k}=${v}`);
  }
  if (parts.length === 0) return false;
  parts.push(`salt=${apiKey}`);

  const expected = await sha256Hex(parts.join('|'));
  return timingSafeHexEqual(received, expected);
}

/**
 * Sign a passId cookie value with a 128-bit HMAC-SHA256 hex tag.
 * @param {string} passId
 * @param {string} secret
 * @returns {Promise<string>}
 */
export async function signPassCookieValue(passId, secret) {
  const mac = await hmacSha256Hex(secret, `pass:${passId}`);
  return `${passId}.${mac.slice(0, 32)}`;
}

/**
 * Verify signed `heizi_pass` cookie and extract passId, or return null if invalid/tampered.
 * @param {string} cookieValue
 * @param {string} secret
 * @returns {Promise<string | null>}
 */
export async function verifyPassCookieValue(cookieValue, secret) {
  if (!cookieValue || !secret) return null;
  const dotIdx = cookieValue.indexOf('.');
  if (dotIdx <= 4) return null;
  const passId = cookieValue.slice(0, dotIdx);
  const tag = cookieValue.slice(dotIdx + 1);
  if (!/^hzp_[A-Za-z0-9_-]{12,40}$/.test(passId) || !/^[0-9a-f]{32}$/i.test(tag)) {
    return null;
  }
  const expectedMac = (await hmacSha256Hex(secret, `pass:${passId}`)).slice(0, 32);
  const ok = await timingSafeHexEqual(tag, expectedMac);
  return ok ? passId : null;
}

/**
 * Generate a human-readable cross-device recovery code: HZ-XXXX-XXXX-XXXX.
 * @returns {string}
 */
export function generateRecoveryCode() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  let chars = '';
  for (let i = 0; i < bytes.length; i += 1) {
    chars += RECOVERY_ALPHABET[bytes[i] % RECOVERY_ALPHABET.length];
  }
  return `HZ-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

/**
 * Normalize user-entered recovery code to canonical `HZ-XXXX-XXXX-XXXX` or return null if malformed.
 * @param {string} raw
 * @returns {string | null}
 */
export function normalizeRecoveryCode(raw) {
  const compact = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!/^HZ[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}$/.test(compact)) {
    return null;
  }
  const body = compact.slice(2);
  return `HZ-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`;
}
