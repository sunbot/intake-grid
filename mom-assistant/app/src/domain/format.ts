import type { Cents, IsoDate } from './types';

/** "$142.18" (US dollars; the source documents are US bills). */
export function formatUsd(cents: number): string {
  const dollars = Math.abs(cents) / 100;
  const text = dollars.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${cents < 0 ? '-' : ''}$${text}`;
}

export function formatUsdOrNull(cents: Cents): string | null {
  return cents === null ? null : formatUsd(cents);
}

/** "12월 15일". The year is omitted for readability; pass `withYear` when it matters. */
export function formatKoreanDate(iso: string, withYear = false): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new Error(`Expected yyyy-mm-dd, got ${iso}`);
  const [, y, mo, d] = m;
  const md = `${Number(mo)}월 ${Number(d)}일`;
  return withYear ? `${Number(y)}년 ${md}` : md;
}

export function formatKoreanDateOrNull(iso: IsoDate, withYear = false): string | null {
  return iso === null ? null : formatKoreanDate(iso, withYear);
}
