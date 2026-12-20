import { useApp } from './store';

export function formatMoney(usd: number, currency: string, rates: Record<string, number> = {}): string {
  const rate = currency === 'USD' ? 1 : rates[currency];
  const [amount, code] = rate ? [usd * rate, currency] : [usd, 'USD'];
  return new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol', maximumFractionDigits: code === 'LKR' ? 0 : 2 }).format(amount);
}
export const usd = (n: number) => formatMoney(n, 'USD');

/** Prices can be shown in other currencies. Payment is always taken in US dollars. */
export function useMoney() {
  const currency = useApp((s) => s.prefs.currency);
  const fx = useApp((s) => s.boot?.fx);
  const converted = currency !== 'USD' && Boolean(fx?.rates[currency]);
  return { money: (n: number) => formatMoney(n, currency, fx?.rates), converted, currency };
}
