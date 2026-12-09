import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  generateRecoveryCode,
  normalizeRecoveryCode,
  signPassCookieValue,
  verifyCreemRedirectSignature,
  verifyCreemWebhookSignature,
  verifyPassCookieValue,
} from '../worker/src/billing/signatures.mjs';

test('verifyCreemWebhookSignature accepts valid HMAC-SHA256 hex and rejects tampered body or secret', async () => {
  const secret = 'whsec_test_secret_123';
  const rawBody = JSON.stringify({
    id: 'evt_1',
    eventType: 'checkout.completed',
    object: { request_id: 'ord_abc', status: 'paid' },
  });
  const sig = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

  assert.equal(await verifyCreemWebhookSignature(rawBody, sig, secret), true);
  assert.equal(await verifyCreemWebhookSignature(rawBody, sig.toUpperCase(), secret), true);
  assert.equal(await verifyCreemWebhookSignature(rawBody + ' ', sig, secret), false);
  assert.equal(await verifyCreemWebhookSignature(rawBody, 'deadbeef', secret), false);
  assert.equal(await verifyCreemWebhookSignature(rawBody, sig, 'wrong_secret'), false);
  assert.equal(await verifyCreemWebhookSignature(rawBody, sig, ''), false);
});

test('verifyCreemRedirectSignature matches ordered query params + salt={apiKey}', async () => {
  const apiKey = 'creem_test_key_999';
  const basePairs = [
    ['request_id', 'ord_xyz'],
    ['checkout_id', 'ch_123'],
    ['order_id', 'ord_creem_456'],
    ['product_id', 'prod_pack5'],
  ];
  const canonical = basePairs.map(([k, v]) => `${k}=${v}`).join('|') + `|salt=${apiKey}`;
  const sig = crypto.createHash('sha256').update(canonical).digest('hex');

  const params = new URLSearchParams([...basePairs, ['signature', sig]]);
  assert.equal(await verifyCreemRedirectSignature(params, apiKey), true);

  const tampered = new URLSearchParams([...basePairs, ['product_id', 'prod_pack30'], ['signature', sig]]);
  assert.equal(await verifyCreemRedirectSignature(tampered, apiKey), false);

  const missingSig = new URLSearchParams(basePairs);
  assert.equal(await verifyCreemRedirectSignature(missingSig, apiKey), false);
});

test('signPassCookieValue & verifyPassCookieValue reject tampered pass IDs or tags', async () => {
  const secret = 'pass_signing_secret_xyz';
  const passId = 'hzp_AbCdEf1234567890';
  const signed = await signPassCookieValue(passId, secret);

  assert.equal(await verifyPassCookieValue(signed, secret), passId);
  assert.equal(await verifyPassCookieValue(signed, 'other_secret'), null);
  assert.equal(await verifyPassCookieValue(`hzp_Tampered123456.${signed.split('.')[1]}`, secret), null);
  assert.equal(await verifyPassCookieValue('invalid-cookie', secret), null);
});

test('generateRecoveryCode & normalizeRecoveryCode enforce unambiguous HZ format', () => {
  const code = generateRecoveryCode();
  assert.match(code, /^HZ-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
  assert.equal(normalizeRecoveryCode(code.toLowerCase().replaceAll('-', ' ')), code);
  assert.equal(normalizeRecoveryCode('HZ-0000-1111-OOOO'), null);
  assert.equal(normalizeRecoveryCode('bad'), null);
});
