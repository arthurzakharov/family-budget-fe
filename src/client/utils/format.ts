import type { CurrencyCode } from "@arthurzakharov/family-budget-be-client";

// Plain numbers with two decimals, e.g. percentages.
export const formatMoney = (n: number) => n.toFixed(2);

// Money in a currency, euros unless given. Amounts under one unit (e.g. the price of a cheap
// coin) keep about three significant digits instead of rounding to the cent.
const formats = new Map<string, Intl.NumberFormat>();
export function formatAmount(n: number, currency: CurrencyCode = "EUR") {
  const abs = Math.abs(n);
  const decimals = abs > 0 && abs < 1 ? Math.min(8, 1 - Math.floor(Math.log10(abs)) + 1) : 2;
  const key = `${currency}:${decimals}`;
  let format = formats.get(key);
  if (!format) {
    format = new Intl.NumberFormat("en-IE", {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: Math.max(2, decimals),
    });
    formats.set(key, format);
  }
  return format.format(n);
}

// Crypto prices and values are in euros.
export const formatEuro = (n: number) => formatAmount(n);

// Deposit and cash flow money comes from the backend in cents, euros unless given.
export const formatCents = (cents: number, currency: CurrencyCode = "EUR") => formatAmount(cents / 100, currency);

// Looks up a group's or user's name by id; "?" if it is gone.
export const nameOf = (items: { id: string; name: string }[], id: string) =>
  items.find(item => item.id === id)?.name ?? "?";

// Who added a record; the backend sends null once that user has been deleted.
export const addedBy = (
  members: { id: string; name: string }[],
  userId: string | null,
  t: (key: "common.deletedUser") => string,
) => (userId === null ? t("common.deletedUser") : nameOf(members, userId));

// Coin amounts can be tiny, so they keep up to eight decimals without trailing zeros.
export const formatCoins = (n: number) => String(Number(n.toFixed(8)));
