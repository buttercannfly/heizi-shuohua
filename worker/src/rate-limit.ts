/**
 * 基于 D1 的固定时间窗限流器 + 图片魔数校验。
 */

import { hashIpBucket } from './crypto';

export async function checkRateLimit(
  db: D1Database,
  ip: string,
  scope: string,
  maxRequests: number,
  windowSeconds: number,
): Promise<{ allowed: boolean; remaining: number }> {
  const bucketKey = await hashIpBucket(ip, scope);
  const nowSec = Math.floor(Date.now() / 1000);

  const existing = await db
    .prepare('SELECT count, window_start FROM rate_limits WHERE bucket_key = ?')
    .bind(bucketKey)
    .first<{ count: number; window_start: number }>();

  if (!existing || nowSec - existing.window_start >= windowSeconds) {
    await db
      .prepare(
        'INSERT INTO rate_limits (bucket_key, count, window_start) VALUES (?, 1, ?) ON CONFLICT(bucket_key) DO UPDATE SET count = 1, window_start = excluded.window_start',
      )
      .bind(bucketKey, nowSec)
      .run();
    return { allowed: true, remaining: Math.max(0, maxRequests - 1) };
  }

  if (existing.count >= maxRequests) {
    return { allowed: false, remaining: 0 };
  }

  await db
    .prepare('UPDATE rate_limits SET count = count + 1 WHERE bucket_key = ?')
    .bind(bucketKey)
    .run();

  return { allowed: true, remaining: Math.max(0, maxRequests - existing.count - 1) };
}

export function detectImageMagic(buf: Uint8Array): { mime: string; ext: string } | null {
  if (
    buf.byteLength >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (buf.byteLength >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  if (
    buf.byteLength >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}
