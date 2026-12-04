// Plain numbers with two decimals, e.g. percentages.
export const formatMoney = (n: number) => n.toFixed(2);

// All money is in euros for now. Amounts under one euro (e.g. the price of a cheap coin) keep
// about three significant digits instead of rounding to the cent.
const euroFormats = new Map<number, Intl.NumberFormat>();
export function formatEuro(n: number) {
  const abs = Math.abs(n);
  const decimals = abs > 0 && abs < 1 ? Math.min(8, 1 - Math.floor(Math.log10(abs)) + 1) : 2;
  let format = euroFormats.get(decimals);
  if (!format) {
    format = new Intl.NumberFormat("en-IE", {
      style: "currency",
      currency: "EUR",
      minimumFractionDigits: 2,
      maximumFractionDigits: Math.max(2, decimals),
    });
    euroFormats.set(decimals, format);
  }
  return format.format(n);
}

// Deposit and expense money comes from the backend in cents.
export const formatCents = (cents: number) => formatEuro(cents / 100);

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
