import { translateStamp, type Lang } from '../i18n';
import { esc } from '../schema';

function wrapLines(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const chars = Array.from(text.trim());
  const lines: string[] = [];
  let current = '';
  let weight = 0;

  for (const ch of chars) {
    const w = /[\u4e00-\u9fff]/.test(ch) ? 2 : 1;
    if (weight + w > maxCharsPerLine * 2) {
      lines.push(current);
      if (lines.length >= maxLines) break;
      current = ch;
      weight = w;
    } else {
      current += ch;
      weight += w;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && chars.length > lines.join('').length) {
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, -1)}…`;
  }
  return lines;
}

export function renderOgSvg(opts: {
  targetLabel: string;
  modeLabel: string;
  stampText: string;
  overallScore: number;
  aiSlopIndex: number;
  oneLineVerdict: string;
  lang?: Lang;
}): string {
  const lang: Lang = opts.lang || 'zh';
  const verdictLines = wrapLines(`“${opts.oneLineVerdict}”`, 20, 3);
  const tspans = verdictLines
    .map((line, i) => `<tspan x="64" dy="${i === 0 ? 0 : 54}">${esc(line)}</tspan>`)
    .join('');

  const headerTitle = lang === 'en' ? 'HEIZI DAILY · EVIDENCE-ONLY VERDICT' : '黑子日报 · HEIZI DAILY';
  const stampLabel = translateStamp(opts.stampText, lang);
  const stampFontSize = stampLabel.length > 5 ? 28 : 36;
  const scorePrefix = lang === 'en' ? 'SCORE:' : '死刑分:';
  const slopPrefix = lang === 'en' ? 'AI SLOP:' : 'AI 味浓度:';
  const footerSlogan =
    lang === 'en'
      ? 'Zero AI sycophancy. Hard receipts only · github.com/buttercannfly/heizi-shuohua'
      : '拒绝 AI 舔狗，用硬铁证专治不服 · github.com/buttercannfly/heizi-shuohua';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#E2DACB"/>
  <rect x="24" y="24" width="1152" height="582" fill="#F5F0E6" stroke="#111111" stroke-width="6"/>
  <rect x="38" y="38" width="1124" height="554" fill="none" stroke="#111111" stroke-width="2"/>

  <text x="64" y="96" font-family="Songti SC, Noto Serif SC, Georgia, serif" font-size="38" font-weight="900" fill="#111111" letter-spacing="3">${esc(headerTitle)}</text>
  <rect x="64" y="114" width="1072" height="4" fill="#111111"/>

  <rect x="64" y="138" width="520" height="34" fill="#111111"/>
  <text x="78" y="161" font-family="monospace" font-size="18" font-weight="700" fill="#F5F0E6">${esc(opts.modeLabel)} | ${esc(opts.targetLabel.slice(0, 26))}</text>

  <text x="64" y="252" font-family="Songti SC, Noto Serif SC, sans-serif" font-size="42" font-weight="900" fill="#111111">${tspans}</text>

  <g transform="translate(990, 230) rotate(-12)">
    <circle cx="0" cy="0" r="105" fill="#D62828" fill-opacity="0.06" stroke="#D62828" stroke-width="8"/>
    <circle cx="0" cy="0" r="92" fill="none" stroke="#D62828" stroke-width="2"/>
    <line x1="-72" y1="-28" x2="72" y2="-28" stroke="#D62828" stroke-width="3"/>
    <line x1="-72" y1="24" x2="72" y2="24" stroke="#D62828" stroke-width="3"/>
    <text x="0" y="9" text-anchor="middle" font-family="Songti SC, Noto Serif SC, serif" font-size="${stampFontSize}" font-weight="900" fill="#D62828">${esc(stampLabel)}</text>
    <text x="0" y="56" text-anchor="middle" font-family="monospace" font-size="22" font-weight="800" fill="#D62828">${esc(opts.overallScore.toFixed(1))} / 10</text>
  </g>

  <rect x="64" y="458" width="1072" height="72" fill="#EAE2D1" stroke="#111111" stroke-width="3"/>
  <text x="92" y="502" font-family="monospace" font-size="24" font-weight="800" fill="#D62828">${esc(scorePrefix)} ${esc(opts.overallScore.toFixed(1))}/10</text>
  <text x="390" y="502" font-family="monospace" font-size="24" font-weight="800" fill="#111111">${esc(slopPrefix)} ${esc(opts.aiSlopIndex)}%</text>
  <text x="720" y="502" font-family="monospace" font-size="20" font-weight="700" fill="#111111">npx skills add buttercannfly/heizi-shuohua</text>

  <text x="64" y="568" font-family="monospace" font-size="16" fill="#4A443C">${esc(footerSlogan)}</text>
</svg>`;
}
