const KNOWN_EN_LABELS: Record<string, string> = {
  'Platinum Executive (مدیر ارشد و ریشه شبکه)': 'Platinum Executive (System Root)',
  'Platinum Executive (مدیر ارشد و ریشه آکادمی)': 'Platinum Executive (Academy Root)',
  'ریشه سیستم هیبرید (Master Root)': 'Hybrid System Root (Master Root)',
  'ریشه سیستم آکادمی (Academy Master Root)': 'Academy Master Root',
  'ریشه اصلی (Master Root)': 'Master Root',
  'ریشه شبکه تیجکس (Tgex Root)': 'Tgex Root'
};

/** Displays stored bilingual rank/level labels in the active language. */
export function localizeBilingualLabel(value: string | null | undefined, isFa: boolean): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  if (isFa) return raw;
  if (KNOWN_EN_LABELS[raw]) return KNOWN_EN_LABELS[raw];
  const parentheticalEnglish = raw.match(/\(([A-Za-z][^)]*)\)/);
  if (parentheticalEnglish) return parentheticalEnglish[1].trim();
  const latinOnly = raw
    .replace(/[\u0600-\u06FF\u200c]/g, '')
    .replace(/[()]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return latinOnly || raw;
}
