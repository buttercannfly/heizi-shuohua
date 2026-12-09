/**
 * Creem checkout, verification, webhook extraction, and credit pack definitions.
 * All secrets are read lazily from Worker env bindings via Reflect.get so missing secrets fail closed.
 */

export type PlanCode = 'pack5' | 'pack30';

export interface BillingPlanSpec {
  code: PlanCode;
  credits: number;
  amountCents: number;
  currency: 'USD';
  priceDisplay: string;
  unitDisplay: string;
  productEnvKey: 'CREEM_PRODUCT_ID_PACK5' | 'CREEM_PRODUCT_ID_PACK30';
}

export const BILLING_PLANS: Record<PlanCode, BillingPlanSpec> = {
  pack5: {
    code: 'pack5',
    credits: 5,
    amountCents: 299,
    currency: 'USD',
    priceDisplay: '$2.99',
    unitDisplay: '$0.60',
    productEnvKey: 'CREEM_PRODUCT_ID_PACK5',
  },
  pack30: {
    code: 'pack30',
    credits: 30,
    amountCents: 999,
    currency: 'USD',
    priceDisplay: '$9.99',
    unitDisplay: '$0.33',
    productEnvKey: 'CREEM_PRODUCT_ID_PACK30',
  },
};

export interface CreemRuntimeConfig {
  apiKey: string;
  webhookSecret: string;
  apiBase: string;
  isTestMode: boolean;
  products: Record<PlanCode, string>;
  availablePlans: Record<PlanCode, boolean>;
  configured: boolean;
}

function readEnvStr(env: Env, key: string): string {
  const val = Reflect.get(env, key);
  return typeof val === 'string' ? val.trim() : '';
}

export function getCreemConfig(env: Env): CreemRuntimeConfig {
  const apiKey = readEnvStr(env, 'CREEM_API_KEY');
  const webhookSecret = readEnvStr(env, 'CREEM_WEBHOOK_SECRET');
  const customBase = readEnvStr(env, 'CREEM_API_BASE').replace(/\/+$/, '');
  const isTestMode = apiKey.startsWith('creem_test_');
  const apiBase = customBase || (isTestMode ? 'https://test-api.creem.io' : 'https://api.creem.io');

  const pack5Id = readEnvStr(env, 'CREEM_PRODUCT_ID_PACK5');
  const pack30Id = readEnvStr(env, 'CREEM_PRODUCT_ID_PACK30');

  const availablePlans: Record<PlanCode, boolean> = {
    pack5: Boolean(apiKey && pack5Id),
    pack30: Boolean(apiKey && pack30Id),
  };

  return {
    apiKey,
    webhookSecret,
    apiBase,
    isTestMode,
    products: {
      pack5: pack5Id,
      pack30: pack30Id,
    },
    availablePlans,
    configured: availablePlans.pack5 || availablePlans.pack30,
  };
}

export async function createCreemCheckout(opts: {
  apiKey: string;
  apiBase: string;
  productId: string;
  orderRef: string;
  passId: string;
  planCode: PlanCode;
  credits: number;
  successUrl: string;
}): Promise<{ checkoutId: string; checkoutUrl: string }> {
  const res = await fetch(`${opts.apiBase}/v1/checkouts`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': opts.apiKey,
    },
    body: JSON.stringify({
      product_id: opts.productId,
      request_id: opts.orderRef,
      success_url: opts.successUrl,
      metadata: {
        order_ref: opts.orderRef,
        pass_id: opts.passId,
        plan_code: opts.planCode,
        credits: String(opts.credits),
      },
    }),
    signal: AbortSignal.timeout(12000),
  });

  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const errMsg = typeof payload.message === 'string'
      ? payload.message
      : typeof payload.error === 'string'
        ? payload.error
        : `Creem API returned HTTP ${res.status}`;
    throw new Error(errMsg);
  }

  const checkoutId = typeof payload.id === 'string' ? payload.id : '';
  const checkoutUrl = typeof payload.checkout_url === 'string' ? payload.checkout_url : '';
  if (!checkoutId || !checkoutUrl) {
    throw new Error('Creem checkout response missing id or checkout_url');
  }
  return { checkoutId, checkoutUrl };
}

export interface CreemCheckoutStatus {
  id: string;
  status: string;
  requestId: string;
  orderId: string;
  productId: string;
  customerEmail: string | null;
  orderRefFromMeta: string;
  passIdFromMeta: string;
}

function extractNestedId(v: unknown): string {
  if (typeof v === 'string') return v.trim();
  if (v && typeof v === 'object') {
    const idVal = Reflect.get(v, 'id');
    return typeof idVal === 'string' ? idVal.trim() : '';
  }
  return '';
}

function extractCustomerEmail(obj: Record<string, unknown>): string | null {
  const direct = Reflect.get(obj, 'customer_email');
  if (typeof direct === 'string' && direct.includes('@')) return direct.trim();
  const customer = Reflect.get(obj, 'customer');
  if (customer && typeof customer === 'object') {
    const email = Reflect.get(customer, 'email');
    if (typeof email === 'string' && email.includes('@')) return email.trim();
  }
  return null;
}

export async function fetchCreemCheckout(
  checkoutId: string,
  apiKey: string,
  apiBase: string,
): Promise<CreemCheckoutStatus | null> {
  const res = await fetch(`${apiBase}/v1/checkouts?checkout_id=${encodeURIComponent(checkoutId)}`, {
    method: 'GET',
    headers: {
      'x-api-key': apiKey,
    },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) return null;

  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!data) return null;

  const meta = (Reflect.get(data, 'metadata') || {}) as Record<string, unknown>;
  return {
    id: extractNestedId(data.id) || checkoutId,
    status: typeof data.status === 'string' ? data.status.toLowerCase() : '',
    requestId: typeof data.request_id === 'string' ? data.request_id.trim() : '',
    orderId: extractNestedId(data.order),
    productId: extractNestedId(data.product),
    customerEmail: extractCustomerEmail(data),
    orderRefFromMeta: typeof meta.order_ref === 'string' ? meta.order_ref.trim() : '',
    passIdFromMeta: typeof meta.pass_id === 'string' ? meta.pass_id.trim() : '',
  };
}

export interface ParsedCreemWebhook {
  eventType: string;
  eventId: string;
  checkoutId: string;
  creemOrderId: string;
  orderRef: string;
  passId: string;
  productId: string;
  status: string;
  customerEmail: string | null;
}

export function extractCreemWebhookOrder(payload: unknown): ParsedCreemWebhook | null {
  if (!payload || typeof payload !== 'object') return null;
  const root = payload as Record<string, unknown>;
  const eventType = typeof root.eventType === 'string' ? root.eventType.trim() : '';
  const eventId = typeof root.id === 'string' ? root.id.trim() : '';
  const obj = (Reflect.get(root, 'object') && typeof Reflect.get(root, 'object') === 'object'
    ? Reflect.get(root, 'object')
    : {}) as Record<string, unknown>;
  const orderSub = (Reflect.get(obj, 'order') && typeof Reflect.get(obj, 'order') === 'object'
    ? Reflect.get(obj, 'order')
    : null) as Record<string, unknown> | null;
  const meta = (Reflect.get(obj, 'metadata') && typeof Reflect.get(obj, 'metadata') === 'object'
    ? Reflect.get(obj, 'metadata')
    : {}) as Record<string, unknown>;

  const objKind = typeof obj.object === 'string' ? obj.object.toLowerCase() : '';
  const checkoutId = objKind === 'checkout'
    ? extractNestedId(obj.id)
    : typeof obj.checkout_id === 'string'
      ? obj.checkout_id.trim()
      : '';
  const creemOrderId = objKind === 'order'
    ? extractNestedId(obj.id)
    : orderSub
      ? extractNestedId(orderSub.id)
      : '';
  const orderRef =
    (typeof meta.order_ref === 'string' && meta.order_ref.trim()) ||
    (typeof obj.request_id === 'string' && obj.request_id.trim()) ||
    (typeof orderSub?.request_id === 'string' && orderSub.request_id.trim()) ||
    '';

  return {
    eventType,
    eventId,
    checkoutId,
    creemOrderId,
    orderRef,
    passId: typeof meta.pass_id === 'string' ? meta.pass_id.trim() : '',
    productId: extractNestedId(obj.product) || extractNestedId(orderSub?.product),
    status: (
      (typeof obj.status === 'string' ? obj.status : '') ||
      (typeof orderSub?.status === 'string' ? orderSub.status : '')
    ).toLowerCase(),
    customerEmail: extractCustomerEmail(obj),
  };
}
