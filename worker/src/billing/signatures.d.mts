export function sha256Hex(input: string): Promise<string>;
export function hmacSha256Hex(secret: string, payload: string): Promise<string>;
export function timingSafeHexEqual(a: string, b: string): Promise<boolean>;
export function verifyCreemWebhookSignature(
  rawBody: string,
  headerSignature: string,
  webhookSecret: string,
): Promise<boolean>;
export function verifyCreemRedirectSignature(
  searchParams: URLSearchParams,
  apiKey: string,
): Promise<boolean>;
export function signPassCookieValue(passId: string, secret: string): Promise<string>;
export function verifyPassCookieValue(cookieValue: string, secret: string): Promise<string | null>;
export function generateRecoveryCode(): string;
export function normalizeRecoveryCode(raw: string): string | null;
