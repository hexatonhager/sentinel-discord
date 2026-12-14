export const COLORS = {
  info: 0x5865f2,
  good: 0x57f287,
  warn: 0xfee75c,
  orange: 0xe67e22,
  bad: 0xed4245,
  muted: 0x95a5a6,
};

export function healthBar(score, length = 10) {
  const value = Math.max(0, Math.min(100, Math.round(score)));
  const filled = Math.round((value / 100) * length);
  return `${'█'.repeat(filled)}${'░'.repeat(length - filled)}`;
}

export function scoreColor(score) {
  if (score >= 90) return COLORS.good;
  if (score >= 70) return COLORS.warn;
  if (score >= 50) return COLORS.orange;
  return COLORS.bad;
}

export function statusEmoji(status) {
  switch (status) {
    case 'Healthy':
      return '🟢';
    case 'Degraded':
      return '🟡';
    case 'Unstable':
      return '🟠';
    default:
      return '🔴';
  }
}
