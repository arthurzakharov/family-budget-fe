import { expect, test } from "bun:test";
import type { CryptoTransaction } from "@arthurzakharov/family-budget-be-client";
import { latestPrices, summarizeCrypto } from "@shared/crypto";
import { converter } from "@shared/currencies";

const inEuros = converter("EUR", {});

const tx = (over: Partial<CryptoTransaction>): CryptoTransaction => ({
  id: crypto.randomUUID(),
  userId: "u",
  groupId: "g1",
  coin: "BTC",
  type: "buy",
  date: "2026-01-01",
  amount: 1,
  price: 100,
  fee: 0,
  currency: "EUR",
  transferId: null,
  ...over,
});

test("latest price per coin follows the latest date", () => {
  const prices = latestPrices([
    tx({ date: "2026-03-01", price: 300 }),
    tx({ date: "2026-01-01", price: 100 }),
    tx({ coin: "ETH", price: 10 }),
    // A trade without an exchange rate gives no price.
    tx({ coin: "SOL", currency: "UAH" }),
  ], inEuros);
  expect(prices).toEqual({ BTC: 300, ETH: 10 });
});

test("summary adds up coins, money and value per coin and per group", () => {
  const transactions = [
    tx({ amount: 2, price: 100 }),
    tx({ type: "sell", amount: 0.5, price: 200, date: "2026-02-01" }),
    tx({ groupId: "g2", coin: "ETH", amount: 10, price: 5 }),
  ];
  const s = summarizeCrypto(transactions, { BTC: 200, ETH: 5 }, inEuros, ["g1", "g2", "g3"]);
  expect(s.byCoin.BTC).toEqual({ bought: 2, sold: 0.5, received: 0, sent: 0, held: 1.5, added: 100, value: 300 });
  expect(s.byCoin.ETH).toEqual({ bought: 10, sold: 0, received: 0, sent: 0, held: 10, added: 50, value: 50 });
  expect(s.byGroup.g1!.value).toBe(300);
  expect(s.byGroup.g2!.added).toBe(50);
  expect(s.byGroup.g3!.value).toBe(0);
  expect(s.added).toBe(150);
  expect(s.value).toBe(350);
});

test("fees add to what buys cost and take from what sells bring back", () => {
  const s = summarizeCrypto(
    [tx({ amount: 2, price: 100, fee: 3 }), tx({ type: "sell", amount: 1, price: 150, fee: 2 })],
    { BTC: 150 },
    inEuros,
  );
  // 200 + 3 paid in, 150 - 2 taken out
  expect(s.byCoin.BTC).toEqual({ bought: 2, sold: 1, received: 0, sent: 0, held: 1, added: 55, value: 150 });
});

test("transfers count at the day's value, rewards come free", () => {
  const s = summarizeCrypto(
    [
      tx({ type: "receive", amount: 3, price: 100 }),
      tx({ type: "reward", amount: 1, price: 100 }),
      tx({ type: "send", amount: 2, price: 120, fee: 4 }),
    ],
    { BTC: 150 },
    inEuros,
  );
  // 300 brought in, nothing paid for the reward, 240 - 4 taken out
  expect(s.byCoin.BTC).toEqual({ bought: 0, sold: 0, received: 4, sent: 2, held: 2, added: 64, value: 300 });
});

test("money put in another currency counts at the exchange rate, or not at all without one", () => {
  // A euro is 44 ₴.
  const toEuros = converter("EUR", { EUR: 100_000, UAH: 4_400_000 });
  const s = summarizeCrypto(
    [tx({ price: 4400, currency: "UAH" }), tx({ price: 50 }), tx({ price: 1, currency: "USD" })],
    { BTC: 200 },
    toEuros,
  );
  expect(s.byCoin.BTC).toMatchObject({ held: 3, added: 150, value: 600 });
  expect(s.unconverted).toBe(1);
});
