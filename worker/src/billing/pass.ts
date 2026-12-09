/**
 * Cloud Pass management, strict "free once" gate (cookie + IP claim),
 * cross-device recovery code restore, and idempotent Creem credit fulfillment.
 */

import { generateUrlSafeToken, hashIpBucket, sha256Hex } from '../crypto';
import type { PlanCode } from './creem';
import {
  generateRecoveryCode,
  normalizeRecoveryCode,
  signPassCookieValue,
  verifyPassCookieValue,
} from './signatures.mjs';

export const PASS_COOKIE_NAME = 'heizi_pass';

export interface CloudPassRow {
  pass_id: string;
  recovery_code_hash: string;
  free_used: number;
  paid_credits: number;
  total_roasts: number;
  customer_email: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreemOrderRow {
  order_ref: string;
  pass_id: string;
  plan_code: PlanCode;
  product_id: string;
  credits: number;
  amount_cents: number;
  currency: string;
  status: 'pending' | 'paid' | 'failed' | 'refunded';
  creem_checkout_id: string | null;
  creem_order_id: string | null;
  customer_email: string | null;
  created_at: string;
  paid_at: string | null;
}

export interface QuotaState {
  passId: string | null;
  freeRemaining: 0 | 1;
  paidCredits: number;
  totalRoasts: number;
  ipClaimed: boolean;
}

export function generatePassId(): string {
  return `hzp_${generateUrlSafeToken(18)}`;
}

export function generateOrderRef(): string {
  return `ord_${generateUrlSafeToken(18)}`;
}

export function getPassSigningSecret(env: Env): string {
  const passSecret = String(Reflect.get(env, 'PASS_SIGNING_SECRET') || '').trim();
  if (passSecret) return passSecret;
  const webhookSecret = String(Reflect.get(env, 'CREEM_WEBHOOK_SECRET') || '').trim();
  if (webhookSecret) return webhookSecret;
  const apiKey = String(Reflect.get(env, 'CREEM_API_KEY') || '').trim();
  if (apiKey) return apiKey;
  return `heizi-fallback:${env.GITHUB_REPO_URL}`;
}

export function readCookieValue(request: Request, name: string): string | null {
  const header = request.headers.get('cookie') || '';
  if (!header) return null;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      const val = part.slice(idx + 1).trim();
      try {
        return decodeURIComponent(val);
      } catch {
        return val;
      }
    }
  }
  return null;
}

export async function resolveSignedPassId(request: Request, env: Env): Promise<string | null> {
  const rawCookie = readCookieValue(request, PASS_COOKIE_NAME);
  if (!rawCookie) return null;
  return verifyPassCookieValue(rawCookie, getPassSigningSecret(env));
}

export async function buildPassSetCookie(passId: string, env: Env, origin: string): Promise<string> {
  const signed = await signPassCookieValue(passId, getPassSigningSecret(env));
  const isHttps = origin.startsWith('https://');
  const secureFlag = isHttps ? '; Secure' : '';
  return `${PASS_COOKIE_NAME}=${encodeURIComponent(signed)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${secureFlag}`;
}

export async function getQuotaState(db: D1Database, passId: string | null, ip: string): Promise<QuotaState> {
  const ipHash = await hashIpBucket(ip, 'free-roast');
  const [passRow, claimRow] = await Promise.all([
    passId
      ? db
          .prepare('SELECT pass_id, free_used, paid_credits, total_roasts FROM cloud_passes WHERE pass_id = ?')
          .bind(passId)
          .first<Pick<CloudPassRow, 'pass_id' | 'free_used' | 'paid_credits' | 'total_roasts'>>()
      : Promise.resolve(null),
    db
      .prepare('SELECT ip_hash FROM free_roast_claims WHERE ip_hash = ?')
      .bind(ipHash)
      .first<{ ip_hash: string }>(),
  ]);

  const ipClaimed = Boolean(claimRow);
  const passFreeUsed = Boolean(passRow && passRow.free_used > 0);
  const freeRemaining: 0 | 1 = !ipClaimed && !passFreeUsed ? 1 : 0;

  return {
    passId: passRow ? passRow.pass_id : null,
    freeRemaining,
    paidCredits: passRow ? Math.max(0, passRow.paid_credits) : 0,
    totalRoasts: passRow ? Math.max(0, passRow.total_roasts) : 0,
    ipClaimed,
  };
}

export async function ensureCloudPass(
  db: D1Database,
  existingPassId: string | null,
): Promise<{ passId: string; isNew: boolean; recoveryCode?: string }> {
  if (existingPassId) {
    const found = await db
      .prepare('SELECT pass_id FROM cloud_passes WHERE pass_id = ?')
      .bind(existingPassId)
      .first<{ pass_id: string }>();
    if (found) {
      return { passId: found.pass_id, isNew: false };
    }
  }

  const passId = generatePassId();
  const recoveryCode = generateRecoveryCode();
  const codeHash = await sha256Hex(recoveryCode);
  const now = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO cloud_passes (
        pass_id, recovery_code_hash, free_used, paid_credits, total_roasts, created_at, updated_at
      ) VALUES (?, ?, 0, 0, 0, ?, ?)`,
    )
    .bind(passId, codeHash, now, now)
    .run();

  return { passId, isNew: true, recoveryCode };
}

export async function reserveRoastCredit(
  db: D1Database,
  passId: string,
  ip: string,
): Promise<{ ok: true; kind: 'paid' | 'free'; ipHash?: string } | { ok: false }> {
  const now = new Date().toISOString();

  // Prefer spending paid credits before consuming the one-time free trial
  const paidRes = await db
    .prepare(
      `UPDATE cloud_passes
       SET paid_credits = paid_credits - 1,
           total_roasts = total_roasts + 1,
           updated_at = ?
       WHERE pass_id = ? AND paid_credits > 0`,
    )
    .bind(now, passId)
    .run();

  if ((paidRes.meta?.changes ?? 0) === 1) {
    return { ok: true, kind: 'paid' };
  }

  const ipHash = await hashIpBucket(ip, 'free-roast');
  const claimRes = await db
    .prepare(
      `INSERT OR IGNORE INTO free_roast_claims (ip_hash, pass_id, report_id, created_at)
       VALUES (?, ?, 'pending', ?)`,
    )
    .bind(ipHash, passId, now)
    .run();

  if ((claimRes.meta?.changes ?? 0) !== 1) {
    return { ok: false };
  }

  const passFreeRes = await db
    .prepare(
      `UPDATE cloud_passes
       SET free_used = 1,
           total_roasts = total_roasts + 1,
           updated_at = ?
       WHERE pass_id = ? AND free_used = 0`,
    )
    .bind(now, passId)
    .run();

  if ((passFreeRes.meta?.changes ?? 0) !== 1) {
    await db
      .prepare('DELETE FROM free_roast_claims WHERE ip_hash = ? AND pass_id = ?')
      .bind(ipHash, passId)
      .run();
    return { ok: false };
  }

  return { ok: true, kind: 'free', ipHash };
}

export async function markFreeClaimReport(db: D1Database, ipHash: string, reportId: string): Promise<void> {
  await db
    .prepare('UPDATE free_roast_claims SET report_id = ? WHERE ip_hash = ?')
    .bind(reportId, ipHash)
    .run();
}

export async function refundRoastCredit(
  db: D1Database,
  passId: string,
  kind: 'paid' | 'free',
  ipHash?: string,
): Promise<void> {
  const now = new Date().toISOString();
  if (kind === 'paid') {
    await db
      .prepare(
        `UPDATE cloud_passes
         SET paid_credits = paid_credits + 1,
             total_roasts = CASE WHEN total_roasts > 0 THEN total_roasts - 1 ELSE 0 END,
             updated_at = ?
         WHERE pass_id = ?`,
      )
      .bind(now, passId)
      .run();
    return;
  }

  if (ipHash) {
    await db
      .prepare('DELETE FROM free_roast_claims WHERE ip_hash = ? AND pass_id = ?')
      .bind(ipHash, passId)
      .run();
  }
  await db
    .prepare(
      `UPDATE cloud_passes
       SET free_used = 0,
           total_roasts = CASE WHEN total_roasts > 0 THEN total_roasts - 1 ELSE 0 END,
           updated_at = ?
       WHERE pass_id = ? AND free_used = 1`,
    )
    .bind(now, passId)
    .run();
}

export async function insertPendingCreemOrder(
  db: D1Database,
  opts: {
    orderRef: string;
    passId: string;
    planCode: PlanCode;
    productId: string;
    credits: number;
    amountCents: number;
    checkoutId: string;
  },
): Promise<void> {
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO creem_orders (
        order_ref, pass_id, plan_code, product_id, credits, amount_cents, currency, status, creem_checkout_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'USD', 'pending', ?, ?)`,
    )
    .bind(
      opts.orderRef,
      opts.passId,
      opts.planCode,
      opts.productId,
      opts.credits,
      opts.amountCents,
      opts.checkoutId,
      now,
    )
    .run();
}

export async function fulfillCreemOrder(
  db: D1Database,
  params: {
    orderRef?: string;
    checkoutId?: string;
    creemOrderId?: string;
    customerEmail?: string | null;
  },
): Promise<{
  found: boolean;
  fulfilledNow: boolean;
  passId?: string;
  credits?: number;
  planCode?: PlanCode;
}> {
  const orderRef = (params.orderRef || '').trim();
  const checkoutId = (params.checkoutId || '').trim();
  if (!orderRef && !checkoutId) return { found: false, fulfilledNow: false };

  const order = orderRef
    ? await db.prepare('SELECT * FROM creem_orders WHERE order_ref = ?').bind(orderRef).first<CreemOrderRow>()
    : await db
        .prepare('SELECT * FROM creem_orders WHERE creem_checkout_id = ?')
        .bind(checkoutId)
        .first<CreemOrderRow>();

  if (!order) return { found: false, fulfilledNow: false };
  if (order.status === 'paid') {
    return {
      found: true,
      fulfilledNow: false,
      passId: order.pass_id,
      credits: order.credits,
      planCode: order.plan_code,
    };
  }

  const now = new Date().toISOString();
  const markRes = await db
    .prepare(
      `UPDATE creem_orders
       SET status = 'paid',
           creem_checkout_id = COALESCE(NULLIF(?, ''), creem_checkout_id),
           creem_order_id = COALESCE(NULLIF(?, ''), creem_order_id),
           customer_email = COALESCE(?, customer_email),
           paid_at = ?
       WHERE order_ref = ? AND status = 'pending'`,
    )
    .bind(
      checkoutId,
      params.creemOrderId || '',
      params.customerEmail || null,
      now,
      order.order_ref,
    )
    .run();

  if ((markRes.meta?.changes ?? 0) !== 1) {
    return {
      found: true,
      fulfilledNow: false,
      passId: order.pass_id,
      credits: order.credits,
      planCode: order.plan_code,
    };
  }

  await db
    .prepare(
      `UPDATE cloud_passes
       SET paid_credits = paid_credits + ?,
           customer_email = COALESCE(?, customer_email),
           updated_at = ?
       WHERE pass_id = ?`,
    )
    .bind(order.credits, params.customerEmail || null, now, order.pass_id)
    .run();

  return {
    found: true,
    fulfilledNow: true,
    passId: order.pass_id,
    credits: order.credits,
    planCode: order.plan_code,
  };
}

export async function restorePassByRecoveryCode(
  db: D1Database,
  rawCode: string,
): Promise<CloudPassRow | null> {
  const normalized = normalizeRecoveryCode(rawCode);
  if (!normalized) return null;
  const codeHash = await sha256Hex(normalized);
  const row = await db
    .prepare('SELECT * FROM cloud_passes WHERE recovery_code_hash = ?')
    .bind(codeHash)
    .first<CloudPassRow>();
  return row || null;
}
