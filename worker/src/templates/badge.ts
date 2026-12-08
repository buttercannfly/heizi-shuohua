import { esc } from '../schema';

export function renderBadgeSvg(stampText: string, overallScore: number): string {
  const left = '黑子日报';
  const right = `${stampText} · ${overallScore.toFixed(1)}/10`;
  const leftWidth = 76;
  const rightWidth = Math.max(102, right.length * 10 + 24);
  const totalWidth = leftWidth + rightWidth;
  const rightColor = overallScore < 4.5 ? '#D62828' : overallScore < 6.5 ? '#B45309' : '#1F2937';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="24" role="img" aria-label="${esc(left)}: ${esc(right)}">
  <rect width="${leftWidth}" height="24" fill="#111111"/>
  <rect x="${leftWidth}" width="${rightWidth}" height="24" fill="${rightColor}"/>
  <rect x="0.5" y="0.5" width="${totalWidth - 1}" height="23" fill="none" stroke="#111111"/>
  <g fill="#F5F0E6" font-family="-apple-system,BlinkMacSystemFont,PingFang SC,sans-serif" font-size="11" font-weight="700" text-anchor="middle">
    <text x="${leftWidth / 2}" y="16">${esc(left)}</text>
    <text x="${leftWidth + rightWidth / 2}" y="16">${esc(right)}</text>
  </g>
</svg>`;
}
