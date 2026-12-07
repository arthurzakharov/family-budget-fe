import type { CurrencyCode } from "@arthurzakharov/family-budget-be-client";

// The currencies the admin can turn on, in the backend's order.
export const CURRENCIES: CurrencyCode[] = [
  "EUR",
  "USD",
  "UAH",
  "RUB",
  "GBP",
  "CHF",
  "PLN",
  "CZK",
  "HUF",
  "RON",
  "BGN",
  "SEK",
  "NOK",
  "DKK",
  "TRY",
  "CAD",
  "AUD",
  "JPY",
  "CNY",
];

// Exchange rates as the backend gives them: units of each currency one bitcoin is worth.
export type Rates = Partial<Record<CurrencyCode, number>>;

// Turns an amount in some currency into the base (default) currency; null when a rate is missing.
export type Convert = (amount: number, from: CurrencyCode) => number | null;

// Money already in `base` stays as it is; other money goes through the exchange rates. Without
// a base (no currency turned on yet) nothing converts.
export function converter(base: CurrencyCode | null, rates: Rates): Convert {
  return (amount, from) => {
    if (from === base) return amount;
    const fromRate = rates[from];
    const baseRate = base === null ? undefined : rates[base];
    return fromRate && baseRate ? (amount * baseRate) / fromRate : null;
  };
}

// Converts whole cents and rounds to the cent; null when a rate is missing.
export const convertCents = (convert: Convert, cents: number, from: CurrencyCode) => {
  const amount = convert(cents, from);
  return amount === null ? null : Math.round(amount);
};
