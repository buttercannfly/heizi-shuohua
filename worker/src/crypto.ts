/**
 * Web Crypto 密码学辅助工具：
 * 1) 使用 crypto.getRandomValues 生成 URL 安全随机 ID / Token；
 * 2) SHA-256 哈希存储，绝不明文落库；
 * 3) 先做定长 SHA-256 摘要，再调用 crypto.subtle.timingSafeEqual 做恒时比对，杜绝时序侧信道。
 */

const URL_SAFE_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';

export function generateUrlSafeToken(length = 24): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += URL_SAFE_ALPHABET[bytes[i] % URL_SAFE_ALPHABET.length];
  }
  return out;
}

export function generateReportId(): string {
  // 10 chars lowercase/digits for crisp URLs
  const alphabet = '0123456789abcdefghjkmnpqrstvwxyz';
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export async function sha256Bytes(input: string): Promise<Uint8Array> {
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return new Uint8Array(digest);
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = await sha256Bytes(input);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyTokenAgainstHash(providedToken: string, expectedHexHash: string): Promise<boolean> {
  if (!providedToken || !expectedHexHash || expectedHexHash.length !== 64) {
    return false;
  }
  const actualHex = await sha256Hex(providedToken);
  // Compare fixed-size SHA-256 digests of the hex strings so timingSafeEqual never leaks length
  const encoder = new TextEncoder();
  const [aDigest, bDigest] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(actualHex)),
    crypto.subtle.digest('SHA-256', encoder.encode(expectedHexHash.toLowerCase())),
  ]);
  return crypto.subtle.timingSafeEqual(aDigest, bDigest);
}

export async function hashIpBucket(ip: string, scope: string): Promise<string> {
  const hex = await sha256Hex(`${scope}:${ip}`);
  return `${scope}:${hex.slice(0, 24)}`;
}
