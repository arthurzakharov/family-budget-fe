import type { CurrencyCode } from "@arthurzakharov/family-budget-be-client";

// The default currency: always on, and the one every total is in.
export const DEFAULT_CURRENCY: CurrencyCode = "EUR";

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

// Totals add up only the default currency until exchange rates arrive; money in other
// currencies shows on its own records.
export const inDefaultCurrency = (record: { currency: CurrencyCode }) => record.currency === DEFAULT_CURRENCY;
