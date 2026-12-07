import { expect, test } from "bun:test";
import { convertCents, converter } from "@shared/currencies";

// One bitcoin is 100 000 € or 4 400 000 ₴, so a euro is 44 ₴.
const rates = { EUR: 100_000, UAH: 4_400_000 };

test("money in the base currency stays; other money goes through the rates", () => {
  const toEuros = converter("EUR", rates);
  expect(toEuros(10, "EUR")).toBe(10);
  expect(toEuros(440, "UAH")).toBe(10);
  expect(converter("UAH", rates)(10, "EUR")).toBe(440);
});

test("without a rate, or without a base, money does not convert", () => {
  expect(converter("EUR", rates)(1, "USD")).toBeNull();
  expect(converter("USD", rates)(1, "EUR")).toBeNull();
  expect(converter(null, rates)(1, "EUR")).toBeNull();
});

test("cents round to the cent", () => {
  expect(convertCents(converter("EUR", rates), 1000, "UAH")).toBe(23);
  expect(convertCents(converter("EUR", {}), 1000, "UAH")).toBeNull();
});
