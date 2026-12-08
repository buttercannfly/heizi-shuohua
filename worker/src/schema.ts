/**
 * 请求体流式字节限额读取 + VerdictReport 严格 Schema 校验 + XSS 安全转义。
 */

export const MAX_REPORT_BODY_BYTES = 128 * 1024; // 128 KB
export const MAX_SCREENSHOT_BYTES = 1.5 * 1024 * 1024; // 1.5 MB
export const MAX_SCREENSHOTS_PER_REPORT = 6;

export type AuditMode = 'web' | 'repo' | 'code' | 'idea';
export type Visibility = 'public' | 'private';
export type Severity = 'P0' | 'P1' | 'P2' | 'P3';

export interface DimensionItem {
  hat: string;
  name: string;
  score: number;
  comment: string;
}

export interface FindingItem {
  id: string;
  severity: Severity;
  hat: string;
  scope?: string;
  title: string;
  roast: string;
  proof: string;
  screenshotIndex?: number | null;
}

export interface CompetitorItem {
  name: string;
  url?: string;
  advantage: string;
}

export interface AppealItem {
  excuse: string;
  clapback: string;
  extraProof: string;
}

export interface ProbeMetric {
  label: string;
  value: string;
}

export interface NormalizedVerdict {
  version: 1;
  mode: AuditMode;
  target: string;
  targetLabel: string;
  editionNo: string;
  auditedAt: string;
  depth: 'full' | 'quick';
  overallScore: number;
  stampText: string;
  survivalTime: string;
  aiSlopIndex: number;
  oneLineVerdict: string;
  dimensions: DimensionItem[];
  findings: FindingItem[];
  competitors: CompetitorItem[];
  appeals: AppealItem[];
  probeSummary: { metrics: ProbeMetric[] };
  limitations: string[];
}

export interface ScreenshotMeta {
  key: string;
  mime: string;
  bytes: number;
}

const VALID_MODES = new Set<AuditMode>(['web', 'repo', 'code', 'idea']);
const VALID_SEVERITIES = new Set<Severity>(['P0', 'P1', 'P2', 'P3']);

export class PayloadTooLargeError extends Error {
  constructor(limit: number) {
    super(`Payload exceeds limit of ${limit} bytes`);
    this.name = 'PayloadTooLargeError';
  }
}

export async function readBodyBytesWithLimit(request: Request, maxBytes: number): Promise<Uint8Array> {
  const contentLen = request.headers.get('content-length');
  if (contentLen && Number(contentLen) > maxBytes) {
    throw new PayloadTooLargeError(maxBytes);
  }
  if (!request.body) return new Uint8Array(0);

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new PayloadTooLargeError(maxBytes);
    }
    chunks.push(value);
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

export function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return u.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function stampForScore(score: number): string {
  if (Number.isNaN(score) || score < 3.0) return '建议重开';
  if (score < 4.5) return '当场劝退';
  if (score < 6.0) return '留堂察看';
  if (score < 7.5) return '勉强及格';
  return '居然能用';
}

function clampStr(v: unknown, maxLen: number, fallback = ''): string {
  if (typeof v !== 'string') return fallback;
  const trimmed = v.trim();
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  if (Number.isNaN(n) || !Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function validateCreatePayload(raw: unknown):
  | { ok: true; visibility: Visibility; verdict: NormalizedVerdict; targetUrl: string | null }
  | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Request JSON must be an object' };
  }
  const obj = raw as Record<string, unknown>;
  const visibility: Visibility = obj.visibility === 'public' ? 'public' : 'private';
  const vRaw = obj.verdict;
  if (!vRaw || typeof vRaw !== 'object') {
    return { ok: false, error: 'Missing verdict object' };
  }
  const v = vRaw as Record<string, unknown>;

  const mode = String(v.mode || '') as AuditMode;
  if (!VALID_MODES.has(mode)) {
    return { ok: false, error: 'verdict.mode must be one of web, repo, code, idea' };
  }

  const target = clampStr(v.target, 400);
  if (!target) {
    return { ok: false, error: 'verdict.target is required' };
  }
  const oneLineVerdict = clampStr(v.oneLineVerdict, 400);
  if (!oneLineVerdict) {
    return { ok: false, error: 'verdict.oneLineVerdict is required' };
  }

  const overallScore = Number(clampNum(v.overallScore, 0, 10, 0).toFixed(1));
  const targetLabel = clampStr(v.targetLabel, 120) || target.slice(0, 80);
  const stampText = clampStr(v.stampText, 24) || stampForScore(overallScore);
  const survivalTime = clampStr(v.survivalTime, 120) || '未测量';
  const aiSlopIndex = Math.round(clampNum(v.aiSlopIndex, 0, 100, 0));

  const parsedDate = typeof v.auditedAt === 'string' ? new Date(v.auditedAt) : new Date();
  const auditedAt = Number.isNaN(parsedDate.getTime()) ? new Date().toISOString() : parsedDate.toISOString();
  const editionNo = clampStr(v.editionNo, 32) || auditedAt.slice(0, 10).replace(/-/g, '.');

  const rawDims = Array.isArray(v.dimensions) ? v.dimensions.slice(0, 8) : [];
  const dimensions: DimensionItem[] = rawDims
    .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object'))
    .map((d) => ({
      hat: clampStr(d.hat, 32, '[黑子]'),
      name: clampStr(d.name, 48, '综合'),
      score: Number(clampNum(d.score, 0, 10, overallScore).toFixed(1)),
      comment: clampStr(d.comment, 260, ''),
    }));

  const rawFindings = Array.isArray(v.findings) ? v.findings.slice(0, 40) : [];
  const findings: FindingItem[] = rawFindings
    .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
    .map((f, idx) => {
      const sev = String(f.severity || 'P2') as Severity;
      return {
        id: clampStr(f.id, 20) || `F-${idx + 1}`,
        severity: VALID_SEVERITIES.has(sev) ? sev : 'P2',
        hat: clampStr(f.hat, 32, '[黑子]'),
        scope: clampStr(f.scope, 32) || undefined,
        title: clampStr(f.title, 160, '未命名缺陷'),
        roast: clampStr(f.roast, 800, ''),
        proof: clampStr(f.proof, 1500, ''),
        screenshotIndex:
          typeof f.screenshotIndex === 'number' && Number.isInteger(f.screenshotIndex) && f.screenshotIndex >= 0
            ? f.screenshotIndex
            : null,
      };
    });

  const rawComps = Array.isArray(v.competitors) ? v.competitors.slice(0, 6) : [];
  const competitors: CompetitorItem[] = rawComps
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
    .map((c) => ({
      name: clampStr(c.name, 80, '竞品'),
      url: safeHttpUrl(c.url) || undefined,
      advantage: clampStr(c.advantage, 400, ''),
    }));

  const rawAppeals = Array.isArray(v.appeals) ? v.appeals.slice(0, 10) : [];
  const appeals: AppealItem[] = rawAppeals
    .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
    .map((a) => ({
      excuse: clampStr(a.excuse, 500, ''),
      clapback: clampStr(a.clapback, 800, ''),
      extraProof: clampStr(a.extraProof, 1000, ''),
    }));

  const rawMetrics =
    v.probeSummary && typeof v.probeSummary === 'object' && Array.isArray((v.probeSummary as Record<string, unknown>).metrics)
      ? ((v.probeSummary as Record<string, unknown>).metrics as unknown[]).slice(0, 16)
      : [];
  const metrics: ProbeMetric[] = rawMetrics
    .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
    .map((m) => ({
      label: clampStr(m.label, 48, '指标'),
      value: clampStr(m.value, 160, ''),
    }));

  const limitations = (Array.isArray(v.limitations) ? v.limitations.slice(0, 12) : [])
    .map((item) => clampStr(item, 300))
    .filter(Boolean);

  const normalized: NormalizedVerdict = {
    version: 1,
    mode,
    target,
    targetLabel,
    editionNo,
    auditedAt,
    depth: v.depth === 'quick' ? 'quick' : 'full',
    overallScore,
    stampText,
    survivalTime,
    aiSlopIndex,
    oneLineVerdict,
    dimensions,
    findings,
    competitors,
    appeals,
    probeSummary: { metrics },
    limitations,
  };

  return {
    ok: true,
    visibility,
    verdict: normalized,
    targetUrl: safeHttpUrl(target),
  };
}
